export type Priority = 'Low' | 'Medium' | 'High';
export type ProjectStatus = 'Planning' | 'Active' | 'On Hold' | 'Completed';
export type TaskStatus = 'Todo' | 'Doing' | 'Done';

export type WidgetType =
  | 'kpi-projects'
  | 'kpi-tasks'
  | 'deadline-timeline'
  | 'task-progress'
  | 'active-projects'
  | 'quick-notes'
  | 'upcoming-tasks';

export type WidgetSpan = 3 | 4 | 5 | 6 | 7 | 8 | 12;

export type ViewRoute = 'dashboard' | 'projects' | 'tasks' | 'notes' | 'deadlines';

export type SyncStatus =
  | 'local-only'
  | 'offline'
  | 'pending'
  | 'syncing'
  | 'synced'
  | 'conflict'
  | 'error';

export type SyncEntityType = 'dashboard' | 'widget' | 'project' | 'task' | 'note';
export type SyncOperation = 'create' | 'update' | 'soft_delete' | 'restore';

export interface SyncMeta {
  version: number;
  createdAt: string;
  updatedAt: number;
  updatedAtIso: string;
  deletedAt: string | null;
}

export interface Dashboard extends SyncMeta {
  id: string;
  name: string;
  isDefault: boolean;
}

export interface WidgetInstance extends SyncMeta {
  id: string;
  dashboardId: string;
  type: WidgetType;
  title: string;
  visible: boolean;
  order: number;
  colSpan: WidgetSpan;
  config: Record<string, string | number | boolean>;
  // Legacy v1 compatibility field retained during migration
  size?: 'small' | 'wide';
}

export interface Project extends SyncMeta {
  id: string;
  name: string;
  description: string;
  status: ProjectStatus;
  priority: Priority;
  startDate: string;
  dueDate: string;
  archived: boolean;
}

export interface Task extends SyncMeta {
  id: string;
  title: string;
  description: string;
  status: TaskStatus;
  priority: Priority;
  projectId: string | null;
  dueDate: string;
}

export interface Note extends SyncMeta {
  id: string;
  title: string;
  body: string;
  projectId: string | null;
}

export interface SyncMutation {
  id: string;
  clientMutationId: string;
  entityType: SyncEntityType;
  entityId: string;
  operation: SyncOperation;
  baseVersion: number;
  payloadJson: string;
  status: 'pending' | 'syncing' | 'synced' | 'conflict' | 'error' | 'superseded';
  retryCount: number;
  errorMessage: string | null;
  createdAt: string;
  appliedAt: string | null;
}

export type SyncConflictStatus = 'unresolved' | 'resolved';
export type SyncConflictResolution = 'keep-local' | 'keep-server' | 'merged';

export interface SyncConflict {
  id: string;
  entityType: SyncEntityType;
  entityId: string;
  mutationId: string | null;
  serverRevision: string;
  baseVersion: number;
  localVersion: number;
  serverVersion: number;
  localRecordJson: string;
  serverRecordJson: string;
  status: SyncConflictStatus;
  resolution: SyncConflictResolution | null;
  createdAt: string;
  resolvedAt: string | null;
}

export interface SyncStateRecord {
  id: string; // singleton 'default'
  deviceId: string;
  ownerId: string | null;
  cloudConfigured: boolean;
  lastCursor: string | null;
  lastSyncAt: string | null;
  lastError: string | null;
}

export interface DeviceSession {
  id: string;
  label: string;
  platform: 'web' | 'windows' | 'android';
  appVersion: string;
  lastSeenAt: string;
  revokedAt: string | null;
}

export interface AuditEvent {
  id: string;
  actor: 'owner' | 'local-app' | 'mcp';
  action: string;
  entityType: SyncEntityType | 'backup' | 'sync';
  entityId: string;
  metadataJson: string;
  createdAt: string;
}

export interface LegacyProjectV1 {
  id: string;
  name: string;
  description?: string;
  status?: string;
  priority?: string;
  dueDate?: string;
  updatedAt?: number;
  archived?: boolean;
}

export interface LegacyTaskV1 {
  id: string;
  title: string;
  status?: string;
  priority?: string;
  projectId?: string;
  dueDate?: string;
  updatedAt?: number;
}

export interface LegacyNoteV1 {
  id: string;
  title: string;
  body?: string;
  updatedAt?: number;
}

export interface LegacyWidgetV1 {
  id: string;
  type: string;
  title: string;
  visible?: boolean;
  order?: number;
  size?: 'small' | 'wide';
}

export interface DashpieBackupV1 {
  app: 'Dashpie';
  version: 1;
  exportedAt?: string;
  projects: LegacyProjectV1[];
  tasks: LegacyTaskV1[];
  notes: LegacyNoteV1[];
  widgets?: LegacyWidgetV1[];
}

export interface DashpieBackupV2 {
  app: 'Dashpie';
  version: 2;
  exportedAt: string;
  dashboards: Dashboard[];
  widgets: WidgetInstance[];
  projects: Project[];
  tasks: Task[];
  notes: Note[];
}

export interface WorkspaceSnapshot {
  dashboards: Dashboard[];
  widgets: WidgetInstance[];
  projects: Project[];
  tasks: Task[];
  notes: Note[];
  trashedProjects: Project[];
  trashedTasks: Task[];
  trashedNotes: Note[];
  pendingMutationsCount: number;
  conflictMutationsCount: number;
  errorMutationsCount: number;
  syncState: SyncStateRecord;
}

export interface ProjectInput {
  name: string;
  description?: string;
  status?: ProjectStatus;
  priority?: Priority;
  startDate?: string;
  dueDate?: string;
  archived?: boolean;
}

export interface TaskInput {
  title: string;
  description?: string;
  status?: TaskStatus;
  priority?: Priority;
  projectId?: string | null;
  dueDate?: string;
}

export interface NoteInput {
  title: string;
  body?: string;
  projectId?: string | null;
}

export const PROJECT_STATUSES: ProjectStatus[] = ['Planning', 'Active', 'On Hold', 'Completed'];
export const TASK_STATUSES: TaskStatus[] = ['Todo', 'Doing', 'Done'];
export const PRIORITIES: Priority[] = ['Low', 'Medium', 'High'];
