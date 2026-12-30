import 'fake-indexeddb/auto';
import { describe, expect, it, vi } from 'vitest';
import { DashpieDB, ensureWorkspaceSeeded } from '../repositories/db';
import type { SyncMutation } from '../domain/types';
import type { DashpieSession } from '../services/supabaseAuth';
import { CloudSyncAdapter } from '../services/cloudSync';

function makeName() {
  return `dashpie-orphan-recovery-${crypto.randomUUID()}`;
}

function failedMutation(
  entityType: 'dashboard' | 'widget',
  entityId: string,
  operation: SyncMutation['operation'],
  baseVersion: number,
  errorMessage: string,
): SyncMutation {
  const now = new Date().toISOString();
  return {
    id: crypto.randomUUID(),
    clientMutationId: crypto.randomUUID(),
    entityType,
    entityId,
    operation,
    baseVersion,
    payloadJson: JSON.stringify({ id: entityId }),
    status: 'error',
    retryCount: 3,
    errorMessage,
    createdAt: now,
    appliedAt: null,
  };
}

describe('Cloud sync orphan recovery', () => {
  it('recreates a missing local dashboard before its widgets and compacts stale mutation chains without losing current data', async () => {
    const db = new DashpieDB(makeName());
    await db.open();
    await ensureWorkspaceSeeded(db);

    const dashboard = (await db.dashboards.get('default-dashboard'))!;
    const widgets = await db.widgets.where('dashboardId').equals(dashboard.id).toArray();
    const firstWidget = widgets[0];
    const secondWidget = widgets[1];

    const oldDashboardUpdate = failedMutation('dashboard', dashboard.id, 'update', 1, 'entity_not_found');
    const oldWidgetCreate = failedMutation('widget', firstWidget.id, 'create', 0, '23503');
    const oldWidgetDelete = failedMutation('widget', firstWidget.id, 'soft_delete', 1, 'entity_not_found');
    const oldWidgetUpdate = failedMutation('widget', secondWidget.id, 'update', 1, 'entity_not_found');
    await db.syncMutations.bulkAdd([
      oldDashboardUpdate,
      oldWidgetCreate,
      oldWidgetDelete,
      oldWidgetUpdate,
    ]);

    const session: DashpieSession = {
      access_token: 'test-access-token',
      refresh_token: 'test-refresh-token',
      expires_at: Math.floor(Date.now() / 1000) + 3600,
      user: { id: 'f761c075-3d05-42fb-a9dd-1f5cd5fdf043', email: 'owner@example.test' },
    };
    let pushed: Array<Record<string, unknown>> = [];
    const fetcher: typeof fetch = vi.fn(async (input, init) => {
      const url = String(input);
      const body = JSON.parse(String(init?.body ?? '{}')) as {
        p_mutations?: Array<Record<string, unknown>>;
      };
      if (url.endsWith('/dashpie_push_mutations')) {
        const batch = body.p_mutations ?? [];
        if (batch.length > 0) pushed = batch;
        return new Response(JSON.stringify({
          results: batch.map((mutation) => ({
            clientMutationId: mutation.clientMutationId,
            status: 'applied',
            serverRevision: '12',
            entityVersion: 1,
          })),
          nextCursor: '12',
        }), { status: 200, headers: { 'Content-Type': 'application/json' } });
      }
      if (url.endsWith('/dashpie_pull_events')) {
        return new Response(JSON.stringify({ events: [], nextCursor: '12' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      throw new Error(`Unexpected RPC URL: ${url}`);
    });

    const adapter = new CloudSyncAdapter(db, {
      isConfigured: () => true,
      isOnline: () => true,
      restoreSession: async () => session,
      fetcher,
      supabaseUrl: 'https://example.supabase.co',
      publishableKey: 'sb_publishable_test',
    });

    const result = await adapter.syncNow();

    expect(result.status).toBe('synced');
    expect(pushed[0]).toMatchObject({ entityType: 'dashboard', entityId: dashboard.id, operation: 'create', baseVersion: 0 });
    expect(pushed.filter((item) => item.entityType === 'widget')).toHaveLength(2);
    expect(pushed.every((item) => item.operation === 'create')).toBe(true);

    const savedDashboard = await db.dashboards.get(dashboard.id);
    expect(savedDashboard?.version).toBe(1);
    expect((await db.widgets.get(firstWidget.id))?.title).toBe(firstWidget.title);
    expect((await db.widgets.get(secondWidget.id))?.title).toBe(secondWidget.title);
    expect((await db.widgets.get(firstWidget.id))?.version).toBe(1);
    expect((await db.widgets.get(secondWidget.id))?.version).toBe(1);

    const history = await db.syncMutations.toArray();
    for (const old of [oldDashboardUpdate, oldWidgetCreate, oldWidgetDelete, oldWidgetUpdate]) {
      expect((await db.syncMutations.get(old.id))?.status).toBe('superseded');
    }
    expect(history.filter((mutation) => mutation.status === 'synced')).toHaveLength(3);
    expect(history.some((mutation) => mutation.status === 'error')).toBe(false);

    db.close();
  });
});
