import 'fake-indexeddb/auto';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DashpieDB, ensureWorkspaceSeeded } from '../repositories/db';
import { WorkspaceRepository } from '../repositories/workspaceRepository';
import { CloudSyncAdapter } from '../services/cloudSync';
import type { DashpieSession } from '../services/supabaseAuth';

function databaseName() {
  return `dashpie-phase-2-8-${crypto.randomUUID()}`;
}

function jsonResponse(payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function rpcName(input: RequestInfo | URL): string {
  return new URL(String(input)).pathname.split('/').pop() ?? '';
}

const oldSession: DashpieSession = {
  access_token: 'old-access-token',
  refresh_token: 'old-refresh-token',
  expires_at: 1,
  user: { id: 'owner-phase-2-8', email: 'owner@example.test' },
};

const refreshedSession: DashpieSession = {
  access_token: 'fresh-access-token',
  refresh_token: 'rotated-refresh-token',
  expires_at: 4_000_000_000,
  user: { id: 'owner-phase-2-8', email: 'owner@example.test' },
};

describe('Phase 2.8 cross-device reliability gates', () => {
  const opened: DashpieDB[] = [];

  afterEach(() => {
    for (const db of opened.splice(0)) db.close();
    vi.restoreAllMocks();
  });

  async function createWorkspace(name = databaseName()) {
    const db = new DashpieDB(name);
    opened.push(db);
    await db.open();
    await ensureWorkspaceSeeded(db);
    const workspace = new WorkspaceRepository(db);
    return { db, workspace, name };
  }

  function adapter(
    db: DashpieDB,
    options: {
      restoreSession?: () => Promise<DashpieSession | null>;
      fetcher?: typeof fetch;
      online?: () => boolean;
      configured?: () => boolean;
    } = {},
  ) {
    return new CloudSyncAdapter(db, {
      isConfigured: options.configured ?? (() => true),
      isOnline: options.online ?? (() => true),
      restoreSession: options.restoreSession ?? (async () => refreshedSession),
      fetcher: options.fetcher ?? (async (input) => {
        if (rpcName(input) === 'dashpie_pull_events') return jsonResponse({ events: [], nextCursor: '0' });
        return jsonResponse({ results: [], nextCursor: '0' });
      }),
      supabaseUrl: 'https://dashpie-test.supabase.co',
      publishableKey: 'test-publishable-key',
    });
  }

  it('recovers a mutation left in syncing after a process interruption using its original ID', async () => {
    const { db, workspace, name } = await createWorkspace();
    const note = await workspace.createNote({ title: 'Interrupted sync', body: 'Must survive restart' });
    const mutation = await db.syncMutations.where('entityId').equals(note.id).first();
    expect(mutation).toBeDefined();

    await db.syncMutations.update(mutation!.id, { status: 'syncing' });
    db.close();

    const reopened = new DashpieDB(name);
    opened.push(reopened);
    await reopened.open();

    const sentIds: string[] = [];
    const fetcher: typeof fetch = async (input, init) => {
      if (rpcName(input) === 'dashpie_push_mutations') {
        const body = JSON.parse(String(init?.body ?? '{}')) as {
          p_mutations?: Array<{ clientMutationId: string }>;
        };
        const batch = body.p_mutations ?? [];
        sentIds.push(...batch.map((item) => item.clientMutationId));
        return jsonResponse({
          results: batch.map((item) => ({
            clientMutationId: item.clientMutationId,
            status: 'applied',
            serverRevision: '41',
            entityVersion: 1,
          })),
          nextCursor: '41',
        });
      }
      return jsonResponse({ events: [], nextCursor: '41' });
    };

    const result = await adapter(reopened, { fetcher }).syncNow();

    expect(result.status).toBe('synced');
    expect(sentIds).toContain(mutation!.clientMutationId);
    expect((await reopened.notes.get(note.id))?.body).toBe('Must survive restart');
    expect((await reopened.syncMutations.get(mutation!.id))?.status).toBe('synced');
  });

  it('persists a missing-session preflight failure so the UI cannot falsely show Synced', async () => {
    const { db, workspace } = await createWorkspace();
    await workspace.createNote({ title: 'Waiting for sign-in', body: 'Local copy' });
    const fetcher = vi.fn(async () => jsonResponse({}));

    const result = await adapter(db, {
      restoreSession: async () => null,
      fetcher: fetcher as typeof fetch,
    }).syncNow();

    expect(result.status).toBe('error');
    expect(result.message).toMatch(/sign in/i);
    expect(fetcher).not.toHaveBeenCalled();
    expect((await db.syncState.get('default'))?.lastError).toMatch(/sign in/i);
  });

  it('persists refresh/restore exceptions without discarding local outbox data', async () => {
    const { db, workspace } = await createWorkspace();
    const note = await workspace.createNote({ title: 'Auth outage', body: 'Keep my work' });

    const result = await adapter(db, {
      restoreSession: async () => {
        throw new Error('Refresh token endpoint unavailable');
      },
    }).syncNow();

    expect(result.status).toBe('error');
    expect((await db.syncState.get('default'))?.lastError).toBe('Refresh token endpoint unavailable');
    expect((await db.notes.get(note.id))?.body).toBe('Keep my work');
    expect(await db.syncMutations.where('status').equals('pending').count()).toBeGreaterThan(0);
  });

  it('uses the refreshed access token for every RPC request', async () => {
    const { db, workspace } = await createWorkspace();
    await workspace.createNote({ title: 'Refresh session', body: 'Use current token' });
    const authorizationHeaders: string[] = [];
    const fetcher: typeof fetch = async (input, init) => {
      authorizationHeaders.push(new Headers(init?.headers).get('Authorization') ?? '');
      if (rpcName(input) === 'dashpie_push_mutations') {
        const body = JSON.parse(String(init?.body ?? '{}')) as {
          p_mutations?: Array<{ clientMutationId: string }>;
        };
        const batch = body.p_mutations ?? [];
        return jsonResponse({
          results: batch.map((item) => ({
            clientMutationId: item.clientMutationId,
            status: 'applied',
            serverRevision: '42',
            entityVersion: 1,
          })),
          nextCursor: '42',
        });
      }
      return jsonResponse({ events: [], nextCursor: '42' });
    };

    const result = await adapter(db, {
      restoreSession: async () => refreshedSession,
      fetcher,
    }).syncNow();

    expect(result.status).toBe('synced');
    expect(authorizationHeaders.length).toBeGreaterThan(0);
    expect(authorizationHeaders.every((header) => header === 'Bearer fresh-access-token')).toBe(true);
    expect(oldSession.access_token).not.toBe(refreshedSession.access_token);
  });

  it('replays a possibly-applied mutation with the same idempotency key after an ambiguous transport loss', async () => {
    const { db, workspace } = await createWorkspace();
    const note = await workspace.createNote({ title: 'Ambiguous commit', body: 'Server may have applied it' });
    const mutation = await db.syncMutations.where('entityId').equals(note.id).first();
    expect(mutation).toBeDefined();

    const serverApplied = new Set<string>();
    const requestIds: string[] = [];
    let loseFirstAcknowledgement = true;
    const fetcher: typeof fetch = async (input, init) => {
      if (rpcName(input) === 'dashpie_push_mutations') {
        const body = JSON.parse(String(init?.body ?? '{}')) as {
          p_mutations?: Array<{ clientMutationId: string }>;
        };
        const batch = body.p_mutations ?? [];
        const results = batch.map((item) => {
          requestIds.push(item.clientMutationId);
          const duplicate = serverApplied.has(item.clientMutationId);
          serverApplied.add(item.clientMutationId);
          return {
            clientMutationId: item.clientMutationId,
            status: 'applied',
            serverRevision: '43',
            entityVersion: 1,
            duplicate,
          };
        });
        if (loseFirstAcknowledgement && batch.length > 0) {
          loseFirstAcknowledgement = false;
          throw new TypeError('Connection dropped after the server committed the mutation');
        }
        return jsonResponse({ results, nextCursor: '43' });
      }
      return jsonResponse({ events: [], nextCursor: '43' });
    };

    const sync = adapter(db, { fetcher });
    const first = await sync.syncNow();
    expect(first.status).toBe('error');
    expect((await db.syncMutations.get(mutation!.id))?.status).toBe('pending');

    const second = await sync.syncNow();
    expect(second.status).toBe('synced');
    expect(requestIds).toEqual([mutation!.clientMutationId, mutation!.clientMutationId]);
    expect(serverApplied.size).toBe(1);
    expect((await db.syncMutations.get(mutation!.id))?.status).toBe('synced');
  });

  it('stores a revoked-device response as an actionable sync error', async () => {
    const { db } = await createWorkspace();
    const fetcher: typeof fetch = async (input) => {
      if (rpcName(input) === 'dashpie_push_mutations') {
        return jsonResponse({ message: 'This device has been revoked' }, 403);
      }
      return jsonResponse({ events: [], nextCursor: '0' });
    };

    const result = await adapter(db, { fetcher }).syncNow();

    expect(result.status).toBe('error');
    expect(result.message).toContain('This device has been revoked');
    expect((await db.syncState.get('default'))?.lastError).toContain('revoked');
  });

  it('preserves the local snapshot and records both versions when a concurrent device edit is rejected', async () => {
    const { db, workspace } = await createWorkspace();
    const note = await workspace.createNote({ title: 'Two-device edit', body: 'Laptop version' });
    const mutation = await db.syncMutations.where('entityId').equals(note.id).first();
    expect(mutation).toBeDefined();

    const fetcher: typeof fetch = async (input, init) => {
      if (rpcName(input) === 'dashpie_push_mutations') {
        const body = JSON.parse(String(init?.body ?? '{}')) as {
          p_mutations?: Array<{ clientMutationId: string }>;
        };
        const batch = body.p_mutations ?? [];
        return jsonResponse({
          results: batch.map((item) => ({
            clientMutationId: item.clientMutationId,
            status: 'conflict',
            serverRevision: '99',
            errorCode: 'version_conflict',
            serverRecord: {
              id: note.id,
              title: 'Two-device edit',
              content_md: 'Android version',
              project_id: null,
              version: 2,
              created_at: note.createdAt,
              updated_at: '2026-12-30T03:00:00.000Z',
              deleted_at: null,
            },
          })),
          nextCursor: '99',
        });
      }
      return jsonResponse({ events: [], nextCursor: '99' });
    };

    const result = await adapter(db, { fetcher }).syncNow();
    const conflict = await db.syncConflicts.where('entityId').equals(note.id).first();

    expect(result.status).toBe('conflict');
    expect((await db.notes.get(note.id))?.body).toBe('Laptop version');
    expect(conflict?.status).toBe('unresolved');
    expect(JSON.parse(conflict!.localRecordJson).body).toBe('Laptop version');
    expect(JSON.parse(conflict!.serverRecordJson).body).toBe('Android version');
    expect((await db.syncMutations.get(mutation!.id))?.status).toBe('conflict');
  });

  it('reports an RPC-level mutation rejection as Sync error rather than false success', async () => {
    const { db, workspace } = await createWorkspace();
    const note = await workspace.createNote({ title: 'Rejected write', body: 'Retain locally' });
    const mutation = await db.syncMutations.where('entityId').equals(note.id).first();
    expect(mutation).toBeDefined();

    const fetcher: typeof fetch = async (input, init) => {
      if (rpcName(input) === 'dashpie_push_mutations') {
        const body = JSON.parse(String(init?.body ?? '{}')) as {
          p_mutations?: Array<{ clientMutationId: string }>;
        };
        const batch = body.p_mutations ?? [];
        return jsonResponse({
          results: batch.map((item) => ({
            clientMutationId: item.clientMutationId,
            status: 'error',
            errorCode: '23503',
          })),
          nextCursor: '0',
        });
      }
      return jsonResponse({ events: [], nextCursor: '0' });
    };

    const result = await adapter(db, { fetcher }).syncNow();

    expect(result.status).toBe('error');
    expect(result.message).toMatch(/rejected/i);
    expect((await db.syncMutations.get(mutation!.id))?.status).toBe('error');
    expect((await db.syncState.get('default'))?.lastError).toMatch(/rejected/i);
    expect((await db.notes.get(note.id))?.body).toBe('Retain locally');
  });
});
