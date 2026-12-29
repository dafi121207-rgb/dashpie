import { useEffect, useState, type FormEvent } from 'react';
import { Eye, FileText, Pencil, Plus, Save, Trash2 } from 'lucide-react';
import { formatTimestamp } from '../domain/dates';
import type { Note, NoteInput, Project } from '../domain/types';
import { MarkdownPreview } from './MarkdownPreview';
import { EmptyState } from './States';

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
  const activeNote = notes.find((n) => n.id === selectedNoteId) ?? null;

  const [mode, setMode] = useState<'write' | 'preview'>('write');
  const [creating, setCreating] = useState(false);
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [projectId, setProjectId] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const projectMap = new Map(projects.map((p) => [p.id, p]));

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

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      setError('Note title is required.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      if (creating || !activeNote) {
        const created = await onCreate({
          title: title.trim(),
          body,
          projectId: projectId || null,
        });
        setCreating(false);
        onSelectNoteId(created.id);
      } else {
        await onUpdate(activeNote.id, {
          title: title.trim(),
          body,
          projectId: projectId || null,
        });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save note.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    await onDelete(id);
    if (selectedNoteId === id) {
      onSelectNoteId(null);
      setCreating(false);
      setTitle('');
      setBody('');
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

      <div className="notes-split">
        <div className="panel-card notes-sidebar">
          <h2 className="section-label">All notes ({notes.length})</h2>
          {notes.length === 0 ? (
            <EmptyState
              icon={<FileText size={22} aria-hidden="true" />}
              title="No notes yet"
              description="Write personal docs, specs, or logs in Markdown."
            />
          ) : (
            <div className="notes-list" role="listbox" aria-label="Notes list">
              {notes.map((note) => {
                const proj = note.projectId ? projectMap.get(note.projectId) : undefined;
                const isSelected = !creating && activeNote?.id === note.id;
                return (
                  <button
                    key={note.id}
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    className={`note-list-item ${isSelected ? 'is-selected' : ''}`}
                    onClick={() => {
                      setCreating(false);
                      onSelectNoteId(note.id);
                    }}
                  >
                    <span className="note-list-title">{note.title}</span>
                    <span className="note-list-snippet">
                      {note.body.replace(/\s+/g, ' ').slice(0, 80) || 'Empty note'}
                    </span>
                    <span className="note-list-meta mono muted-text">
                      {proj ? `${proj.name} · ` : ''}
                      {formatTimestamp(note.updatedAt)}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <div className="panel-card notes-editor-panel">
          {!editorVisible ? (
            <EmptyState
              icon={<FileText size={28} aria-hidden="true" />}
              title="Select a note or start writing"
              description="Notes support headings, bold, italic, links, checklists, blockquotes, and code blocks."
              action={
                <button type="button" className="btn btn-primary" onClick={startNew}>
                  <Plus size={16} aria-hidden="true" />
                  Create Markdown note
                </button>
              }
            />
          ) : (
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

                <div className="row-actions">
                  {activeNote && !creating && (
                    <button
                      type="button"
                      className="icon-btn danger-hover"
                      onClick={() => void handleDelete(activeNote.id)}
                      aria-label={`Move "${activeNote.title}" to trash`}
                      title="Move to trash"
                    >
                      <Trash2 size={16} aria-hidden="true" />
                    </button>
                  )}
                  <button type="submit" className="btn btn-primary btn-sm" disabled={saving}>
                    <Save size={15} aria-hidden="true" />
                    Save
                  </button>
                </div>
              </div>

              <div className="form-grid">
                <div className="field span-full">
                  <label htmlFor="note-title" className="field-label">
                    Title
                  </label>
                  <input
                    id="note-title"
                    type="text"
                    className="input"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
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
                    onChange={(e) => setProjectId(e.target.value)}
                  >
                    <option value="">No linked project</option>
                    {projects
                      .filter((p) => !p.archived)
                      .map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name}
                        </option>
                      ))}
                  </select>
                </div>
              </div>

              {mode === 'write' ? (
                <div className="field">
                  <label htmlFor="note-body" className="field-label">
                    Markdown content
                  </label>
                  <textarea
                    id="note-body"
                    className="input textarea-lg mono"
                    value={body}
                    onChange={(e) => setBody(e.target.value)}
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
          )}
        </div>
      </div>
    </section>
  );
}
