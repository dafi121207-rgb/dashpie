import type {
  Dashboard,
  DashpieBackupV2,
  Note,
  Priority,
  Project,
  ProjectStatus,
  Task,
  TaskStatus,
  WidgetInstance,
  WidgetSpan,
} from './types';
import { PRIORITIES, PROJECT_STATUSES, TASK_STATUSES } from './types';
import { createDefaultWidgets, isWidgetType, WIDGET_REGISTRY } from './widgetRegistry';

export interface ParsedBackupResult {
  sourceVersion: 1 | 2;
  exportedAt: string | null;
  backup: DashpieBackupV2;
  summary: {
    dashboards: number;
    widgets: number;
    projects: number;
    tasks: number;
    notes: number;
  };
  warnings: string[];
}

function asProjectStatus(value: unknown): ProjectStatus {
  if (typeof value === 'string' && (PROJECT_STATUSES as string[]).includes(value)) {
    return value as ProjectStatus;
  }
  return 'Planning';
}

function asTaskStatus(value: unknown): TaskStatus {
  if (typeof value === 'string' && (TASK_STATUSES as string[]).includes(value)) {
    return value as TaskStatus;
  }
  return 'Todo';
}

function asPriority(value: unknown): Priority {
  if (typeof value === 'string' && (PRIORITIES as string[]).includes(value)) {
    return value as Priority;
  }
  return 'Medium';
}

