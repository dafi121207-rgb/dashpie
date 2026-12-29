import { RotateCcw, Trash2, X } from 'lucide-react';
import type { Note, Project, Task } from '../domain/types';
import { EmptyState } from './States';
import { useDialogFocus } from '../hooks/useDialogFocus';

export function TrashModal({
  open,
  onClose,
  projects,
  tasks,
  notes,
  onRestoreProject,
  onRestoreTask,
  onRestoreNote,
  onDeleteProjectForever,
  onDeleteTaskForever,
  onDeleteNoteForever,
}: {
  open: boolean;
  onClose: () => void;
  projects: Project[];
  tasks: Task[];
  notes: Note[];
  onRestoreProject: (id: string) => Promise<void>;
  onRestoreTask: (id: string) => Promise<void>;
  onRestoreNote: (id: string) => Promise<void>;
  onDeleteProjectForever: (id: string) => Promise<void>;
  onDeleteTaskForever: (id: string) => Promise<void>;
  onDeleteNoteForever: (id: string) => Promise<void>;
}) {
  const dialogRef = useDialogFocus<HTMLDivElement>(open);

  if (!open) return null;

  const total = projects.length + tasks.length + notes.length;

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="trash-title">
      <div ref={dialogRef} className="modal-panel" tabIndex={-1}>
        <div className="modal-header">
          <div>
            <h2 id="trash-title" className="modal-title">
              TRASH ({total})
            </h2>
            <p className="muted-text">Soft-deleted items keep tombstones ready for Phase 2 sync.</p>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close trash">
            <X size={20} aria-hidden="true" />
          </button>
        </div>

        {total === 0 ? (
          <EmptyState
            icon={<Trash2 size={24} aria-hidden="true" />}
            title="Trash is empty"
            description="Deleted projects, tasks, and notes appear here so you can restore them."
          />
        ) : (
          <div className="trash-groups">
            {projects.length > 0 && (
              <section className="modal-section">
                <h3 className="section-label">Projects</h3>
                {projects.map((p) => (
                  <div className="trash-row" key={p.id}>
                    <span>{p.name}</span>
                    <div className="row-actions">
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() => void onRestoreProject(p.id)}
                      >
                        <RotateCcw size={14} aria-hidden="true" /> Restore
                      </button>
                      <button
                        type="button"
                        className="icon-btn danger-hover"
                        onClick={() => void onDeleteProjectForever(p.id)}
                        aria-label={`Permanently delete ${p.name}`}
                      >
                        <Trash2 size={15} aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                ))}
              </section>
            )}

            {tasks.length > 0 && (
              <section className="modal-section">
                <h3 className="section-label">Tasks</h3>
                {tasks.map((t) => (
                  <div className="trash-row" key={t.id}>
                    <span>{t.title}</span>
                    <div className="row-actions">
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() => void onRestoreTask(t.id)}
                      >
                        <RotateCcw size={14} aria-hidden="true" /> Restore
                      </button>
                      <button
                        type="button"
                        className="icon-btn danger-hover"
                        onClick={() => void onDeleteTaskForever(t.id)}
                        aria-label={`Permanently delete ${t.title}`}
                      >
                        <Trash2 size={15} aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                ))}
              </section>
            )}

            {notes.length > 0 && (
              <section className="modal-section">
                <h3 className="section-label">Notes</h3>
                {notes.map((n) => (
                  <div className="trash-row" key={n.id}>
                    <span>{n.title}</span>
                    <div className="row-actions">
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() => void onRestoreNote(n.id)}
                      >
                        <RotateCcw size={14} aria-hidden="true" /> Restore
                      </button>
                      <button
                        type="button"
                        className="icon-btn danger-hover"
                        onClick={() => void onDeleteNoteForever(n.id)}
                        aria-label={`Permanently delete ${n.title}`}
                      >
                        <Trash2 size={15} aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                ))}
              </section>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
