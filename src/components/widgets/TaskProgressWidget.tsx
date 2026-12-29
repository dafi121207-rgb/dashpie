import { BarChart3 } from 'lucide-react';
import type { Task, ViewRoute } from '../../domain/types';
import { EmptyState } from '../States';

export function TaskProgressWidget({
  tasks,
  onNavigate,
}: {
  tasks: Task[];
  onNavigate: (r: ViewRoute) => void;
}) {
  if (tasks.length === 0) {
    return (
      <EmptyState
        icon={<BarChart3 size={22} aria-hidden="true" />}
        title="No activity yet"
        description="Task status and priority distribution will appear once you add tasks."
        action={
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => onNavigate('tasks')}>
            Add a task
          </button>
        }
      />
    );
  }

  const total = tasks.length;
  const doneCount = tasks.filter((t) => t.status === 'Done').length;
  const doingCount = tasks.filter((t) => t.status === 'Doing').length;
  const todoCount = tasks.filter((t) => t.status === 'Todo').length;

  const highOpen = tasks.filter((t) => t.priority === 'High' && t.status !== 'Done').length;
  const medOpen = tasks.filter((t) => t.priority === 'Medium' && t.status !== 'Done').length;
  const lowOpen = tasks.filter((t) => t.priority === 'Low' && t.status !== 'Done').length;

  const statusRows = [
    { label: 'Completed', count: doneCount, tone: 'lime', pct: Math.round((doneCount / total) * 100) },
    { label: 'In progress', count: doingCount, tone: 'white', pct: Math.round((doingCount / total) * 100) },
    { label: 'To do', count: todoCount, tone: 'muted', pct: Math.round((todoCount / total) * 100) },
  ];

  const openTotal = Math.max(1, highOpen + medOpen + lowOpen);
  const priorityRows = [
    { label: 'High priority open', count: highOpen, tone: 'orange', pct: Math.round((highOpen / openTotal) * 100) },
    { label: 'Medium priority open', count: medOpen, tone: 'white', pct: Math.round((medOpen / openTotal) * 100) },
    { label: 'Low priority open', count: lowOpen, tone: 'muted', pct: Math.round((lowOpen / openTotal) * 100) },
  ];

  return (
    <div className="progress-widget">
      <p className="sr-only">
        {doneCount} completed, {doingCount} in progress, {todoCount} to do out of {total} total tasks.
      </p>

      <div className="chart-legend" aria-hidden="true">
        <span className="legend-item">
          <span className="legend-swatch swatch-lime" /> Done
        </span>
        <span className="legend-item">
          <span className="legend-swatch swatch-white" /> Active / Neutral
        </span>
        <span className="legend-item">
          <span className="legend-swatch swatch-orange" /> High attention
        </span>
      </div>

      <div className="stacked-bar" role="img" aria-label={`Task completion stacked bar: ${doneCount} done, ${doingCount} doing, ${todoCount} todo`}>
        {doneCount > 0 && <span className="seg seg-lime" style={{ width: `${(doneCount / total) * 100}%` }} />}
        {doingCount > 0 && <span className="seg seg-white" style={{ width: `${(doingCount / total) * 100}%` }} />}
        {todoCount > 0 && <span className="seg seg-muted" style={{ width: `${(todoCount / total) * 100}%` }} />}
      </div>

      <div className="breakdown-grid">
        <div className="breakdown-col">
          <h4 className="breakdown-heading">By status</h4>
          {statusRows.map((row) => (
            <div className="metric-bar-row" key={row.label}>
              <div className="metric-bar-meta">
                <span>{row.label}</span>
                <span className="mono">
                  {row.count} ({row.pct}%)
                </span>
              </div>
              <div className="metric-bar-track" aria-hidden="true">
                <div className={`metric-bar-fill fill-${row.tone}`} style={{ width: `${row.pct}%` }} />
              </div>
            </div>
          ))}
        </div>

        <div className="breakdown-col">
          <h4 className="breakdown-heading">Open by priority</h4>
          {priorityRows.map((row) => (
            <div className="metric-bar-row" key={row.label}>
              <div className="metric-bar-meta">
                <span>{row.label}</span>
                <span className="mono">{row.count}</span>
              </div>
              <div className="metric-bar-track" aria-hidden="true">
                <div
                  className={`metric-bar-fill fill-${row.tone}`}
                  style={{ width: `${row.count === 0 ? 0 : row.pct}%` }}
                />
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
