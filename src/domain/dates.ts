export type DeadlineUrgency = 'overdue' | 'due-soon' | 'upcoming' | 'done' | 'none';

const MS_PER_DAY = 86_400_000;

export function todayIsoDate(now = new Date()): string {
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function parseLocalDate(isoDate: string): Date | null {
  if (!isoDate || !/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) return null;
  const [y, m, d] = isoDate.split('-').map(Number);
  const date = new Date(y, m - 1, d);
  if (date.getFullYear() !== y || date.getMonth() !== m - 1 || date.getDate() !== d) {
    return null;
  }
  return date;
}

export function daysUntilDate(isoDate: string, now = new Date()): number | null {
  const target = parseLocalDate(isoDate);
  if (!target) return null;
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.round((target.getTime() - today.getTime()) / MS_PER_DAY);
}

export function classifyDeadline(isoDate: string, completed = false, now = new Date()): DeadlineUrgency {
  if (completed) return 'done';
  const diff = daysUntilDate(isoDate, now);
  if (diff === null) return 'none';
  if (diff < 0) return 'overdue';
  if (diff <= 3) return 'due-soon';
  return 'upcoming';
}

export function formatShortDate(isoDate: string): string {
  const date = parseLocalDate(isoDate);
  if (!date) return 'No date';
  return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

export function formatRelativeDeadline(isoDate: string, now = new Date()): string {
  const diff = daysUntilDate(isoDate, now);
  if (diff === null) return 'No due date';
  if (diff < -1) return `${Math.abs(diff)}d overdue`;
  if (diff === -1) return 'Yesterday';
  if (diff === 0) return 'Today';
  if (diff === 1) return 'Tomorrow';
  if (diff <= 14) return `In ${diff}d`;
  return formatShortDate(isoDate);
}

export function formatTimestamp(ms: number): string {
  return new Date(ms).toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}
