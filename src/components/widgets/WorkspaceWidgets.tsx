import { useState, type FormEvent } from 'react';
import { Check, Circle, FileText, FolderKanban, Plus } from 'lucide-react';
import { formatRelativeDeadline } from '../../domain/dates';
import type { Note, Project, Task, ViewRoute } from '../../domain/types';
import { EmptyState, PriorityPill, StatusPill } from '../States';

export function ActiveProjectsWidget({
  projects,
  tasks,
  onNavigate,
}: {
  projects: Project[];
  tasks: Task[];
  onNavigate: (r: ViewRoute) => void;
}) {
  const active = projects.filter((p) => !p.archived).slice(0, 4);

  if (active.length === 0) {
    return (
      <EmptyState
        icon={<FolderKanban size={22} aria-hidden="true" />}
        title="No projects yet"
        description="Create a project to organize related tasks, notes, and deadlines."
        action={
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => onNavigate('projects')}>
            <Plus size={14} aria-hidden="true" />
            New project
          </button>
        }
      />
    );
  }

  return (
    <div className="compact-list">
      {active.map((project) => {
        const linked = tasks.filter((t) => t.projectId === project.id);
        const done = linked.filter((t) => t.status === 'Done').length;
        const pct = linked.length === 0 ? 0 : Math.round((done / linked.length) * 100);
        return (
          <div className="compact-project-row" key={project.id}>
            <div className="compact-project-top">
              <span className="compact-item-title">{project.name}</span>
              <StatusPill status={project.status} />
            </div>
            <div className="compact-project-meta">
              <span className="mono muted-text">
                {linked.length === 0 ? 'No linked tasks' : `${done}/${linked.length} tasks (${pct}%)`}
              </span>
              {project.dueDate && (
                <span className="mono muted-text">{formatRelativeDeadline(project.dueDate)}</span>
              )}
            </div>
            {linked.length > 0 && (
              <div className="metric-bar-track" aria-hidden="true">
                <div className="metric-bar-fill fill-lime" style={{ width: `${pct}%` }} />
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

export function UpcomingTasksWidget({
  tasks,
  onToggleTask,
  onQuickAddTask,
}: {
  tasks: Task[];
  onToggleTask: (task: Task) => Promise<void>;
  onQuickAddTask: (title: string) => Promise<void>;
}) {
  const [quickTitle, setQuickTitle] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const openTasks = tasks
    .filter((t) => t.status !== 'Done')
    .sort((a, b) => {
      if (a.dueDate && b.dueDate) return a.dueDate.localeCompare(b.dueDate);
      if (a.dueDate) return -1;
      if (b.dueDate) return 1;
      const rank = { High: 0, Medium: 1, Low: 2 };
      return rank[a.priority] - rank[b.priority];
    })
    .slice(0, 5);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!quickTitle.trim() || submitting) return;
    setSubmitting(true);
    try {
      await onQuickAddTask(quickTitle.trim());
      setQuickTitle('');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="widget-interactive">
      <form className="quick-add-row" onSubmit={handleSubmit}>
        <label htmlFor="widget-quick-task" className="sr-only">
          Quick add task
        </label>
        <input
          id="widget-quick-task"
          type="text"
          className="input"
          placeholder="Quick add a task..."
          value={quickTitle}
          onChange={(e) => setQuickTitle(e.target.value)}
        />
        <button type="submit" className="btn btn-primary btn-sm" disabled={!quickTitle.trim() || submitting}>
          <Plus size={16} aria-hidden="true" />
          Add
        </button>
      </form>

      {openTasks.length === 0 ? (
        <EmptyState
          title="All clear"
          description={tasks.length === 0 ? 'Add your first task above.' : 'Every task is marked complete.'}
        />
      ) : (
        <div className="compact-list">
          {openTasks.map((task) => (
            <div className="compact-task-row" key={task.id}>
              <button
                type="button"
                className="check-btn"
                onClick={() => void onToggleTask(task)}
                aria-label={`Mark "${task.title}" done`}
              >
                {task.status === 'Done' ? (
                  <Check size={16} className="lime-text" aria-hidden="true" />
                ) : (
                  <Circle size={16} aria-hidden="true" />
                )}
              </button>
              <div className="compact-task-body">
                <span className="compact-item-title">{task.title}</span>
                {task.dueDate && (
                  <span className="mono muted-text">{formatRelativeDeadline(task.dueDate)}</span>
                )}
              </div>
              <PriorityPill priority={task.priority} />
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export function QuickNotesWidget({
  notes,
  onQuickAddNote,
  onOpenNotes,
}: {
  notes: Note[];
  onQuickAddNote: (title: string, body: string) => Promise<void>;
  onOpenNotes: () => void;
}) {
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [saving, setSaving] = useState(false);

  const recent = notes.slice(0, 3);

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    if (!title.trim() || saving) return;
    setSaving(true);
    try {
      await onQuickAddNote(title.trim(), body);
      setTitle('');
      setBody('');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="widget-interactive">
      <form className="quick-note-form" onSubmit={handleSave}>
        <label htmlFor="widget-quick-note-title" className="sr-only">
          Note title
        </label>
        <input
          id="widget-quick-note-title"
          type="text"
          className="input"
          placeholder="Note title..."
          value={title}
          onChange={(e) => setTitle(e.target.value)}
        />
        <label htmlFor="widget-quick-note-body" className="sr-only">
          Note body (Markdown)
        </label>
        <textarea
          id="widget-quick-note-body"
          className="input textarea-sm"
          placeholder="Markdown note..."
          value={body}
          onChange={(e) => setBody(e.target.value)}
        />
        <div className="quick-note-actions">
          <button type="submit" className="btn btn-primary btn-sm" disabled={!title.trim() || saving}>
            <Plus size={16} aria-hidden="true" />
            Save note
          </button>
          <button type="button" className="btn btn-secondary btn-sm" onClick={onOpenNotes}>
            All notes
          </button>
        </div>
      </form>

      {recent.length === 0 ? (
        <EmptyState
          icon={<FileText size={20} aria-hidden="true" />}
          title="No notes yet"
          description="Capture ideas, specs, or quick logs in Markdown."
        />
      ) : (
        <div className="recent-notes-grid">
          {recent.map((note, index) => (
            <button
              type="button"
              className="mini-note-card"
              data-tone={['butter', 'sage', 'cream'][index % 3]}
              key={note.id}
              onClick={onOpenNotes}
            >
              <span className="mini-note-title">{note.title}</span>
              <span className="mini-note-snippet">
                {note.body.replace(/\s+/g, ' ').slice(0, 72) || 'Empty note'}
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
