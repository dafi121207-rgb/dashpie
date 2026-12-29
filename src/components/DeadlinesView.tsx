import { AlertTriangle, CalendarClock, CheckCircle2, Clock } from 'lucide-react';
import { formatRelativeDeadline, formatShortDate } from '../domain/dates';
import type { Project, Task, ViewRoute } from '../domain/types';
import { buildTimelineItems, DeadlineTimelineWidget } from './widgets/DeadlineTimelineWidget';
import { EmptyState } from './States';

export function DeadlinesView({
  projects,
  tasks,
  onNavigate,
  onToggleTask,
}: {
  projects: Project[];
  tasks: Task[];
  onNavigate: (r: ViewRoute) => void;
  onToggleTask: (task: Task) => Promise<void>;
}) {
  const items = buildTimelineItems(projects, tasks);
  const overdue = items.filter((i) => i.urgency === 'overdue');
  const dueSoon = items.filter((i) => i.urgency === 'due-soon');
  const later = items.filter((i) => i.urgency === 'upcoming');

  const taskMap = new Map(tasks.map((t) => [t.id, t]));

  const renderGroup = (
    heading: string,
    list: typeof items,
    tone: 'orange' | 'lime' | 'neutral',
    Icon: typeof AlertTriangle,
  ) => {
    if (list.length === 0) return null;
    return (
      <section className="panel-card">
        <div className="deadline-group-head">
          <h2 className="widget-title">
            <Icon size={18} className={tone === 'orange' ? 'orange-text' : tone === 'lime' ? 'lime-text' : ''} aria-hidden="true" />
            {heading}
          </h2>
          <span className={`pill-badge mono tone-${tone}`}>{list.length}</span>
        </div>

        <div className="compact-list">
          {list.map((item) => (
            <div className="deadline-row" key={`${item.kind}-${item.id}`}>
              <div>
                <span className="compact-item-title">{item.title}</span>
                <div className="badge-row">
                  <span className="pill-badge tone-neutral">
                    {item.kind === 'project' ? 'Project' : 'Task'}
                  </span>
                  <span className={`pill-badge mono ${tone === 'orange' ? 'tone-orange' : 'tone-muted'}`}>
                    {formatShortDate(item.dueDate)} · {formatRelativeDeadline(item.dueDate)}
                  </span>
                </div>
              </div>
              {item.kind === 'task' ? (
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => {
                    const found = taskMap.get(item.id);
                    if (found) void onToggleTask(found);
                  }}
                >
                  <CheckCircle2 size={14} aria-hidden="true" />
                  Mark done
                </button>
              ) : (
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => onNavigate('projects')}
                >
                  Open
                </button>
              )}
            </div>
          ))}
        </div>
      </section>
    );
  };

  return (
    <section className="page-section">
      <div className="page-header">
        <div>
          <p className="page-eyebrow">SCHEDULE</p>
          <h1 className="page-title">DEADLINES</h1>
        </div>
      </div>

      <section className="panel-card">
        <h2 className="widget-title" style={{ marginBottom: 14 }}>
          Timeline overview
        </h2>
        <DeadlineTimelineWidget projects={projects} tasks={tasks} onNavigate={onNavigate} />
      </section>

      {items.length === 0 ? (
        <div className="panel-card">
          <EmptyState
            icon={<CalendarClock size={26} aria-hidden="true" />}
            title="No upcoming deadlines"
            description="Set due dates inside Projects or Tasks to track them here."
            action={
              <button type="button" className="btn btn-secondary" onClick={() => onNavigate('tasks')}>
                Go to tasks
              </button>
            }
          />
        </div>
      ) : (
        <div className="deadline-groups">
          {renderGroup('Overdue', overdue, 'orange', AlertTriangle)}
          {renderGroup('Due within 3 days', dueSoon, 'orange', Clock)}
          {renderGroup('Upcoming', later, 'lime', CalendarClock)}
        </div>
      )}
    </section>
  );
}
