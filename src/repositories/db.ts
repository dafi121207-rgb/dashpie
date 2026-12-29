import Dexie, { type Table } from 'dexie';
import type {
  AuditEvent,
  Dashboard,
  DeviceSession,
  Note,
  Project,
  SyncMutation,
  SyncStateRecord,
  SyncConflict,
  Task,
  WidgetInstance,
  WidgetSpan,
} from '../domain/types';
import { createDefaultWidgets, isWidgetType, WIDGET_REGISTRY } from '../domain/widgetRegistry';

export const DEFAULT_DB_NAME = 'dashpie-local';
export const DEFAULT_DASHBOARD_ID = 'default-dashboard';

export class DashpieDB extends Dexie {
  dashboards!: Table<Dashboard, string>;
  widgets!: Table<WidgetInstance, string>;
  projects!: Table<Project, string>;
  tasks!: Table<Task, string>;
  notes!: Table<Note, string>;
  syncMutations!: Table<SyncMutation, string>;
  syncState!: Table<SyncStateRecord, string>;
  deviceSessions!: Table<DeviceSession, string>;
  auditEvents!: Table<AuditEvent, string>;
  syncConflicts!: Table<SyncConflict, string>;

  constructor(name = DEFAULT_DB_NAME) {
    super(name);

    // v1 schema preserved verbatim so existing v0.1.0 browser profiles upgrade cleanly.
    this.version(1).stores({
      projects: 'id, status, priority, updatedAt',
      tasks: 'id, status, projectId, dueDate, updatedAt',
      notes: 'id, updatedAt',
      widgets: 'id, order',
    });

    // v2 schema adds modular dashboards, sync outbox, tombstones, optimistic versions,
    // device sessions, and audit events while preserving all v1 user rows.
    this.version(2)
      .stores({
        dashboards: 'id, isDefault, updatedAt, deletedAt',
        widgets: 'id, dashboardId, type, order, updatedAt, deletedAt',
        projects: 'id, status, priority, dueDate, archived, updatedAt, deletedAt',
        tasks: 'id, status, priority, projectId, dueDate, updatedAt, deletedAt',
        notes: 'id, projectId, updatedAt, deletedAt',
        syncMutations: 'id, &clientMutationId, entityType, entityId, status, createdAt',
        syncState: 'id',
        deviceSessions: 'id, platform, lastSeenAt, revokedAt',
        auditEvents: 'id, actor, entityType, entityId, createdAt',
      })
      .upgrade(async (tx) => {
        const nowMs = Date.now();
        const nowIso = new Date(nowMs).toISOString();

        const ensureMeta = (rec: Record<string, unknown>) => {
          const updatedAt = typeof rec.updatedAt === 'number' ? rec.updatedAt : nowMs;
          const updatedAtIso =
            typeof rec.updatedAtIso === 'string'
              ? rec.updatedAtIso
              : new Date(updatedAt).toISOString();
          rec.version = typeof rec.version === 'number' ? rec.version : 1;
          rec.createdAt = typeof rec.createdAt === 'string' ? rec.createdAt : updatedAtIso;
          rec.updatedAt = updatedAt;
          rec.updatedAtIso = updatedAtIso;
          rec.deletedAt = typeof rec.deletedAt === 'string' ? rec.deletedAt : null;
        };

        await tx
          .table('projects')
          .toCollection()
          .modify((p: Record<string, unknown>) => {
            p.description = typeof p.description === 'string' ? p.description : '';
            p.status = typeof p.status === 'string' ? p.status : 'Planning';
            p.priority = typeof p.priority === 'string' ? p.priority : 'Medium';
            p.startDate = typeof p.startDate === 'string' ? p.startDate : '';
            p.dueDate = typeof p.dueDate === 'string' ? p.dueDate : '';
            p.archived = Boolean(p.archived);
            ensureMeta(p);
          });

        await tx
          .table('tasks')
          .toCollection()
          .modify((t: Record<string, unknown>) => {
            t.description = typeof t.description === 'string' ? t.description : '';
            t.status = typeof t.status === 'string' ? t.status : 'Todo';
            t.priority = typeof t.priority === 'string' ? t.priority : 'Medium';
            t.projectId = typeof t.projectId === 'string' && t.projectId ? t.projectId : null;
            t.dueDate = typeof t.dueDate === 'string' ? t.dueDate : '';
            ensureMeta(t);
          });

        await tx
          .table('notes')
          .toCollection()
          .modify((n: Record<string, unknown>) => {
            n.body = typeof n.body === 'string' ? n.body : '';
            n.projectId = typeof n.projectId === 'string' && n.projectId ? n.projectId : null;
            ensureMeta(n);
          });

        const dashboardsTable = tx.table<Dashboard, string>('dashboards');
        const existingDashCount = await dashboardsTable.count();
        if (existingDashCount === 0) {
          await dashboardsTable.add({
            id: DEFAULT_DASHBOARD_ID,
            name: 'Overview',
            isDefault: true,
            version: 1,
            createdAt: nowIso,
            updatedAt: nowMs,
            updatedAtIso: nowIso,
            deletedAt: null,
          });
        }

        const widgetsTable = tx.table<Record<string, unknown>, string>('widgets');
        await widgetsTable.toCollection().modify((w) => {
          const rawType = typeof w.type === 'string' ? w.type : '';
          w.dashboardId = typeof w.dashboardId === 'string' ? w.dashboardId : DEFAULT_DASHBOARD_ID;
          w.visible = w.visible !== false;
          w.order = typeof w.order === 'number' ? w.order : 0;
          const legacySpan: WidgetSpan = w.size === 'wide' ? 6 : 4;
          if (typeof w.colSpan !== 'number') {
            w.colSpan = isWidgetType(rawType) ? WIDGET_REGISTRY[rawType].defaultSpan : legacySpan;
          }
          w.config = typeof w.config === 'object' && w.config !== null ? w.config : {};
          if (!isWidgetType(rawType)) {
            w.deletedAt = nowIso;
          }
          ensureMeta(w);
        });

        const syncStateTable = tx.table<SyncStateRecord, string>('syncState');
        const existingState = await syncStateTable.get('default');
        if (!existingState) {
          await syncStateTable.add({
            id: 'default',
            deviceId: crypto.randomUUID(),
            ownerId: null,
            cloudConfigured: false,
            lastCursor: null,
            lastSyncAt: null,
            lastError: null,
          });
        }
      });

    // v3 adds durable conflict snapshots. Existing local outbox and entity rows are untouched.
    this.version(3).stores({
      dashboards: 'id, isDefault, updatedAt, deletedAt',
      widgets: 'id, dashboardId, type, order, updatedAt, deletedAt',
      projects: 'id, status, priority, dueDate, archived, updatedAt, deletedAt',
      tasks: 'id, status, priority, projectId, dueDate, updatedAt, deletedAt',
      notes: 'id, projectId, updatedAt, deletedAt',
      syncMutations: 'id, &clientMutationId, entityType, entityId, status, createdAt',
      syncState: 'id',
      deviceSessions: 'id, platform, lastSeenAt, revokedAt',
      auditEvents: 'id, actor, entityType, entityId, createdAt',
      syncConflicts: 'id, entityType, entityId, mutationId, status, createdAt',
    });
  }
}

