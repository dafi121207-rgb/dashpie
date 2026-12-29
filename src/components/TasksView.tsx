import { useState, type FormEvent } from 'react';
import { Check, CheckSquare, Circle, Pencil, Plus, Trash2, X } from 'lucide-react';
import { classifyDeadline, formatRelativeDeadline, formatShortDate } from '../domain/dates';
import {
  PRIORITIES,
  TASK_STATUSES,
  type Priority,
  type Project,
  type Task,
  type TaskInput,
  type TaskStatus,
} from '../domain/types';
import { EmptyState, PriorityPill, StatusPill } from './States';

export function TasksView({
  tasks,
  projects,
  onCreate,
  onUpdate,
  onDelete,
}: {
  tasks: Task[];
  projects: Project[];
  onCreate: (input: TaskInput) => Promise<void>;
  onUpdate: (id: string, patch: Partial<TaskInput>) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
}) {
  const [statusFilter, setStatusFilter] = useState<'all' | TaskStatus>('all');
  const [projectFilter, setProjectFilter] = useState<string>('all');
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<Task | null>(null);

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [status, setStatus] = useState<TaskStatus>('Todo');
  const [priority, setPriority] = useState<Priority>('Medium');
  const [projectId, setProjectId] = useState<string>('');
  const [dueDate, setDueDate] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const projectMap = new Map(projects.map((p) => [p.id, p]));
  const activeProjects = projects.filter((p) => !p.archived);

  const openCreate = () => {
    setEditing(null);
    setTitle('');
    setDescription('');
    setStatus('Todo');
    setPriority('Medium');
    setProjectId(projectFilter !== 'all' && projectFilter !== 'none' ? projectFilter : '');
    setDueDate('');
    setFormError(null);
    setShowForm(true);
  };

  const openEdit = (t: Task) => {
    setEditing(t);
    setTitle(t.title);
    setDescription(t.description);
    setStatus(t.status);
    setPriority(t.priority);
    setProjectId(t.projectId ?? '');
    setDueDate(t.dueDate);
    setFormError(null);
    setShowForm(true);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      setFormError('Task title is required.');
      return;
    }
    setSaving(true);
    setFormError(null);
    try {
      const payload: TaskInput = {
        title: title.trim(),
        description,
        status,
        priority,
        projectId: projectId || null,
        dueDate,
      };
      if (editing) {
        await onUpdate(editing.id, payload);
      } else {
        await onCreate(payload);
      }
      setShowForm(false);
      setEditing(null);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to save task.');
    } finally {
      setSaving(false);
    }
  };

  const filtered = tasks
    .filter((t) => (statusFilter === 'all' ? true : t.status === statusFilter))
    .filter((t) => {
      if (projectFilter === 'all') return true;
      if (projectFilter === 'none') return !t.projectId;
      return t.projectId === projectFilter;
    })
    .sort((a, b) => {
      const doneDiff = Number(a.status === 'Done') - Number(b.status === 'Done');
      if (doneDiff !== 0) return doneDiff;
      if (a.dueDate && b.dueDate) return a.dueDate.localeCompare(b.dueDate);
      if (a.dueDate) return -1;
      if (b.dueDate) return 1;
      return b.updatedAt - a.updatedAt;
    });

  return (
    <section className="page-section">
      <div className="page-header">
        <div>
          <p className="page-eyebrow">EXECUTION</p>
          <h1 className="page-title">TASKS</h1>
        </div>
        <div className="page-actions">
          <button type="button" className="btn btn-primary" onClick={openCreate}>
            <Plus size={16} aria-hidden="true" />
            New task
          </button>
        </div>
      </div>

      <div className="filter-bar-split">
        <div className="filter-pills" role="tablist" aria-label="Filter tasks by status">
          {(['all', ...TASK_STATUSES] as const).map((key) => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={statusFilter === key}
              className={`filter-pill ${statusFilter === key ? 'is-active' : ''}`}
              onClick={() => setStatusFilter(key)}
            >
              {key === 'all' ? 'All' : key}
            </button>
          ))}
        </div>

        <div className="filter-select-wrap">
          <label htmlFor="task-project-filter" className="sr-only">
            Filter by project
          </label>
          <select
            id="task-project-filter"
            className="input input-pill"
            value={projectFilter}
            onChange={(e) => setProjectFilter(e.target.value)}
          >
            <option value="all">All projects</option>
            <option value="none">Unassigned</option>
            {activeProjects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </div>
      </div>

      {showForm && (
        <form className="panel-card form-card" onSubmit={handleSubmit}>
          <div className="form-card-header">
            <h2 className="widget-title">{editing ? 'Edit task' : 'Create task'}</h2>
            <button
              type="button"
              className="icon-btn"
              onClick={() => setShowForm(false)}
              aria-label="Close task form"
            >
              <X size={18} aria-hidden="true" />
            </button>
          </div>

          <div className="form-grid">
            <div className="field span-full">
              <label htmlFor="task-title" className="field-label">
                Task title
              </label>
              <input
                id="task-title"
                type="text"
                className="input"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="What needs to get done?"
                required
              />
            </div>

            <div className="field span-full">
              <label htmlFor="task-desc" className="field-label">
                Details (optional)
              </label>
              <textarea
                id="task-desc"
                className="input textarea-sm"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Acceptance notes or links..."
              />
            </div>

            <div className="field">
              <label htmlFor="task-status" className="field-label">
                Status
              </label>
              <select
                id="task-status"
                className="input"
                value={status}
                onChange={(e) => setStatus(e.target.value as TaskStatus)}
              >
                {TASK_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>

            <div className="field">
              <label htmlFor="task-priority" className="field-label">
                Priority
              </label>
              <select
                id="task-priority"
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
              <label htmlFor="task-project" className="field-label">
                Project
              </label>
              <select
                id="task-project"
                className="input"
                value={projectId}
                onChange={(e) => setProjectId(e.target.value)}
              >
                <option value="">No project</option>
                {activeProjects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="field">
              <label htmlFor="task-due" className="field-label">
                Due date
              </label>
              <input
                id="task-due"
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
              {editing ? 'Save changes' : 'Create task'}
            </button>
          </div>
        </form>
      )}

      {filtered.length === 0 ? (
        <div className="panel-card">
          <EmptyState
            icon={<CheckSquare size={26} aria-hidden="true" />}
            title="No tasks match this view"
            description="Create a task or adjust the active status and project filters."
            action={
              <button type="button" className="btn btn-primary" onClick={openCreate}>
                <Plus size={16} aria-hidden="true" />
                Create task
              </button>
            }
          />
        </div>
      ) : (
        <div className="panel-card list-panel">
          {filtered.map((task) => {
            const proj = task.projectId ? projectMap.get(task.projectId) : undefined;
            const urgency = classifyDeadline(task.dueDate, task.status === 'Done');
            return (
              <div className="task-row" key={task.id}>
                <button
                  type="button"
                  className="check-btn"
                  onClick={() =>
                    void onUpdate(task.id, { status: task.status === 'Done' ? 'Todo' : 'Done' })
                  }
                  aria-label={task.status === 'Done' ? `Mark "${task.title}" incomplete` : `Mark "${task.title}" done`}
                >
                  {task.status === 'Done' ? (
                    <Check size={18} className="lime-text" aria-hidden="true" />
                  ) : (
                    <Circle size={18} aria-hidden="true" />
                  )}
                </button>

                <div className="task-row-main">
                  <span className={`task-row-title ${task.status === 'Done' ? 'is-done' : ''}`}>
                    {task.title}
                  </span>
                  {task.description && <p className="task-row-desc">{task.description}</p>}
                  <div className="badge-row">
                    <StatusPill status={task.status} />
                    <PriorityPill priority={task.priority} />
                    {proj && <span className="pill-badge tone-neutral">{proj.name}</span>}
                    {task.dueDate && (
                      <span
                        className={`pill-badge mono ${
                          urgency === 'overdue' || urgency === 'due-soon' ? 'tone-orange' : 'tone-muted'
                        }`}
                      >
                        {formatShortDate(task.dueDate)} · {formatRelativeDeadline(task.dueDate)}
                      </span>
                    )}
                  </div>
                </div>

                <div className="row-actions">
                  <button
                    type="button"
                    className="icon-btn"
                    onClick={() => openEdit(task)}
                    aria-label={`Edit ${task.title}`}
                    title="Edit task"
                  >
                    <Pencil size={16} aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    className="icon-btn danger-hover"
                    onClick={() => void onDelete(task.id)}
                    aria-label={`Move ${task.title} to trash`}
                    title="Move to trash"
                  >
                    <Trash2 size={16} aria-hidden="true" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
