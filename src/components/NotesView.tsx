import { useEffect, useState, type FormEvent } from 'react';
import { Eye, FileText, Pencil, Plus, Save, Trash2 } from 'lucide-react';
import { formatTimestamp } from '../domain/dates';
import type { Note, NoteInput, Project } from '../domain/types';
import { MarkdownPreview } from './MarkdownPreview';
import { EmptyState } from './States';

const STICKY_TONES = ['butter', 'sage', 'cream', 'peach'] as const;

function getStickyExcerpt(markdown: string) {
  return markdown
    .replace(/```[\s\S]*?```/g, 'Code snippet')
    .replace(/!\[([^\]]*)\]\([^)]+\)/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/^\s*[-*+]\s+/gm, '')
    .replace(/^\s*>\s?/gm, '')
    .replace(/[*_~`]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 170);
}

export function NotesView({
  notes,
  projects,
  selectedNoteId,
  onSelectNoteId,
  onCreate,
  onUpdate,
  onDelete,
}: {
  notes: Note[];
  projects: Project[];
  selectedNoteId: string | null;
  onSelectNoteId: (id: string | null) => void;
  onCreate: (input: NoteInput) => Promise<Note>;
  onUpdate: (id: string, patch: Partial<NoteInput>) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
}) {
  const activeNote = notes.find((note) => note.id === selectedNoteId) ?? null;

  const [mode, setMode] = useState<'write' | 'preview'>('preview');
  const [creating, setCreating] = useState(false);
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [projectId, setProjectId] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const projectMap = new Map(projects.map((project) => [project.id, project]));

  useEffect(() => {
    if (activeNote) {
      setCreating(false);
      setTitle(activeNote.title);
      setBody(activeNote.body);
      setProjectId(activeNote.projectId ?? '');
      setError(null);
    }
  }, [activeNote?.id, activeNote?.updatedAt]);

  const startNew = () => {
    onSelectNoteId(null);
    setCreating(true);
    setMode('write');
    setTitle('');
    setBody('');
    setProjectId('');
    setError(null);
  };

  const selectNote = (noteId: string) => {
    setCreating(false);
    setMode('preview');
    setError(null);
    onSelectNoteId(noteId);
  };

  const handleSave = async (event: FormEvent) => {
    event.preventDefault();
    if (!title.trim()) {
      setError('Note title is required.');
      return;
    }

    setSaving(true);
    setError(null);
    try {
      const input = {
        title: title.trim(),
        body,
        projectId: projectId || null,
      };

      if (creating || !activeNote) {
        const created = await onCreate(input);
        setCreating(false);
        setMode('preview');
        onSelectNoteId(created.id);
      } else {
        await onUpdate(activeNote.id, input);
        setMode('preview');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save note.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (noteId: string) => {
    await onDelete(noteId);
    if (selectedNoteId === noteId) {
      onSelectNoteId(null);
      setCreating(false);
      setTitle('');
      setBody('');
      setProjectId('');
    }
  };

  const editorVisible = creating || activeNote !== null;

  return (
    <section className="page-section">
      <div className="page-header">
        <div>
          <p className="page-eyebrow">KNOWLEDGE</p>
          <h1 className="page-title">NOTES</h1>
        </div>
        <div className="page-actions">
          <button type="button" className="btn btn-primary" onClick={startNew}>
            <Plus size={16} aria-hidden="true" />
            New note
          </button>
        </div>
      </div>

      <div className={`notes-workspace ${editorVisible ? 'has-editor' : ''}`}>
        <section className="panel-card notes-board" aria-labelledby="notes-board-title">
          <div className="notes-board-head">
            <div>
              <h2 id="notes-board-title" className="section-label">
                All notes ({notes.length})
              </h2>
              <p className="notes-board-hint">Your thoughts, pinned like paper on a desk.</p>
            </div>
          </div>

          {notes.length === 0 ? (
            <EmptyState
              icon={<FileText size={22} aria-hidden="true" />}
              title="Your board is empty"
              description="Capture an idea, a reminder, or a longer Markdown note."
              action={
                <button type="button" className="btn btn-primary" onClick={startNew}>
                  <Plus size={16} aria-hidden="true" />
                  Pin your first note
                </button>
              }
            />
          ) : (
            <div className="notes-bento-grid" aria-label="Sticky notes">
              {notes.map((note, index) => {
                const project = note.projectId ? projectMap.get(note.projectId) : undefined;
                const tone = STICKY_TONES[index % STICKY_TONES.length];
                const excerpt = getStickyExcerpt(note.body);
                const isSelected = !creating && activeNote?.id === note.id;

                return (
                  <button
                    key={note.id}
                    type="button"
                    className={`sticky-note ${isSelected ? 'is-selected' : ''}`}
                    data-tone={tone}
                    data-tilt={index % 5}
                    aria-pressed={isSelected}
                    aria-label={`Open note: ${note.title}`}
                    onClick={() => selectNote(note.id)}
                  >
                    <span className="sticky-note-tape" aria-hidden="true" />
                    <span className="sticky-note-title">{note.title}</span>
                    <span className="sticky-note-body">
                      {excerpt || 'A blank page waiting for an idea.'}
                    </span>
                    <span className="sticky-note-meta">
                      <span>{project?.name ?? 'Personal'}</span>
                      <span>{formatTimestamp(note.updatedAt)}</span>
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </section>

        {editorVisible && (
          <aside className="panel-card notes-editor-panel" aria-label="Note editor">
            <div className="notes-editor-head">
              <div>
                <p className="section-label">{creating ? 'NEW NOTE' : 'NOTE DETAILS'}</p>
                <p className="notes-editor-hint">
                  {mode === 'preview' ? 'A paper-like reading view.' : 'Write in Markdown, save when ready.'}
                </p>
              </div>
              {activeNote && !creating && (
                <button
                  type="button"
                  className="icon-btn"
                  onClick={() => void handleDelete(activeNote.id)}
                  aria-label={`Move "${activeNote.title}" to trash`}
                  title="Move to trash"
                >
                  <Trash2 size={16} aria-hidden="true" />
                </button>
              )}
            </div>

            <form className="note-editor-form" onSubmit={handleSave}>
              <div className="editor-toolbar">
                <div className="filter-pills" role="tablist" aria-label="Note mode">
                  <button
                    type="button"
                    role="tab"
                    aria-selected={mode === 'write'}
                    className={`filter-pill ${mode === 'write' ? 'is-active' : ''}`}
                    onClick={() => setMode('write')}
                  >
                    <Pencil size={14} aria-hidden="true" /> Write
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={mode === 'preview'}
                    className={`filter-pill ${mode === 'preview' ? 'is-active' : ''}`}
                    onClick={() => setMode('preview')}
                  >
                    <Eye size={14} aria-hidden="true" /> Preview
                  </button>
                </div>
                <button type="submit" className="btn btn-primary btn-sm" disabled={saving}>
                  <Save size={15} aria-hidden="true" />
                  {saving ? 'Saving' : 'Save'}
                </button>
              </div>

              <div className="form-grid">
                <div className="field span-full">
                  <label htmlFor="note-title" className="field-label">Title</label>
                  <input
                    id="note-title"
                    type="text"
                    className="input"
                    value={title}
                    onChange={(event) => setTitle(event.target.value)}
                    placeholder="Note title..."
                    required
                  />
                </div>

                <div className="field span-full">
                  <label htmlFor="note-project" className="field-label">
                    Linked project (optional)
                  </label>
                  <select
                    id="note-project"
                    className="input"
                    value={projectId}
                    onChange={(event) => setProjectId(event.target.value)}
                  >
                    <option value="">No linked project</option>
                    {projects
                      .filter((project) => !project.archived)
                      .map((project) => (
                        <option key={project.id} value={project.id}>
                          {project.name}
                        </option>
                      ))}
                  </select>
                </div>
              </div>

              {mode === 'write' ? (
                <div className="field">
                  <label htmlFor="note-body" className="field-label">Markdown content</label>
                  <textarea
                    id="note-body"
                    className="input textarea-lg mono"
                    value={body}
                    onChange={(event) => setBody(event.target.value)}
                    placeholder={'# Heading\n\n- [x] Done item\n- [ ] Next step\n\nWrite with **bold**, *italic*, `code`, and links.'}
                  />
                </div>
              ) : (
                <div className="note-preview-surface">
                  <MarkdownPreview content={body} />
                </div>
              )}

              {error && <p className="form-error">{error}</p>}

              {activeNote && !creating && (
                <p className="muted-text mono">
                  Last saved {formatTimestamp(activeNote.updatedAt)} · Revision v{activeNote.version}
                </p>
              )}
            </form>
          </aside>
        )}
      </div>
    </section>
  );
}
