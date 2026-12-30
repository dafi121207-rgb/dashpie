import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { DashpieDB, ensureWorkspaceSeeded } from '../repositories/db';
import { WorkspaceRepository } from '../repositories/workspaceRepository';
import { CloudSyncAdapter } from '../services/cloudSync';
import type { DashpieSession } from '../services/supabaseAuth';

function makeName() {
  return `dashpie-dependency-order-${crypto.randomUUID()}`;
}

const session: DashpieSession = {
  access_token: 'test-access-token',
  refresh_token: 'test-refresh-token',
  expires_at: 4_000_000_000,
  user: { id: 'owner-test-id', email: 'owner@example.test' },
};

function response(payload: unknown): Response {
  return new Response(JSON.stringify(payload), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('Phase 2.6 dependency and clock-skew validation', () => {
  it('pushes a project before its dependent task even when local timestamps are skewed', async () => {
    const db = new DashpieDB(makeName());
    await db.open();
    await ensureWorkspaceSeeded(db);
    const workspace = new WorkspaceRepository(db);
    const project = await workspace.createProject({ name: 'Parent project' });
    const task = await workspace.createTask({
      title: 'Child task',
      projectId: project.id,
    });

    const projectMutation = await db.syncMutations.where('entityId').equals(project.id).first();
    const taskMutation = await db.syncMutations.where('entityId').equals(task.id).first();
    expect(projectMutation).toBeDefined();
    expect(taskMutation).toBeDefined();

    // Simulate two devices with significantly different wall clocks.
    await db.syncMutations.update(projectMutation!.id, { createdAt: '2035-01-01T00:00:00.000Z' });
    await db.syncMutations.update(taskMutation!.id, { createdAt: '2020-01-01T00:00:00.000Z' });

    let pushed: Array<{ entityType: string; entityId: string; operation: string }> = [];
    const fetcher: typeof fetch = async (input, init) => {
      const url = String(input);
      const body = JSON.parse(String(init?.body ?? '{}')) as {
        p_mutations?: Array<{ clientMutationId: string; entityType: string; entityId: string; operation: string }>;
      };
      if (url.endsWith('/dashpie_push_mutations')) {
        const batch = body.p_mutations ?? [];
        if (batch.length > 0) {
          pushed = batch.map(({ entityType, entityId, operation }) => ({ entityType, entityId, operation }));
        }
        return response({
          results: batch.map((mutation) => ({
            clientMutationId: mutation.clientMutationId,
            status: 'applied',
            entityVersion: 1,
            serverRevision: '2',
          })),
          nextCursor: '2',
        });
      }
      if (url.endsWith('/dashpie_pull_events')) {
        return response({ events: [], nextCursor: '2' });
      }
      throw new Error(`Unexpected RPC URL: ${url}`);
    };

    const adapter = new CloudSyncAdapter(db, {
      isConfigured: () => true,
      isOnline: () => true,
      restoreSession: async () => session,
      fetcher,
      supabaseUrl: 'https://dashpie-test.supabase.co',
      publishableKey: 'test-publishable-key',
    });

    const result = await adapter.syncNow();

    expect(result.status).toBe('synced');
    expect(pushed.findIndex((item) => item.entityId === project.id))
      .toBeLessThan(pushed.findIndex((item) => item.entityId === task.id));
    expect((await db.syncMutations.get(projectMutation!.id))?.status).toBe('synced');
    expect((await db.syncMutations.get(taskMutation!.id))?.status).toBe('synced');
    db.close();
  });
});
