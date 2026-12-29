import { FolderKanban, CheckCircle2, ArrowUpRight } from 'lucide-react';
import type { Project, Task, ViewRoute } from '../../domain/types';

export function ProjectsKpiWidget({
  projects,
  onNavigate,
}: {
  projects: Project[];
  onNavigate: (r: ViewRoute) => void;
}) {
  const active = projects.filter((p) => !p.archived);
  const inProgress = active.filter((p) => p.status === 'Active').length;
  const completed = active.filter((p) => p.status === 'Completed').length;

  return (
    <div className="kpi-body">
      <div className="kpi-value-row">
        <span className="kpi-value mono">{active.length}</span>
        <FolderKanban size={20} className="kpi-icon" aria-hidden="true" />
      </div>
      <p className="kpi-label">Active projects</p>
      <div className="kpi-foot">
        {active.length === 0 ? (
          <span className="muted-text">No projects yet</span>
        ) : (
          <span className="kpi-detail">
            <span className="dot-lime" aria-hidden="true" /> {inProgress} running · {completed} done
          </span>
        )}
        <button
          type="button"
          className="text-link"
          onClick={() => onNavigate('projects')}
          aria-label="Open projects"
        >
          View <ArrowUpRight size={14} aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}

export function TasksKpiWidget({
  tasks,
  onNavigate,
}: {
  tasks: Task[];
  onNavigate: (r: ViewRoute) => void;
}) {
  const total = tasks.length;
  const done = tasks.filter((t) => t.status === 'Done').length;
  const doing = tasks.filter((t) => t.status === 'Doing').length;
  const rate = total === 0 ? 0 : Math.round((done / total) * 100);

  return (
    <div className="kpi-body">
      <div className="kpi-value-row">
        <span className="kpi-value mono">{total === 0 ? '0' : `${rate}%`}</span>
        <CheckCircle2 size={20} className="kpi-icon lime-text" aria-hidden="true" />
      </div>
      <p className="kpi-label">Task completion</p>
      <div className="kpi-foot">
        {total === 0 ? (
          <span className="muted-text">No tasks yet</span>
        ) : (
          <span className="kpi-detail">
            <span className="dot-lime" aria-hidden="true" /> {done}/{total} done · {doing} doing
          </span>
        )}
        <button
          type="button"
          className="text-link"
          onClick={() => onNavigate('tasks')}
          aria-label="Open tasks"
        >
          View <ArrowUpRight size={14} aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
