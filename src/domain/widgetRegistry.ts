import type { WidgetInstance, WidgetSpan, WidgetType } from './types';

export interface WidgetDefinition {
  type: WidgetType;
  title: string;
  description: string;
  category: 'metrics' | 'planning' | 'workspace';
  defaultSpan: WidgetSpan;
  allowedSpans: WidgetSpan[];
}

export const WIDGET_REGISTRY: Record<WidgetType, WidgetDefinition> = {
  'kpi-projects': {
    type: 'kpi-projects',
    title: 'Active Projects',
    description: 'Count of non-archived projects with status breakdown.',
    category: 'metrics',
    defaultSpan: 3,
    allowedSpans: [3, 4, 6],
  },
  'kpi-tasks': {
    type: 'kpi-tasks',
    title: 'Task Completion',
    description: 'Completed vs total active tasks with completion rate.',
    category: 'metrics',
    defaultSpan: 3,
    allowedSpans: [3, 4, 6],
  },
  'deadline-timeline': {
    type: 'deadline-timeline',
    title: 'Deadline Timeline',
    description: 'Horizontal timeline pills for upcoming project and task dates.',
    category: 'planning',
    defaultSpan: 6,
    allowedSpans: [6, 8, 12],
  },
  'task-progress': {
    type: 'task-progress',
    title: 'Task Focus Breakdown',
    description: 'Distribution of tasks by status and priority with textual summary.',
    category: 'metrics',
    defaultSpan: 7,
    allowedSpans: [6, 7, 8, 12],
  },
  'active-projects': {
    type: 'active-projects',
    title: 'Projects Overview',
    description: 'Compact list of current projects with linked task completion.',
    category: 'workspace',
    defaultSpan: 5,
    allowedSpans: [4, 5, 6, 12],
  },
  'quick-notes': {
    type: 'quick-notes',
    title: 'Quick Notes',
    description: 'Recent Markdown notes with fast inline capture.',
    category: 'workspace',
    defaultSpan: 6,
    allowedSpans: [4, 6, 8, 12],
  },
  'upcoming-tasks': {
    type: 'upcoming-tasks',
    title: 'Priority Tasks',
    description: 'Open tasks sorted by due date and priority with quick toggle.',
    category: 'planning',
    defaultSpan: 6,
    allowedSpans: [4, 6, 8, 12],
  },
};

export const WIDGET_LIST: WidgetDefinition[] = Object.values(WIDGET_REGISTRY);

export function isWidgetType(value: string): value is WidgetType {
  return value in WIDGET_REGISTRY;
}

export function createDefaultWidgets(dashboardId: string, nowIso: string, nowMs: number): WidgetInstance[] {
  const layout: Array<{ type: WidgetType; colSpan: WidgetSpan }> = [
    { type: 'kpi-projects', colSpan: 3 },
    { type: 'kpi-tasks', colSpan: 3 },
    { type: 'deadline-timeline', colSpan: 6 },
    { type: 'task-progress', colSpan: 7 },
    { type: 'active-projects', colSpan: 5 },
    { type: 'upcoming-tasks', colSpan: 6 },
    { type: 'quick-notes', colSpan: 6 },
  ];

  return layout.map((item, index) => {
    const def = WIDGET_REGISTRY[item.type];
    return {
      id: crypto.randomUUID(),
      dashboardId,
      type: item.type,
      title: def.title,
      visible: true,
      order: index,
      colSpan: item.colSpan,
      config: {},
      version: 1,
      createdAt: nowIso,
      updatedAt: nowMs,
      updatedAtIso: nowIso,
      deletedAt: null,
    };
  });
}