function asSpan(value: unknown, fallback: WidgetSpan): WidgetSpan {
  const valid: WidgetSpan[] = [3, 4, 5, 6, 7, 8, 12];
  if (typeof value === 'number' && (valid as number[]).includes(value)) {
    return value as WidgetSpan;
  }
  return fallback;
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function toMeta(raw: Record<string, unknown>, nowMs: number, nowIso: string) {
  const updatedAt = typeof raw.updatedAt === 'number' && Number.isFinite(raw.updatedAt) ? raw.updatedAt : nowMs;
  const updatedAtIso =
    typeof raw.updatedAtIso === 'string' ? raw.updatedAtIso : new Date(updatedAt).toISOString();
  const createdAt = typeof raw.createdAt === 'string' ? raw.createdAt : updatedAtIso;
  const version = typeof raw.version === 'number' && raw.version >= 1 ? Math.floor(raw.version) : 1;
  const deletedAt = typeof raw.deletedAt === 'string' ? raw.deletedAt : null;
  return { version, createdAt, updatedAt, updatedAtIso: updatedAtIso || nowIso, deletedAt };
}

export function buildBackupV2(data: {
  dashboards: Dashboard[];
  widgets: WidgetInstance[];
  projects: Project[];
  tasks: Task[];
  notes: Note[];
}): DashpieBackupV2 {
  return {
    app: 'Dashpie',
    version: 2,
    exportedAt: new Date().toISOString(),
    dashboards: data.dashboards,
    widgets: data.widgets,
    projects: data.projects,
    tasks: data.tasks,
    notes: data.notes,
  };
}

export function parseAndValidateBackup(rawJson: string): ParsedBackupResult {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    throw new Error('File is not valid JSON.');
  }

  if (!isObject(parsed)) {
    throw new Error('Backup root must be a JSON object.');
  }

  if (parsed.app !== 'Dashpie') {
    throw new Error('Unsupported backup format: expected "app": "Dashpie".');
  }

  if (parsed.version !== 1 && parsed.version !== 2) {
    throw new Error(`Unsupported backup version: ${String(parsed.version)}. Expected 1 or 2.`);
  }

  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();
  const warnings: string[] = [];

  const rawProjects = Array.isArray(parsed.projects) ? parsed.projects : [];
  const rawTasks = Array.isArray(parsed.tasks) ? parsed.tasks : [];
  const rawNotes = Array.isArray(parsed.notes) ? parsed.notes : [];

  const projects: Project[] = [];
  for (const item of rawProjects) {
    if (!isObject(item) || typeof item.id !== 'string' || typeof item.name !== 'string') {
      warnings.push('Skipped an invalid project record missing id or name.');
      continue;
    }
    const meta = toMeta(item, nowMs, nowIso);
    projects.push({
      id: item.id,
      name: item.name.trim() || 'Untitled Project',
      description: typeof item.description === 'string' ? item.description : '',
      status: asProjectStatus(item.status),
      priority: asPriority(item.priority),
      startDate: typeof item.startDate === 'string' ? item.startDate : '',
      dueDate: typeof item.dueDate === 'string' ? item.dueDate : '',
      archived: Boolean(item.archived),
      ...meta,
    });
  }

  const tasks: Task[] = [];
  for (const item of rawTasks) {
    if (!isObject(item) || typeof item.id !== 'string' || typeof item.title !== 'string') {
      warnings.push('Skipped an invalid task record missing id or title.');
      continue;
    }
    const meta = toMeta(item, nowMs, nowIso);
    tasks.push({
      id: item.id,
      title: item.title.trim() || 'Untitled Task',
      description: typeof item.description === 'string' ? item.description : '',
      status: asTaskStatus(item.status),
      priority: asPriority(item.priority),
      projectId: typeof item.projectId === 'string' && item.projectId ? item.projectId : null,
      dueDate: typeof item.dueDate === 'string' ? item.dueDate : '',
      ...meta,
    });
  }

  const notes: Note[] = [];
  for (const item of rawNotes) {
    if (!isObject(item) || typeof item.id !== 'string' || typeof item.title !== 'string') {
      warnings.push('Skipped an invalid note record missing id or title.');
      continue;
    }
    const meta = toMeta(item, nowMs, nowIso);
    notes.push({
      id: item.id,
      title: item.title.trim() || 'Untitled Note',
      body: typeof item.body === 'string' ? item.body : '',
      projectId: typeof item.projectId === 'string' && item.projectId ? item.projectId : null,
      ...meta,
    });
  }

  let dashboards: Dashboard[] = [];
  let widgets: WidgetInstance[] = [];

  if (parsed.version === 2) {
    const rawDashboards = Array.isArray(parsed.dashboards) ? parsed.dashboards : [];
    for (const item of rawDashboards) {
      if (!isObject(item) || typeof item.id !== 'string' || typeof item.name !== 'string') {
        warnings.push('Skipped an invalid dashboard record.');
        continue;
      }
      const meta = toMeta(item, nowMs, nowIso);
      dashboards.push({
        id: item.id,
        name: item.name.trim() || 'Overview',
        isDefault: Boolean(item.isDefault),
        ...meta,
      });
    }

    if (dashboards.length === 0) {
      dashboards = [
        {
          id: 'default-dashboard',
          name: 'Overview',
          isDefault: true,
          version: 1,
          createdAt: nowIso,
          updatedAt: nowMs,
          updatedAtIso: nowIso,
          deletedAt: null,
        },
      ];
    }

    const defaultDashId = dashboards.find((d) => d.isDefault)?.id ?? dashboards[0].id;
    const rawWidgets = Array.isArray(parsed.widgets) ? parsed.widgets : [];
    for (let idx = 0; idx < rawWidgets.length; idx += 1) {
      const item = rawWidgets[idx];
      if (!isObject(item) || typeof item.id !== 'string' || typeof item.type !== 'string') {
        warnings.push('Skipped an invalid widget record.');
        continue;
      }
      if (!isWidgetType(item.type)) {
        warnings.push(`Skipped unknown widget type "${item.type}".`);
        continue;
      }
      const def = WIDGET_REGISTRY[item.type];
      const meta = toMeta(item, nowMs, nowIso);
      widgets.push({
        id: item.id,
        dashboardId: typeof item.dashboardId === 'string' && item.dashboardId ? item.dashboardId : defaultDashId,
        type: item.type,
        title: typeof item.title === 'string' && item.title.trim() ? item.title.trim() : def.title,
        visible: item.visible !== false,
        order: typeof item.order === 'number' && Number.isFinite(item.order) ? item.order : idx,
        colSpan: asSpan(item.colSpan, def.defaultSpan),
        config: isObject(item.config) ? (item.config as Record<string, string | number | boolean>) : {},
        ...meta,
      });
    }
  } else {
    // v1 migration
    const defaultDashId = 'default-dashboard';
    dashboards = [
      {
        id: defaultDashId,
        name: 'Overview',
        isDefault: true,
        version: 1,
        createdAt: nowIso,
        updatedAt: nowMs,
        updatedAtIso: nowIso,
        deletedAt: null,
      },
    ];
    widgets = createDefaultWidgets(defaultDashId, nowIso, nowMs);
    if (Array.isArray(parsed.widgets) && parsed.widgets.length > 0) {
      warnings.push('Upgraded v1 backup to v2 format with the modular default dashboard layout.');
    }
  }

  if (widgets.length === 0) {
    widgets = createDefaultWidgets(dashboards[0].id, nowIso, nowMs);
  }

  const backup: DashpieBackupV2 = {
    app: 'Dashpie',
    version: 2,
    exportedAt: typeof parsed.exportedAt === 'string' ? parsed.exportedAt : nowIso,
    dashboards,
    widgets,
    projects,
    tasks,
    notes,
  };

  return {
    sourceVersion: parsed.version,
    exportedAt: typeof parsed.exportedAt === 'string' ? parsed.exportedAt : null,
    backup,
    summary: {
      dashboards: dashboards.filter((d) => !d.deletedAt).length,
      widgets: widgets.filter((w) => !w.deletedAt).length,
      projects: projects.filter((p) => !p.deletedAt).length,
      tasks: tasks.filter((t) => !t.deletedAt).length,
      notes: notes.filter((n) => !n.deletedAt).length,
    },
    warnings,
  };
}