export async function ensureWorkspaceSeeded(db: DashpieDB): Promise<void> {
  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();

  await db.transaction(
    'rw',
    [db.dashboards, db.widgets, db.syncState, db.deviceSessions],
    async () => {
      const existingDashboards = await db.dashboards.toArray();
      let defaultDash = existingDashboards.find((d) => !d.deletedAt && d.isDefault);
      if (!defaultDash) {
        defaultDash = existingDashboards.find((d) => !d.deletedAt);
      }
      if (!defaultDash) {
        defaultDash = {
          id: DEFAULT_DASHBOARD_ID,
          name: 'Overview',
          isDefault: true,
          version: 1,
          createdAt: nowIso,
          updatedAt: nowMs,
          updatedAtIso: nowIso,
          deletedAt: null,
        };
        await db.dashboards.put(defaultDash);
      }

      const activeWidgets = (await db.widgets.where('dashboardId').equals(defaultDash.id).toArray()).filter(
        (w) => !w.deletedAt,
      );
      if (activeWidgets.length === 0) {
        const defaults = createDefaultWidgets(defaultDash.id, nowIso, nowMs);
        await db.widgets.bulkPut(defaults);
      }

      let syncState = await db.syncState.get('default');
      if (!syncState) {
        syncState = {
          id: 'default',
          deviceId: crypto.randomUUID(),
          ownerId: null,
          cloudConfigured: false,
          lastCursor: null,
          lastSyncAt: null,
          lastError: null,
        };
        await db.syncState.put(syncState);
      }

      const existingSession = await db.deviceSessions.get(syncState.deviceId);
      if (!existingSession) {
        await db.deviceSessions.put({
          id: syncState.deviceId,
          label: 'This browser',
          platform: 'web',
          appVersion: '0.2.0',
          lastSeenAt: nowIso,
          revokedAt: null,
        });
      }
    },
  );
}

export const defaultDb = new DashpieDB();
