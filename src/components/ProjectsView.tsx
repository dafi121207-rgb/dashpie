import { useState, type FormEvent } from 'react';
import { Archive, ArchiveRestore, FolderKanban, Pencil, Plus, Trash2, X } from 'lucide-react';
import { formatRelativeDeadline, formatShortDate } from '../domain/dates';
import {
  PRIORITIES,
  PROJECT_STATUSES,
  type Priority,
  type Project,
  type ProjectInput,
  type ProjectStatus,
  type Task,
} from '../domain/types';
import { EmptyState, PriorityPill, StatusPill } from './States';

export function ProjectsView({
  projects,
  tasks,
  onCreate,
  onUpdate,
  onDelete,
}: {
  projects: Project[];
  tasks: Task[];
  onCreate: (input: ProjectInput) => Promise<void>;
  onUpdate: (id: string, patch: Partial<ProjectInput>) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
}) {
  const [filter, setFilter] = useState<'all' | 'archived' | ProjectStatus>('all');
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<Project | null>(null);

  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [status, setStatus] = useState<ProjectStatus>('Planning');
  const [priority, setPriority] = useState<Priority>('Medium');
  const [startDate, setStartDate] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const openCreate = () => {
    setEditing(null);
    setName('');
    setDescription('');
    setStatus('Planning');
    setPriority('Medium');
    setStartDate('');
    setDueDate('');
    setFormError(null);
    setShowForm(true);
  };

  const openEdit = (p: Project) => {
    setEditing(p);
    setName(p.name);
    setDescription(p.description);
    setStatus(p.status);
    setPriority(p.priority);
    setStartDate(p.startDate);
    setDueDate(p.dueDate);
    setFormError(null);
    setShowForm(true);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setFormError('Project name is required.');
      return;
    }
    if (startDate && dueDate && dueDate < startDate) {
      setFormError('Due date must be on or after start date.');
      return;
    }
    setSaving(true);
    setFormError(null);
    try {
      const payload: ProjectInput = { name: name.trim(), description, status, priority, startDate, dueDate };
      if (editing) {
        await onUpdate(editing.id, payload);
      } else {
        await onCreate(payload);
      }
      setShowForm(false);
      setEditing(null);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to save project.');
    } finally {
      setSaving(false);
    }
  };

  const filtered = projects.filter((p) => {
    if (filter === 'archived') return p.archived;
    if (p.archived) return false;
    if (filter === 'all') return true;
    return p.status === filter;
  });

  return (
    <section className="page-section">
      <div className="page-header">
        <div>
          <p className="page-eyebrow">PLANNING</p>
          <h1 className="page-title">PROJECTS</h1>
        </div>
        <div className="page-actions">
          <button type="button" className="btn btn-primary" onClick={openCreate}>
            <Plus size={16} aria-hidden="true" />
            New project
          </button>
        </div>
      </div>

      <div className="filter-bar" role="tablist" aria-label="Filter projects">
        {(['all', ...PROJECT_STATUSES, 'archived'] as const).map((key) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={filter === key}
            className={`filter-pill ${filter === key ? 'is-active' : ''}`}
            onClick={() => setFilter(key)}
          >
            {key === 'all' ? 'All active' : key === 'archived' ? 'Archived' : key}
          </button>
        ))}
      </div>

      {showForm && (
        <form className="panel-card form-card" onSubmit={handleSubmit}>
          <div className="form-card-header">
            <h2 className="widget-title">{editing ? 'Edit project' : 'Create project'}</h2>
            <button
              type="button"
              className="icon-btn"
              onClick={() => setShowForm(false)}
              aria-label="Close project form"
            >
              <X size={18} aria-hidden="true" />
            </button>
          </div>

          <div className="form-grid">
            <div className="field span-full">
              <label htmlFor="proj-name" className="field-label">
                Project name
              </label>
              <input
                id="proj-name"
                type="text"
                className="input"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Android Release v0.3"
                required
              />
            </div>

            <div className="field span-full">
              <label htmlFor="proj-desc" className="field-label">
                Description
              </label>
              <textarea
                id="proj-desc"
                className="input textarea-sm"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Scope, goals, or notes for this project..."
              />
            </div>

            <div className="field">
              <label htmlFor="proj-status" className="field-label">
                Status
              </label>
              <select
                id="proj-status"
                className="input"
                value={status}
                onChange={(e) => setStatus(e.target.value as ProjectStatus)}
              >
                {PROJECT_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>

            <div className="field">
              <label htmlFor="proj-priority" className="field-label">
                Priority
              </label>
              <select
                id="proj-priority"
                className="input"
                value={priority}
                onChange={(e) => setPriority(e.target.value as Priority)}
              >
                {PRIORITIES.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
            </div>

            <div className="field">
              <label htmlFor="proj-start" className="field-label">
                Start date
              </label>
              <input
                id="proj-start"
                type="date"
                className="input mono"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
              />
            </div>

            <div className="field">
              <label htmlFor="proj-due" className="field-label">
                Due date
              </label>
              <input
                id="proj-due"
                type="date"
                className="input mono"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
              />
            </div>
          </div>

          {formError && <p className="form-error">{formError}</p>}

          <div className="form-actions">
            <button type="button" className="btn btn-secondary" onClick={() => setShowForm(false)}>
              Cancel
            </button>
            <button type="submit" className="btn btn-primary" disabled={saving}>
              {editing ? 'Save changes' : 'Create project'}
            </button>
          </div>
        </form>
      )}

      {filtered.length === 0 ? (
        <div className="panel-card">
          <EmptyState
            icon={<FolderKanban size={26} aria-hidden="true" />}
            title={filter === 'archived' ? 'No archived projects' : 'No projects found'}
            description={
              filter === 'archived'
                ? 'Archived projects stay safe here out of your active views.'
                : 'Start by creating your first personal project.'
            }
            action={
              filter !== 'archived' ? (
                <button type="button" className="btn btn-primary" onClick={openCreate}>
                  <Plus size={16} aria-hidden="true" />
                  Create project
                </button>
              ) : undefined
            }
          />
        </div>
      ) : (
        <div className="cards-grid">
          {filtered.map((project) => {
            const linked = tasks.filter((t) => t.projectId === project.id);
            const done = linked.filter((t) => t.status === 'Done').length;
            const pct = linked.length === 0 ? 0 : Math.round((done / linked.length) * 100);
            return (
              <article className="panel-card entity-card" key={project.id}>
                <div className="entity-card-head">
                  <div>
                    <h2 className="entity-title">{project.name}</h2>
                    <div className="badge-row">
                      <StatusPill status={project.status} />
                      <PriorityPill priority={project.priority} />
                    </div>
                  </div>
                  <div className="row-actions">
                    <button
                      type="button"
                      className="icon-btn"
                      onClick={() => openEdit(project)}
                      aria-label={`Edit ${project.name}`}
                      title="Edit project"
                    >
                      <Pencil size={16} aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      className="icon-btn"
                      onClick={() => void onUpdate(project.id, { archived: !project.archived })}
                      aria-label={project.archived ? `Restore ${project.name}` : `Archive ${project.name}`}
                      title={project.archived ? 'Restore from archive' : 'Archive project'}
                    >
                      {project.archived ? (
                        <ArchiveRestore size={16} aria-hidden="true" />
                      ) : (
                        <Archive size={16} aria-hidden="true" />
                      )}
                    </button>
                    <button
                      type="button"
                      className="icon-btn danger-hover"
                      onClick={() => void onDelete(project.id)}
                      aria-label={`Move ${project.name} to trash`}
                      title="Move to trash"
                    >
                      <Trash2 size={16} aria-hidden="true" />
                    </button>
                  </div>
                </div>

                {project.description && <p className="entity-desc">{project.description}</p>}

                <div className="entity-progress">
                  <div className="metric-bar-meta">
                    <span className="muted-text">
                      {linked.length === 0 ? 'No linked tasks' : `${done} of ${linked.length} tasks done`}
                    </span>
                    <span className="mono">{linked.length === 0 ? '—' : `${pct}%`}</span>
                  </div>
                  <div className="metric-bar-track" aria-hidden="true">
                    <div className="metric-bar-fill fill-lime" style={{ width: `${pct}%` }} />
                  </div>
                </div>

                <div className="entity-footer mono muted-text">
                  <span>
                    {project.dueDate
                      ? `Due ${formatShortDate(project.dueDate)} (${formatRelativeDeadline(project.dueDate)})`
                      : 'No due date'}
                  </span>
                  <span>v{project.version}</span>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
