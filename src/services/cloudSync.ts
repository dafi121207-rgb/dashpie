import type { SyncMutation, SyncStateRecord } from '../domain/types';
import { defaultDb, type DashpieDB } from '../repositories/db';
import { dashpieAuth } from './supabaseAuth';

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
function mapServerRecord(type: PullEvent['entityType'], raw: Record<string, unknown>): Record<string, unknown> {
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

export class CloudSyncAdapter {
  readonly kind = 'cloud' as const;
  constructor(private readonly db: DashpieDB = defaultDb) {}

  isConfigured(): boolean {
    return Boolean(SUPABASE_URL && SUPABASE_KEY && dashpieAuth.isConfigured());
  }

  private async rpc<T>(name: string, args: Record<string, unknown>): Promise<T> {
    const session = dashpieAuth.getStoredSession();
    if (!session?.access_token) throw new Error('Owner session is not available. Sign in to sync.');
    if (!this.isConfigured()) throw new Error('Supabase cloud sync is not configured.');
    const response = await fetch(`${SUPABASE_URL}/rest/v1/rpc/${name}`, {
      method: 'POST',
      headers: {
        apikey: SUPABASE_KEY!,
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

  async syncNow(): Promise<{ status: 'synced' | 'pending' | 'conflict' | 'error' | 'offline'; message: string }> {
    if (!navigator.onLine) return { status: 'offline', message: 'Offline. Changes remain safely queued on this device.' };
    if (!this.isConfigured()) return { status: 'error', message: 'Supabase cloud sync is not configured.' };
    const session = dashpieAuth.getStoredSession();
    if (!session) return { status: 'error', message: 'Sign in before syncing this device.' };

    const state = await this.db.syncState.get('default');
    if (!state) throw new Error('Local sync state is missing.');
    if (state.ownerId && state.ownerId !== session.user.id) {
      throw new Error('This local workspace is linked to another owner. Refusing to mix accounts.');
    }

    await this.db.syncState.put({ ...state, ownerId: session.user.id, cloudConfigured: true, lastError: null });
    try {
      const pending = (await this.db.syncMutations.toArray())
        .filter((m) => m.status === 'pending' || m.status === 'syncing')
        .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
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
        await this.db.transaction('rw', this.db.syncMutations, async () => {
          for (const result of response.results ?? []) {
            const mutation = batch.find((item) => item.clientMutationId === result.clientMutationId);
            if (!mutation) continue;
            await this.db.syncMutations.update(mutation.id, {
              status: result.status === 'applied' ? 'synced' : result.status,
              appliedAt: result.status === 'applied' ? new Date().toISOString() : null,
              errorMessage: result.status === 'applied' ? null : result.errorCode ?? result.status,
            });
          }
        });
        if (response.nextCursor) {
          const current = await this.db.syncState.get('default');
          if (current) await this.db.syncState.put({ ...current, lastCursor: response.nextCursor });
        }
      }

      const current = await this.db.syncState.get('default');
      const pull = await this.rpc<PullResponse>('dashpie_pull_events', {
        p_after_revision: current?.lastCursor ?? '0',
        p_limit: 250,
      });
      let cursor = current?.lastCursor ?? '0';
      for (const event of pull.events ?? []) {
        const localDirty = await this.db.syncMutations
          .where('entityId').equals(event.entityId)
          .filter((m) => m.status === 'pending' || m.status === 'syncing' || m.status === 'conflict')
          .count();
        if (localDirty > 0) break; // Do not advance past an event we cannot safely reconcile yet.
        const table = this.db.table(event.entityType === 'widget' ? 'widgets' : event.entityType === 'dashboard' ? 'dashboards' : event.entityType === 'project' ? 'projects' : event.entityType === 'task' ? 'tasks' : 'notes');
        const mapped = mapServerRecord(event.entityType, event.payload);
        await this.db.transaction('rw', table, async () => {
          const existing = await table.get(event.entityId) as Record<string, unknown> | undefined;
          if (!existing || Number(existing.version ?? 0) < Number(mapped.version ?? event.entityVersion)) {
            await table.put({ ...mapped, id: event.entityId });
          }
        });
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
      if (remaining > 0 || !allPulled) return { status: 'pending', message: 'Some local or remote changes remain queued for the next safe sync pass.' };
      return { status: 'synced', message: 'Local changes were acknowledged and remote updates were applied.' };
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Cloud sync failed.';
      const current = await this.db.syncState.get('default');
      if (current) await this.db.syncState.put({ ...current, lastError: message });
      return { status: 'error', message };
    }
  }
}
