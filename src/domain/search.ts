import type { Note, Project, Task } from './types';

export interface SearchResult {
  id: string;
  kind: 'project' | 'task' | 'note';
  title: string;
  subtitle: string;
  meta: string;
  score: number;
}

export function searchWorkspace(
  query: string,
  data: { projects: Project[]; tasks: Task[]; notes: Note[] },
): SearchResult[] {
  const q = query.trim().toLowerCase();
  if (!q) return [];

  const results: SearchResult[] = [];
  const projectNameById = new Map(data.projects.map((p) => [p.id, p.name]));

  for (const p of data.projects) {
    const titleMatch = p.name.toLowerCase().includes(q);
    const descMatch = p.description.toLowerCase().includes(q);
    if (titleMatch || descMatch) {
      results.push({
        id: p.id,
        kind: 'project',
        title: p.name,
        subtitle: p.description || `${p.status} · ${p.priority} priority`,
        meta: p.archived ? 'Archived' : p.status,
        score: titleMatch ? (p.name.toLowerCase().startsWith(q) ? 100 : 80) : 40,
      });
    }
  }

  for (const t of data.tasks) {
    const titleMatch = t.title.toLowerCase().includes(q);
    const descMatch = t.description.toLowerCase().includes(q);
    if (titleMatch || descMatch) {
      const proj = t.projectId ? projectNameById.get(t.projectId) : undefined;
      results.push({
        id: t.id,
        kind: 'task',
        title: t.title,
        subtitle: proj ? `Project: ${proj}` : t.description || `${t.priority} priority`,
        meta: t.status,
        score: titleMatch ? (t.title.toLowerCase().startsWith(q) ? 95 : 75) : 35,
      });
    }
  }

  for (const n of data.notes) {
    const titleMatch = n.title.toLowerCase().includes(q);
    const bodyMatch = n.body.toLowerCase().includes(q);
    if (titleMatch || bodyMatch) {
      results.push({
        id: n.id,
        kind: 'note',
        title: n.title,
        subtitle: n.body.replace(/\s+/g, ' ').slice(0, 90) || 'Empty note',
        meta: 'Note',
        score: titleMatch ? (n.title.toLowerCase().startsWith(q) ? 90 : 70) : 30,
      });
    }
  }

  return results.sort((a, b) => b.score - a.score || a.title.localeCompare(b.title)).slice(0, 24);
}
