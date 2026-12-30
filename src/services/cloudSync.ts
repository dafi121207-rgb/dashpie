import type { DeviceSession, SyncMutation } from '../domain/types';
import type { DashpieSession } from './supabaseAuth';
import { defaultDb, type DashpieDB } from '../repositories/db';
import { dashpieAuth } from './supabaseAuth';
import { SyncConflictRepository } from '../repositories/syncConflictRepository';

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL?.replace(/\/$/, '');
const SUPABASE_KEY = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;
const BATCH_SIZE = 50;

interface PushResult {
  clientMutationId: string;
  status: 'applied' | 'conflict' | 'error';
  serverRevision?: string;
  entityVersion?: number;
  errorCode?: string;
  serverRecord?: Record<string, unknown>;
  duplicate?: boolean;
}
interface PushResponse { results: PushResult[]; nextCursor: string | null }
interface PullEvent {
  revision: string;
  entityType: SyncMutation['entityType'];
  entityId: string;
  operation: string;
  entityVersion: number;
  payload: Record<string, unknown>;
  createdAt: string;
}
interface PullResponse { events: PullEvent[]; nextCursor: string }

function asIso(value: unknown, fallback: string): string {
  if (typeof value !== 'string' || !value) return fallback;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? fallback : date.toISOString();
}
function asMs(value: unknown, fallback: number): number {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string') {
    const parsed = Date.parse(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  return fallback;
}
export function mapServerRecord(type: PullEvent['entityType'], raw: Record<string, unknown>): Record<string, unknown> {
  const now = new Date().toISOString();
  const createdAt = asIso(raw.created_at ?? raw.createdAt, now);
  const updatedAtIso = asIso(raw.updated_at ?? raw.updatedAtIso, createdAt);
  const common = {
    id: String(raw.id ?? ''),
    version: Number(raw.version ?? 1),
    createdAt,
    updatedAt: asMs(raw.updated_at ?? raw.updatedAt, Date.parse(updatedAtIso)),
    updatedAtIso,
    deletedAt: raw.deleted_at == null ? null : asIso(raw.deleted_at, now),
  };
  switch (type) {
    case 'dashboard':
      return { ...common, name: String(raw.name ?? 'Overview'), isDefault: Boolean(raw.is_default ?? raw.isDefault) };
    case 'widget': {
      const layout = (raw.layout_json ?? {}) as Record<string, unknown>;
      return {
        ...common,
        dashboardId: String(raw.dashboard_id ?? raw.dashboardId ?? 'default-dashboard'),
        type: String(raw.widget_type ?? raw.type ?? 'quick-notes'),
        title: String(raw.title ?? 'Widget'),
        visible: Boolean(raw.is_visible ?? raw.visible ?? true),
        order: Number(raw.sort_order ?? raw.order ?? 0),
        colSpan: Number(layout.colSpan ?? raw.colSpan ?? 4),
        config: (raw.config_json ?? raw.config ?? {}) as Record<string, string | number | boolean>,
      };
    }
    case 'project':
      return {
        ...common, name: String(raw.name ?? ''), description: String(raw.description ?? ''),
        status: raw.status ?? 'Planning', priority: raw.priority ?? 'Medium',
        startDate: String(raw.start_date ?? raw.startDate ?? ''),
        dueDate: String(raw.due_date ?? raw.dueDate ?? ''), archived: Boolean(raw.archived),
      };
    case 'task':
      return {
        ...common, title: String(raw.title ?? ''), description: String(raw.description ?? ''),
        status: raw.status ?? 'Todo', priority: raw.priority ?? 'Medium',
        projectId: raw.project_id ?? raw.projectId ?? null, dueDate: String(raw.due_date ?? raw.dueDate ?? ''),
      };
    case 'note':
      return {
        ...common, title: String(raw.title ?? ''), body: String(raw.content_md ?? raw.body ?? ''),
        projectId: raw.project_id ?? raw.projectId ?? null,
      };
  }
}

export interface CloudSyncDependencies {
  isConfigured?: () => boolean;
  isOnline?: () => boolean;
  restoreSession?: () => Promise<DashpieSession | null>;
  fetcher?: typeof fetch;
  supabaseUrl?: string;
  publishableKey?: string;
}

export class CloudSyncAdapter {
  readonly kind = 'cloud' as const;
  private readonly conflicts: SyncConflictRepository;
  private readonly fetcher: typeof fetch;
  private readonly online: () => boolean;
  private readonly configured: () => boolean;
  private readonly restore: () => Promise<DashpieSession | null>;
  private readonly supabaseUrl: string | undefined;
  private readonly publishableKey: string | undefined;

  constructor(
    private readonly db: DashpieDB = defaultDb,
    dependencies: CloudSyncDependencies = {},
  ) {
    this.conflicts = new SyncConflictRepository(db);
    const fetchImplementation = dependencies.fetcher ?? globalThis.fetch;
    // Fetch is a Web IDL method and must execute with the Window/global receiver.
    // Calling a detached fetch through this.fetcher() otherwise throws
    // "Illegal invocation" in Chromium browsers (including Android Chrome).
    this.fetcher = (input, init) => fetchImplementation.call(globalThis, input, init);
    this.online = dependencies.isOnline ?? (() => navigator.onLine);
    this.configured = dependencies.isConfigured ?? (() => Boolean(SUPABASE_URL && SUPABASE_KEY && dashpieAuth.isConfigured()));
    this.restore = dependencies.restoreSession ?? (() => dashpieAuth.restoreSession());
    this.supabaseUrl = dependencies.supabaseUrl ?? SUPABASE_URL;
    this.publishableKey = dependencies.publishableKey ?? SUPABASE_KEY;
  }

  isConfigured(): boolean {
    return this.configured();
  }

  private async rpc<T>(name: string, args: Record<string, unknown>): Promise<T> {
    const restored = await this.restore();
    const session = restored ?? dashpieAuth.getStoredSession();
    if (!session?.access_token) throw new Error('Owner session is not available. Sign in to sync.');
    if (!this.isConfigured() || !this.supabaseUrl || !this.publishableKey) throw new Error('Supabase cloud sync is not configured.');
    const response = await this.fetcher(`${this.supabaseUrl}/rest/v1/rpc/${name}`, {
      method: 'POST',
      headers: {
        apikey: this.publishableKey,
        Authorization: `Bearer ${session.access_token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(args),
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) {
      const message = (payload as { message?: string; details?: string }).message;
      throw new Error(message ?? `Sync RPC ${name} failed (${response.status}).`);
    }
    return payload as T;
  }

  async recoverCurrentDevice(): Promise<string> {
    await this.db.open();
    const current = await this.db.syncState.get('default');
    if (!current) throw new Error('Local sync state is missing; device identity cannot be rotated safely.');
    const nextDeviceId = crypto.randomUUID();
    const existing = await this.db.deviceSessions.get(current.deviceId);
    const now = new Date().toISOString();
    await this.db.transaction('rw', [this.db.syncState, this.db.deviceSessions], async () => {
      await this.db.deviceSessions.delete(current.deviceId);
      await this.db.deviceSessions.put({
        id: nextDeviceId,
        label: existing?.label ?? 'This browser',
        platform: existing?.platform ?? 'web',
        appVersion: existing?.appVersion ?? '0.2.0',
        lastSeenAt: now,
        revokedAt: null,
      });
      await this.db.syncState.put({
        ...current,
        deviceId: nextDeviceId,
        cloudConfigured: true,
        lastError: null,
      });
    });
    return nextDeviceId;
  }

  async listDevices(): Promise<DeviceSession[]> {
    const rows = await this.rpc<Array<{
      deviceId: string; label: string; platform: DeviceSession['platform'];
      appVersion: string; lastSeenAt: string; revokedAt: string | null;
    }>>('dashpie_list_devices', {});
    return (rows ?? []).map((row) => ({
      id: row.deviceId,
      label: row.label,
      platform: row.platform,
      appVersion: row.appVersion,
      lastSeenAt: row.lastSeenAt,
      revokedAt: row.revokedAt,
    }));
  }

  async revokeDevice(deviceId: string): Promise<void> {
    const result = await this.rpc<{ success: boolean; errorCode?: string }>('dashpie_revoke_device', {
      p_device_id: deviceId,
    });
    if (!result.success) {
      throw new Error(result.errorCode === 'device_not_found'
        ? 'Device was not found. Refresh the list and try again.'
        : 'Device revocation was not completed.');
    }
  }

  /**
   * Repairs legacy outbox chains created before seeded dashboards/widgets were
   * cloud-aware. The latest local record is the source of truth for a missing
   * remote entity; old unsendable mutations are retained as superseded history.
   */
  private async recoverMissingDashboardAndWidgetSnapshots(): Promise<void> {
    const all = await this.db.syncMutations.toArray();
    const errors = all.filter((m) => m.status === 'error');
    const dashboardIds = new Set<string>();
    const widgetIds = new Set<string>();

    for (const mutation of errors) {
      if (mutation.errorMessage === 'entity_not_found' && mutation.entityType === 'dashboard') {
        dashboardIds.add(mutation.entityId);
      }
      if (
        (mutation.errorMessage === 'entity_not_found' || mutation.errorMessage === '23503') &&
        mutation.entityType === 'widget'
      ) {
        widgetIds.add(mutation.entityId);
        if (mutation.errorMessage === '23503') {
          const widget = await this.db.widgets.get(mutation.entityId);
          if (widget?.dashboardId) dashboardIds.add(widget.dashboardId);
        }
      }
    }

    const now = new Date().toISOString();
    const createMutation = (
      entityType: 'dashboard' | 'widget',
      entityId: string,
      payload: Record<string, unknown>,
    ): SyncMutation => ({
      id: crypto.randomUUID(),
      clientMutationId: crypto.randomUUID(),
      entityType,
      entityId,
      operation: 'create',
      baseVersion: 0,
      payloadJson: JSON.stringify(payload),
      status: 'pending',
      retryCount: 0,
      errorMessage: null,
      createdAt: now,
      appliedAt: null,
    });

    // Parent dashboards must be recreated before widgets that reference them.
    for (const dashboardId of dashboardIds) {
      await this.db.transaction('rw', [this.db.dashboards, this.db.syncMutations], async () => {
        const related = await this.db.syncMutations
          .where('entityId').equals(dashboardId)
          .filter((m) => m.entityType === 'dashboard')
          .toArray();
        if (related.some((m) => m.status === 'conflict')) return;

        const local = await this.db.dashboards.get(dashboardId);
        if (!local) return;
        if (related.some((m) => m.operation === 'create' && m.status === 'synced')) return;

        for (const mutation of related) {
          if (mutation.status !== 'synced' && mutation.status !== 'superseded') {
            await this.db.syncMutations.update(mutation.id, {
              status: 'superseded',
              errorMessage: 'Superseded by a full local dashboard snapshot after the server reported entity_not_found.',
              appliedAt: now,
            });
          }
        }

        // The cloud INSERT path starts new entities at server version 1.
        // Reset only the optimistic version metadata; keep all dashboard content.
        const snapshot = { ...local, version: 1 };
        await this.db.dashboards.put(snapshot);
        await this.db.syncMutations.add(createMutation('dashboard', dashboardId, snapshot as unknown as Record<string, unknown>));
      });
    }

    // Widgets with an orphaned create/update chain are compacted to their latest
    // local snapshot. Missing local rows have no remaining user data to upload.
    for (const widgetId of widgetIds) {
      await this.db.transaction('rw', [this.db.dashboards, this.db.widgets, this.db.syncMutations], async () => {
        const related = await this.db.syncMutations
          .where('entityId').equals(widgetId)
          .filter((m) => m.entityType === 'widget')
          .toArray();
        if (related.some((m) => m.status === 'conflict')) return;

        const local = await this.db.widgets.get(widgetId);
        if (!local) {
          for (const mutation of related) {
            if (mutation.status === 'error' || mutation.status === 'pending' || mutation.status === 'syncing') {
              await this.db.syncMutations.update(mutation.id, {
                status: 'superseded',
                errorMessage: 'Superseded because this widget no longer exists in the local workspace.',
                appliedAt: now,
              });
            }
          }
          return;
        }
        if (related.some((m) => m.operation === 'create' && m.status === 'synced')) return;
        const parent = await this.db.dashboards.get(local.dashboardId);
        if (!parent) return;

        for (const mutation of related) {
          if (mutation.status !== 'synced' && mutation.status !== 'superseded') {
            await this.db.syncMutations.update(mutation.id, {
              status: 'superseded',
              errorMessage: 'Superseded by a full local widget snapshot after the server reported a missing entity or dashboard reference.',
              appliedAt: now,
            });
          }
        }

        // The RPC INSERT starts the row at version 1. Rebase metadata to that
        // server version while preserving title, layout, visibility and config.
        const snapshot = { ...local, version: 1 };
        await this.db.widgets.put(snapshot);
        await this.db.syncMutations.add(createMutation('widget', widgetId, snapshot as unknown as Record<string, unknown>));
        if (snapshot.deletedAt) {
          await this.db.syncMutations.add({
            id: crypto.randomUUID(),
            clientMutationId: crypto.randomUUID(),
            entityType: 'widget',
            entityId: widgetId,
            operation: 'soft_delete',
            baseVersion: 1,
            payloadJson: JSON.stringify({ id: widgetId, deletedAt: snapshot.deletedAt }),
            status: 'pending',
            retryCount: 0,
            errorMessage: null,
            createdAt: now,
            appliedAt: null,
          });
        }
      });
    }
  }

  private async persistSyncError(message: string): Promise<void> {
    const current = await this.db.syncState.get('default');
    if (current) {
      await this.db.syncState.put({ ...current, lastError: message });
    }
  }

  async syncNow(): Promise<{ status: 'synced' | 'pending' | 'conflict' | 'error' | 'offline'; message: string }> {
    if (!this.online()) return { status: 'offline', message: 'Offline. Changes remain safely queued on this device.' };
    if (!this.isConfigured()) {
      const message = 'Supabase cloud sync is not configured.';
      await this.persistSyncError(message);
      return { status: 'error', message };
    }

    let session: DashpieSession | null;
    try {
      session = await this.restore();
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Owner session could not be restored.';
      await this.persistSyncError(message);
      return { status: 'error', message };
    }
    if (!session) {
      const message = 'Sign in before syncing this device.';
      await this.persistSyncError(message);
      return { status: 'error', message };
    }

    const state = await this.db.syncState.get('default');
    if (!state) return { status: 'error', message: 'Local sync state is missing.' };
    if (state.ownerId && state.ownerId !== session.user.id) {
      const message = 'This local workspace is linked to another owner. Refusing to mix accounts.';
      await this.persistSyncError(message);
      return { status: 'error', message };
    }

    await this.db.syncState.put({ ...state, ownerId: session.user.id, cloudConfigured: true, lastError: null });
    try {
      // Empty batches still register/touch this device. This also registers a
      // replacement identity after the owner explicitly recovers a revoked device.
      await this.rpc<PushResponse>('dashpie_push_mutations', {
        p_device_id: state.deviceId,
        p_mutations: [],
      });

      await this.recoverMissingDashboardAndWidgetSnapshots();

      const dependencyRank = (mutation: SyncMutation): number => {
        if (mutation.entityType === 'dashboard' && mutation.operation === 'create') return 0;
        if (mutation.entityType === 'project' && mutation.operation === 'create') return 1;
        if (mutation.operation === 'create') return 2;
        return 3;
      };
      const pending = (await this.db.syncMutations.toArray())
        // Error mutations are retryable after safe orphan-snapshot recovery.
        .filter((m) => m.status === 'pending' || m.status === 'syncing' || m.status === 'error')
        .sort((a, b) => {
          if (a.entityType === b.entityType && a.entityId === b.entityId) {
            if (a.operation === 'create' && b.operation !== 'create') return -1;
            if (b.operation === 'create' && a.operation !== 'create') return 1;
            if (a.baseVersion !== b.baseVersion) return a.baseVersion - b.baseVersion;
          }
          const rankDifference = dependencyRank(a) - dependencyRank(b);
          if (rankDifference !== 0) return rankDifference;
          const createdDifference = a.createdAt.localeCompare(b.createdAt);
          if (createdDifference !== 0) return createdDifference;
          const entityDifference = a.entityId.localeCompare(b.entityId);
          if (entityDifference !== 0) return entityDifference;
          return a.baseVersion - b.baseVersion;
        });
      for (let offset = 0; offset < pending.length; offset += BATCH_SIZE) {
        const batch = pending.slice(offset, offset + BATCH_SIZE);
        await this.db.transaction('rw', this.db.syncMutations, async () => {
          for (const mutation of batch) await this.db.syncMutations.update(mutation.id, { status: 'syncing', errorMessage: null });
        });
        let response: PushResponse;
        try {
          response = await this.rpc<PushResponse>('dashpie_push_mutations', {
            p_device_id: state.deviceId,
            p_mutations: batch.map((m) => ({
              clientMutationId: m.clientMutationId,
              entityType: m.entityType,
              entityId: m.entityId,
              operation: m.operation,
              baseVersion: m.baseVersion,
              payload: JSON.parse(m.payloadJson) as Record<string, unknown>,
            })),
          });
        } catch (error) {
          await this.db.transaction('rw', this.db.syncMutations, async () => {
            for (const mutation of batch) await this.db.syncMutations.update(mutation.id, {
              status: 'pending', retryCount: mutation.retryCount + 1,
              errorMessage: error instanceof Error ? error.message : 'Network request failed',
            });
          });
          throw error;
        }
        for (const result of response.results ?? []) {
          const mutation = batch.find((item) => item.clientMutationId === result.clientMutationId);
          if (!mutation) continue;
          if (result.status === 'conflict' && result.serverRecord) {
            const table = this.db.table(
              mutation.entityType === 'widget' ? 'widgets' :
              mutation.entityType === 'dashboard' ? 'dashboards' :
              mutation.entityType === 'project' ? 'projects' :
              mutation.entityType === 'task' ? 'tasks' : 'notes',
            );
            const localRecord = await table.get(mutation.entityId) as Record<string, unknown> | undefined;
            const serverRecord = mapServerRecord(mutation.entityType, result.serverRecord);
            await this.conflicts.record({
              entityType: mutation.entityType,
              entityId: mutation.entityId,
              mutationId: mutation.id,
              serverRevision: result.serverRevision ?? '0',
              baseVersion: mutation.baseVersion,
              localRecord: localRecord ?? JSON.parse(mutation.payloadJson) as Record<string, unknown>,
              serverRecord,
            });
          } else {
            await this.db.syncMutations.update(mutation.id, {
              status: result.status === 'applied' ? 'synced' : result.status,
              appliedAt: result.status === 'applied' ? new Date().toISOString() : null,
              errorMessage: result.status === 'applied' ? null : result.errorCode ?? result.status,
            });
          }
        }
        // Push acknowledgements do not advance the pull cursor: doing so could
        // skip remote events created on another device before this batch.
      }

      const current = await this.db.syncState.get('default');
      const pull = await this.rpc<PullResponse>('dashpie_pull_events', {
        p_after_revision: current?.lastCursor ?? '0',
        p_limit: 250,
      });
      let cursor = current?.lastCursor ?? '0';
      for (const event of pull.events ?? []) {
        const table = this.db.table(
          event.entityType === 'widget' ? 'widgets' :
          event.entityType === 'dashboard' ? 'dashboards' :
          event.entityType === 'project' ? 'projects' :
          event.entityType === 'task' ? 'tasks' : 'notes',
        );
        const mapped = mapServerRecord(event.entityType, event.payload);
        const dirty = await this.db.syncMutations
          .where('entityId').equals(event.entityId)
          .filter((m) => m.entityType === event.entityType &&
            (m.status === 'pending' || m.status === 'syncing' || m.status === 'conflict' || m.status === 'error'))
          .toArray();
        dirty.sort((a, b) => a.createdAt.localeCompare(b.createdAt));

        if (dirty.length > 0) {
          const localRecord = await table.get(event.entityId) as Record<string, unknown> | undefined;
          await this.conflicts.record({
            entityType: event.entityType,
            entityId: event.entityId,
            mutationId: dirty[0].id,
            serverRevision: event.revision,
            baseVersion: dirty[0].baseVersion,
            localRecord: localRecord ?? {},
            serverRecord: mapped,
          });
        } else {
          await this.db.transaction('rw', table, async () => {
            const existing = await table.get(event.entityId) as Record<string, unknown> | undefined;
            if (!existing || Number(existing.version ?? 0) < Number(mapped.version ?? event.entityVersion)) {
              await table.put({ ...mapped, id: event.entityId });
            }
          });
        }
        // A dirty entity now has a durable conflict snapshot, so its event can be
        // acknowledged without discarding either side. Resolution will enqueue a rebased mutation.
        cursor = event.revision;
      }
      const allPulled = (pull.events ?? []).length === 0 || cursor === pull.events[pull.events.length - 1]?.revision;
      const finalState = await this.db.syncState.get('default');
      const lastSyncAt = new Date().toISOString();
      if (finalState) await this.db.syncState.put({
        ...finalState,
        lastCursor: allPulled ? (pull.nextCursor ?? cursor) : cursor,
        lastSyncAt,
        lastError: null,
      });
      const remaining = await this.db.syncMutations.where('status').equals('pending').count()
        + await this.db.syncMutations.where('status').equals('syncing').count();
      const conflicts = await this.db.syncMutations.where('status').equals('conflict').count();
      if (conflicts > 0) return { status: 'conflict', message: `${conflicts} mutation(s) need conflict resolution; local data was preserved.` };
      const failed = await this.db.syncMutations.where('status').equals('error').count();
      if (failed > 0) {
        const message = `${failed} mutation(s) were rejected by the server and need attention.`;
        await this.persistSyncError(message);
        return { status: 'error', message };
      }
      if (remaining > 0 || !allPulled) return { status: 'pending', message: 'Some local or remote changes remain queued for the next safe sync pass.' };
      return { status: 'synced', message: 'Local changes were acknowledged and remote updates were applied.' };
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Cloud sync failed.';
      await this.persistSyncError(message);
      return { status: 'error', message };
    }
  }
}
