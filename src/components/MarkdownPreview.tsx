import type { ReactNode } from 'react';
import { parseMarkdown, type InlineNode } from '../domain/markdown';

function renderInline(nodes: InlineNode[], keyPrefix: string): ReactNode[] {
  return nodes.map((node, index) => {
    const key = `${keyPrefix}-${index}`;
    switch (node.type) {
      case 'text':
        return <span key={key}>{node.text}</span>;
      case 'strong':
        return <strong key={key}>{renderInline(node.children, key)}</strong>;
      case 'em':
        return <em key={key}>{renderInline(node.children, key)}</em>;
      case 'code':
        return (
          <code key={key} className="md-inline-code">
            {node.text}
          </code>
        );
      case 'link':
        return (
          <a
            key={key}
            href={node.href}
            target="_blank"
            rel="noopener noreferrer"
            className="md-link"
          >
            {node.text}
          </a>
        );
    }
  });
}

export function MarkdownPreview({ content }: { content: string }) {
  if (!content.trim()) {
    return <p className="muted-text">Nothing to preview yet.</p>;
  }

  const blocks = parseMarkdown(content);

  return (
    <div className="md-preview">
      {blocks.map((block, index) => {
        const key = `md-${index}`;
        switch (block.type) {
          case 'heading': {
            const Tag = `h${Math.min(block.level + 1, 5)}` as 'h2' | 'h3' | 'h4' | 'h5';
            return (
              <Tag key={key} className={`md-h md-h${block.level}`}>
                {renderInline(block.children, key)}
              </Tag>
            );
          }
          case 'paragraph':
            return (
              <p key={key} className="md-p">
                {renderInline(block.children, key)}
              </p>
            );
          case 'blockquote':
            return (
              <blockquote key={key} className="md-quote">
                {renderInline(block.children, key)}
              </blockquote>
            );
          case 'codeblock':
            return (
              <pre key={key} className="md-codeblock">
                <code>{block.code}</code>
              </pre>
            );
          case 'hr':
            return <hr key={key} className="md-hr" />;
          case 'list': {
            const ListTag = block.ordered ? 'ol' : 'ul';
            return (
              <ListTag key={key} className="md-list">
                {block.items.map((item, itemIdx) => (
                  <li key={`${key}-${itemIdx}`} className="md-list-item">
                    {item.checked !== undefined && (
                      <span
                        className={`md-check ${item.checked ? 'is-checked' : ''}`}
                        aria-label={item.checked ? 'Completed' : 'Incomplete'}
                      >
                        {item.checked ? 'x' : ''}
                      </span>
                    )}
                    <span>{renderInline(item.children, `${key}-${itemIdx}`)}</span>
                  </li>
                ))}
              </ListTag>
            );
          }
        }
      })}
    </div>
  );
}
