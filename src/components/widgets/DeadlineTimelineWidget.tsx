import { CalendarClock, Plus } from 'lucide-react';
import {
  classifyDeadline,
  daysUntilDate,
  formatRelativeDeadline,
  formatShortDate,
} from '../../domain/dates';
import type { Project, Task, ViewRoute } from '../../domain/types';
import { EmptyState } from '../States';

export interface TimelineItem {
  id: string;
  kind: 'project' | 'task';
  title: string;
  dueDate: string;
  urgency: ReturnType<typeof classifyDeadline>;
  diff: number;
}

export function buildTimelineItems(projects: Project[], tasks: Task[]): TimelineItem[] {
  const items: TimelineItem[] = [];

  for (const p of projects) {
    if (p.archived || !p.dueDate) continue;
    const diff = daysUntilDate(p.dueDate);
    if (diff === null) continue;
    items.push({
      id: p.id,
      kind: 'project',
      title: p.name,
      dueDate: p.dueDate,
      urgency: classifyDeadline(p.dueDate, p.status === 'Completed'),
      diff,
    });
  }

  for (const t of tasks) {
    if (!t.dueDate || t.status === 'Done') continue;
    const diff = daysUntilDate(t.dueDate);
    if (diff === null) continue;
    items.push({
      id: t.id,
      kind: 'task',
      title: t.title,
      dueDate: t.dueDate,
      urgency: classifyDeadline(t.dueDate, false),
      diff,
    });
  }

  return items.sort((a, b) => a.diff - b.diff || a.title.localeCompare(b.title));
}

export function DeadlineTimelineWidget({
  projects,
  tasks,
  onNavigate,
}: {
  projects: Project[];
  tasks: Task[];
  onNavigate: (r: ViewRoute) => void;
}) {
  const items = buildTimelineItems(projects, tasks).slice(0, 5);

  if (items.length === 0) {
    return (
      <EmptyState
        icon={<CalendarClock size={22} aria-hidden="true" />}
        title="No deadlines scheduled"
        description="Add a due date to a project or task to see it on the timeline."
        action={
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => onNavigate('deadlines')}>
            <Plus size={14} aria-hidden="true" />
            Manage deadlines
          </button>
        }
      />
    );
  }

  const maxSpan = 21; // days window

  return (
    <div className="timeline-widget">
      <div className="chart-legend" aria-label="Timeline legend">
        <span className="legend-item">
          <span className="legend-swatch swatch-orange" aria-hidden="true" />
          Overdue / Due ≤ 3d
        </span>
        <span className="legend-item">
          <span className="legend-swatch swatch-lime" aria-hidden="true" />
          Project on track
        </span>
        <span className="legend-item">
          <span className="legend-swatch swatch-white" aria-hidden="true" />
          Task upcoming
        </span>
      </div>

      <div className="timeline-rows" role="list" aria-label="Upcoming deadlines">
        {items.map((item) => {
          const isAttention = item.urgency === 'overdue' || item.urgency === 'due-soon';
          const barClass = isAttention
            ? 'bar-orange'
            : item.kind === 'project'
              ? 'bar-lime'
              : 'bar-white';
          const clampedDiff = Math.max(0, Math.min(maxSpan, item.diff));
          const leftPct = item.diff < 0 ? 0 : Math.min(72, (clampedDiff / maxSpan) * 72);
          const widthPct = item.diff < 0 ? 34 : Math.max(22, 100 - leftPct - 4);

          return (
            <div className="timeline-row" role="listitem" key={`${item.kind}-${item.id}`}>
              <div className="timeline-row-meta">
                <span className="timeline-item-title">{item.title}</span>
                <span className="mono timeline-item-date">
                  {formatShortDate(item.dueDate)} · {formatRelativeDeadline(item.dueDate)}
                </span>
              </div>
              <div className="timeline-track" aria-hidden="true">
                <span
                  className={`timeline-pill ${barClass}`}
                  style={{ marginLeft: `${leftPct}%`, width: `${Math.min(widthPct, 100 - leftPct)}%` }}
                >
                  {item.kind === 'project' ? 'Project' : 'Task'}
                </span>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
