import 'fake-indexeddb/auto';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DashpieDB, ensureWorkspaceSeeded } from '../repositories/db';
import { WorkspaceRepository } from '../repositories/workspaceRepository';
import { CloudSyncAdapter } from '../services/cloudSync';
import type { DashpieSession } from '../services/supabaseAuth';

function makeName() {
  return `dashpie-reliability-${crypto.randomUUID()}`;
}

function response(payload: unknown): Response {
  return new Response(JSON.stringify(payload), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  });
}

const session: DashpieSession = {
  access_token: 'test-access-token',
  refresh_token: 'test-refresh-token',
  expires_at: 4_000_000_000,
  user: { id: 'owner-test-id', email: 'owner@example.test' },
};

function makeAdapter(
  db: DashpieDB,
  fetcher: typeof fetch,
  isOnline: () => boolean = () => true,
) {
  return new CloudSyncAdapter(db, {
    isConfigured: () => true,
    isOnline,
    restoreSession: async () => session,
    fetcher,
    supabaseUrl: 'https://dashpie-test.supabase.co',
    publishableKey: 'test-publishable-key',
  });
}

function rpcName(input: RequestInfo | URL): string {
  return new URL(String(input)).pathname.split('/').pop() ?? '';
}

describe('Phase 2.6 sync reliability', () => {
  const databases: DashpieDB[] = [];
  afterEach(() => {
    for (const db of databases.splice(0)) db.close();
    vi.restoreAllMocks();
  });

  async function openWorkspace() {
    const db = new DashpieDB(makeName());
    databases.push(db);
    await db.open();
    await ensureWorkspaceSeeded(db);
    return { db, workspace: new WorkspaceRepository(db) };
  }

  it('keeps queued mutations untouched while offline and makes no network request', async () => {
    const { db, workspace } = await openWorkspace();
    const note = await workspace.createNote({ title: 'Offline note', body: 'Keep locally' });
    const fetcher = vi.fn(async () => response({}));
    const adapter = makeAdapter(db, fetcher as unknown as typeof fetch, () => false);

    const result = await adapter.syncNow();

    expect(result.status).toBe('offline');
    expect(fetcher).not.toHaveBeenCalled();
    expect((await db.notes.get(note.id))?.body).toBe('Keep locally');
    expect(await db.syncMutations.where('status').equals('pending').count()).toBeGreaterThan(0);
  });

  it('retries a transport interruption with the same idempotency key', async () => {
    const { db, workspace } = await openWorkspace();
    const note = await workspace.createNote({ title: 'Retry note', body: 'Retry safely' });
    const mutation = await db.syncMutations.where('entityId').equals(note.id).first();
    expect(mutation).toBeDefined();

    let failNextMutationPush = true;
    const sentIds: string[] = [];
    const fetcher = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
      const name = rpcName(input);
      const body = JSON.parse(String(init?.body ?? '{}')) as {
        p_mutations?: Array<{ clientMutationId: string }>;
      };
      const mutations = body.p_mutations ?? [];
      if (name === 'dashpie_push_mutations' && mutations.length > 0) {
        sentIds.push(mutations[0].clientMutationId);
        if (failNextMutationPush) {
          failNextMutationPush = false;
          throw new TypeError('simulated connection drop after request dispatch');
        }
        return response({
          results: mutations.map((item) => ({
            clientMutationId: item.clientMutationId,
            status: 'applied',
            entityVersion: 1,
            serverRevision: '1',
          })),
          nextCursor: '1',
        });
      }
      if (name === 'dashpie_pull_events') return response({ events: [], nextCursor: '1' });
      return response({ results: [], nextCursor: '1' });
    };

    const adapter = makeAdapter(db, fetcher as typeof fetch);
    const first = await adapter.syncNow();
    expect(first.status).toBe('error');
    expect((await db.syncMutations.get(mutation!.id))?.status).toBe('pending');
    expect((await db.syncMutations.get(mutation!.id))?.retryCount).toBe(1);

    const second = await adapter.syncNow();
    expect(second.status).toBe('synced');
    expect(sentIds).toEqual([mutation!.clientMutationId, mutation!.clientMutationId]);
    expect((await db.syncMutations.get(mutation!.id))?.status).toBe('synced');
  });

  it('applies clean remote events and persists the pull cursor', async () => {
    const { db } = await openWorkspace();
    const remoteEvent = {
      revision: '17',
      entityType: 'task',
      entityId: 'remote-task-17',
      operation: 'insert',
      entityVersion: 1,
      payload: {
        id: 'remote-task-17',
        title: 'Arrived from another device',
        description: 'Remote pull validation',
        status: 'Todo',
        priority: 'High',
        project_id: null,
        due_date: '',
        version: 1,
        created_at: '2026-12-30T01:00:00.000Z',
        updated_at: '2026-12-30T01:00:00.000Z',
        deleted_at: null,
      },
      createdAt: '2026-12-30T01:00:00.000Z',
    };
    const fetcher = async (input: RequestInfo | URL): Promise<Response> => {
      if (rpcName(input) === 'dashpie_pull_events') {
        return response({ events: [remoteEvent], nextCursor: '17' });
      }
      return response({ results: [], nextCursor: '17' });
    };

    const result = await makeAdapter(db, fetcher as typeof fetch).syncNow();

    expect(result.status).toBe('synced');
    expect((await db.tasks.get('remote-task-17'))?.title).toBe('Arrived from another device');
    expect((await db.syncState.get('default'))?.lastCursor).toBe('17');
  });

  it('retains local edits and records a durable conflict when a remote event targets a dirty entity', async () => {
    const { db, workspace } = await openWorkspace();
    const note = await workspace.createNote({ title: 'Concurrent note', body: 'Local version' });
    const remoteEvent = {
      revision: '29',
      entityType: 'note',
      entityId: note.id,
      operation: 'update',
      entityVersion: 2,
      payload: {
        id: note.id,
        title: 'Concurrent note',
        content_md: 'Server version',
        project_id: null,
        version: 2,
        created_at: note.createdAt,
        updated_at: '2026-12-30T01:10:00.000Z',
        deleted_at: null,
      },
      createdAt: '2026-12-30T01:10:00.000Z',
    };
    const fetcher = async (input: RequestInfo | URL): Promise<Response> => {
      if (rpcName(input) === 'dashpie_pull_events') {
        return response({ events: [remoteEvent], nextCursor: '29' });
      }
      return response({ results: [], nextCursor: '29' });
    };

    const result = await makeAdapter(db, fetcher as typeof fetch).syncNow();
    const conflict = await db.syncConflicts.where('entityId').equals(note.id).first();

    expect(result.status).toBe('conflict');
    expect((await db.notes.get(note.id))?.body).toBe('Local version');
    expect(conflict?.status).toBe('unresolved');
    expect(JSON.parse(conflict!.localRecordJson).body).toBe('Local version');
    expect(JSON.parse(conflict!.serverRecordJson).body).toBe('Server version');
    expect((await db.syncState.get('default'))?.lastCursor).toBe('29');
  });

  it('retries previously errored outbox mutations and clears the error after acknowledgement', async () => {
    const { db, workspace } = await openWorkspace();
    const note = await workspace.createNote({ title: 'Recover errored outbox', body: 'Do not lose this' });
    const mutation = await db.syncMutations.where('entityId').equals(note.id).first();
    expect(mutation).toBeDefined();
    await db.syncMutations.update(mutation!.id, {
      status: 'error',
      errorMessage: 'previous transient RPC failure',
    });

    const pushedIds: string[] = [];
    const fetcher = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
      const name = rpcName(input);
      if (name === 'dashpie_push_mutations') {
        const body = JSON.parse(String(init?.body ?? '{}')) as {
          p_mutations?: Array<{ clientMutationId: string }>;
        };
        const batch = body.p_mutations ?? [];
        pushedIds.push(...batch.map((item) => item.clientMutationId));
        return response({
          results: batch.map((item) => ({
            clientMutationId: item.clientMutationId,
            status: 'applied',
            entityVersion: 1,
            serverRevision: '8',
          })),
          nextCursor: '8',
        });
      }
      if (name === 'dashpie_pull_events') return response({ events: [], nextCursor: '8' });
      return response({ results: [], nextCursor: '8' });
    };

    const result = await makeAdapter(db, fetcher as typeof fetch).syncNow();

    expect(result.status).toBe('synced');
    expect(pushedIds).toContain(mutation!.clientMutationId);
    expect((await db.syncMutations.get(mutation!.id))?.status).toBe('synced');
    expect((await db.syncMutations.get(mutation!.id))?.errorMessage).toBeNull();
  });

  it('invokes injected fetch with the global receiver required by browser fetch', async () => {
    const { db } = await openWorkspace();
    const receivers: unknown[] = [];
    const fetcher = function (this: unknown, input: RequestInfo | URL): Promise<Response> {
      receivers.push(this);
      if (rpcName(input) === 'dashpie_pull_events') {
        return Promise.resolve(response({ events: [], nextCursor: '0' }));
      }
      return Promise.resolve(response({ results: [], nextCursor: '0' }));
    };

    const result = await makeAdapter(db, fetcher as typeof fetch).syncNow();

    expect(result.status).toBe('synced');
    expect(receivers.length).toBeGreaterThan(0);
    expect(receivers.every((receiver) => receiver === globalThis)).toBe(true);
  });

  it('preserves outbox and cursor across a browser-process-style database reopen', async () => {
    const name = makeName();
    const firstDb = new DashpieDB(name);
    databases.push(firstDb);
    await firstDb.open();
    await ensureWorkspaceSeeded(firstDb);
    const workspace = new WorkspaceRepository(firstDb);
    const note = await workspace.createNote({ title: 'Restart safety', body: 'Persist me' });
    const before = await firstDb.syncMutations.where('entityId').equals(note.id).first();
    await firstDb.syncState.update('default', { lastCursor: '1234' });
    firstDb.close();

    const reopened = new DashpieDB(name);
    databases.push(reopened);
    await reopened.open();
    expect((await reopened.notes.get(note.id))?.body).toBe('Persist me');
    expect((await reopened.syncMutations.get(before!.id))?.clientMutationId).toBe(before!.clientMutationId);
    expect((await reopened.syncMutations.get(before!.id))?.status).toBe('pending');
    expect((await reopened.syncState.get('default'))?.lastCursor).toBe('1234');
  });
});
