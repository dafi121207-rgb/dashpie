export type InlineNode =
  | { type: 'text'; text: string }
  | { type: 'strong'; children: InlineNode[] }
  | { type: 'em'; children: InlineNode[] }
  | { type: 'code'; text: string }
  | { type: 'link'; text: string; href: string };

export type BlockNode =
  | { type: 'heading'; level: 1 | 2 | 3 | 4; children: InlineNode[] }
  | { type: 'paragraph'; children: InlineNode[] }
  | { type: 'list'; ordered: boolean; items: Array<{ checked?: boolean; children: InlineNode[] }> }
  | { type: 'blockquote'; children: InlineNode[] }
  | { type: 'codeblock'; language: string; code: string }
  | { type: 'hr' };

export function sanitizeUrl(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith('/') || trimmed.startsWith('#')) return trimmed;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:' || parsed.protocol === 'mailto:') {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

export function parseInline(input: string): InlineNode[] {
  const nodes: InlineNode[] = [];
  let cursor = 0;

  while (cursor < input.length) {
    // Inline code
    if (input[cursor] === '`') {
      const end = input.indexOf('`', cursor + 1);
      if (end !== -1) {
        nodes.push({ type: 'code', text: input.slice(cursor + 1, end) });
        cursor = end + 1;
        continue;
      }
    }

    // Bold **text**
    if (input.startsWith('**', cursor)) {
      const end = input.indexOf('**', cursor + 2);
      if (end !== -1) {
        nodes.push({ type: 'strong', children: parseInline(input.slice(cursor + 2, end)) });
        cursor = end + 2;
        continue;
      }
    }

    // Italic *text*
    if (input[cursor] === '*' && !input.startsWith('**', cursor)) {
      const end = input.indexOf('*', cursor + 1);
      if (end !== -1) {
        nodes.push({ type: 'em', children: parseInline(input.slice(cursor + 1, end)) });
        cursor = end + 1;
        continue;
      }
    }

    // Link [label](url)
    if (input[cursor] === '[') {
      const closeBracket = input.indexOf(']', cursor + 1);
      if (closeBracket !== -1 && input[closeBracket + 1] === '(') {
        const closeParen = input.indexOf(')', closeBracket + 2);
        if (closeParen !== -1) {
          const label = input.slice(cursor + 1, closeBracket);
          const rawUrl = input.slice(closeBracket + 2, closeParen);
          const safe = sanitizeUrl(rawUrl);
          if (safe) {
            nodes.push({ type: 'link', text: label, href: safe });
          } else {
            nodes.push({ type: 'text', text: label });
          }
          cursor = closeParen + 1;
          continue;
        }
      }
    }

    // Plain text up to next marker
    let next = cursor + 1;
    while (
      next < input.length &&
      input[next] !== '`' &&
      input[next] !== '*' &&
      input[next] !== '['
    ) {
      next += 1;
    }
    nodes.push({ type: 'text', text: input.slice(cursor, next) });
    cursor = next;
  }

  return nodes;
}

export function parseMarkdown(markdown: string): BlockNode[] {
  const lines = markdown.replace(/\r\n/g, '\n').split('\n');
  const blocks: BlockNode[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];

    if (!line.trim()) {
      i += 1;
      continue;
    }

    // Fenced code block
    const fenceMatch = line.match(/^```([\w-]*)\s*$/);
    if (fenceMatch) {
      const language = fenceMatch[1] || '';
      const codeLines: string[] = [];
      i += 1;
      while (i < lines.length && !lines[i].startsWith('```')) {
        codeLines.push(lines[i]);
        i += 1;
      }
      if (i < lines.length) i += 1;
      blocks.push({ type: 'codeblock', language, code: codeLines.join('\n') });
      continue;
    }

    // Horizontal rule
    if (/^(-{3,}|\*{3,}|_{3,})\s*$/.test(line.trim())) {
      blocks.push({ type: 'hr' });
      i += 1;
      continue;
    }

    // Heading
    const headingMatch = line.match(/^(#{1,4})\s+(.+)$/);
    if (headingMatch) {
      const level = headingMatch[1].length as 1 | 2 | 3 | 4;
      blocks.push({ type: 'heading', level, children: parseInline(headingMatch[2].trim()) });
      i += 1;
      continue;
    }

    // Blockquote
    if (line.startsWith('>')) {
      const quoteLines: string[] = [];
      while (i < lines.length && lines[i].startsWith('>')) {
        quoteLines.push(lines[i].replace(/^>\s?/, ''));
        i += 1;
      }
      blocks.push({ type: 'blockquote', children: parseInline(quoteLines.join(' ')) });
      continue;
    }

    // Unordered or checklist
    if (/^[-*]\s+/.test(line)) {
      const items: Array<{ checked?: boolean; children: InlineNode[] }> = [];
      while (i < lines.length && /^[-*]\s+/.test(lines[i])) {
        const content = lines[i].replace(/^[-*]\s+/, '');
        const checkMatch = content.match(/^\[([ xX])\]\s+(.*)$/);
        if (checkMatch) {
          items.push({
            checked: checkMatch[1].toLowerCase() === 'x',
            children: parseInline(checkMatch[2]),
          });
        } else {
          items.push({ children: parseInline(content) });
        }
        i += 1;
      }
      blocks.push({ type: 'list', ordered: false, items });
      continue;
    }

    // Ordered list
    if (/^\d+\.\s+/.test(line)) {
      const items: Array<{ checked?: boolean; children: InlineNode[] }> = [];
      while (i < lines.length && /^\d+\.\s+/.test(lines[i])) {
        const content = lines[i].replace(/^\d+\.\s+/, '');
        items.push({ children: parseInline(content) });
        i += 1;
      }
      blocks.push({ type: 'list', ordered: true, items });
      continue;
    }

    // Paragraph
    const paragraphLines: string[] = [];
    while (
      i < lines.length &&
      lines[i].trim() &&
      !lines[i].startsWith('```') &&
      !lines[i].startsWith('>') &&
      !/^(#{1,4})\s+/.test(lines[i]) &&
      !/^[-*]\s+/.test(lines[i]) &&
      !/^\d+\.\s+/.test(lines[i]) &&
      !/^(-{3,}|\*{3,}|_{3,})\s*$/.test(lines[i].trim())
    ) {
      paragraphLines.push(lines[i]);
      i += 1;
    }
    blocks.push({ type: 'paragraph', children: parseInline(paragraphLines.join('\n')) });
  }

  return blocks;
}
