import type { ReactNode } from 'react';
import { AlertCircle, CheckCircle2, Clock, RefreshCw, Circle, AlertTriangle } from 'lucide-react';
import type { Priority, ProjectStatus, TaskStatus } from '../domain/types';

export function EmptyState({
  title,
  description,
  action,
  icon,
}: {
  title: string;
  description: string;
  action?: ReactNode;
  icon?: ReactNode;
}) {
  return (
    <div className="empty-state" role="status">
      {icon && <div className="empty-state-icon">{icon}</div>}
      <p className="empty-state-title">{title}</p>
      <p className="empty-state-desc">{description}</p>
      {action && <div className="empty-state-action">{action}</div>}
    </div>
  );
}

export function ErrorBanner({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div className="error-banner" role="alert">
      <AlertCircle size={18} aria-hidden="true" />
      <span>{message}</span>
      {onRetry && (
        <button type="button" className="btn btn-secondary btn-sm" onClick={onRetry}>
          <RefreshCw size={14} aria-hidden="true" />
          Retry
        </button>
      )}
    </div>
  );
}

export function LoadingSkeleton() {
  return (
    <div className="dashboard-grid" aria-busy="true" aria-label="Loading workspace">
      <div className="skeleton-card span-3" style={{ height: 152 }} />
      <div className="skeleton-card span-3" style={{ height: 152 }} />
      <div className="skeleton-card span-6" style={{ height: 152 }} />
      <div className="skeleton-card span-7" style={{ height: 248 }} />
      <div className="skeleton-card span-5" style={{ height: 248 }} />
      <div className="skeleton-card span-6" style={{ height: 220 }} />
      <div className="skeleton-card span-6" style={{ height: 220 }} />
    </div>
  );
}

export function StatusPill({ status }: { status: ProjectStatus | TaskStatus }) {
  const isDone = status === 'Completed' || status === 'Done';
  const isActive = status === 'Active' || status === 'Doing';
  const isHold = status === 'On Hold';

  let tone = 'neutral';
  let Icon = Circle;
  if (isDone || isActive) {
    tone = 'lime';
    Icon = isDone ? CheckCircle2 : Clock;
  } else if (isHold) {
    tone = 'orange';
    Icon = AlertTriangle;
  }

  return (
    <span className={`pill-badge tone-${tone}`}>
      <Icon size={12} aria-hidden="true" />
      {status}
    </span>
  );
}

export function PriorityPill({ priority }: { priority: Priority }) {
  const tone = priority === 'High' ? 'orange' : priority === 'Medium' ? 'neutral' : 'muted';
  return (
    <span className={`pill-badge tone-${tone}`}>
      <span className="pill-dot" aria-hidden="true" />
      {priority}
    </span>
  );
}
