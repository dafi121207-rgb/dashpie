import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import Dexie from 'dexie';
import { DashpieDB, ensureWorkspaceSeeded } from '../repositories/db';
import { WorkspaceRepository } from '../repositories/workspaceRepository';
import { SyncConflictRepository } from '../repositories/syncConflictRepository';
import { CloudSyncAdapter } from '../services/cloudSync';

function makeName() {
  return `dashpie-conflict-test-${crypto.randomUUID()}`;
}

describe('Phase 2.4 durable conflict resolution', () => {
  it('upgrades a v2 local database to v3 without clearing workspace data', async () => {
    const name = makeName();
    const v2 = new Dexie(name);
    v2.version(1).stores({
      projects: 'id, status, priority, updatedAt',
      tasks: 'id, status, projectId, dueDate, updatedAt',
      notes: 'id, updatedAt',
      widgets: 'id, order',
    });
    v2.version(2).stores({
      dashboards: 'id, isDefault, updatedAt, deletedAt',
      widgets: 'id, dashboardId, type, order, updatedAt, deletedAt',
      projects: 'id, status, priority, dueDate, archived, updatedAt, deletedAt',
      tasks: 'id, status, priority, projectId, dueDate, updatedAt, deletedAt',
      notes: 'id, projectId, updatedAt, deletedAt',
      syncMutations: 'id, &clientMutationId, entityType, entityId, status, createdAt',
      syncState: 'id',
      deviceSessions: 'id, platform, lastSeenAt, revokedAt',
      auditEvents: 'id, actor, entityType, entityId, createdAt',
    });
    await v2.open();
    await v2.table('notes').add({
      id: 'v2-note',
      title: 'Keep me',
      body: 'Existing local data',
      projectId: null,
      version: 2,
      createdAt: new Date().toISOString(),
      updatedAt: Date.now(),
      updatedAtIso: new Date().toISOString(),
      deletedAt: null,
    });
    v2.close();

    const upgraded = new DashpieDB(name);
    await upgraded.open();
    await ensureWorkspaceSeeded(upgraded);
    expect((await upgraded.notes.get('v2-note'))?.body).toBe('Existing local data');
    expect(await upgraded.syncConflicts.count()).toBe(0);
    upgraded.close();
  });

  it('retains both note versions, keeps local edits and rebases a new outbox mutation', async () => {
    const db = new DashpieDB(makeName());
    await db.open();
    await ensureWorkspaceSeeded(db);
    const workspace = new WorkspaceRepository(db);
    const note = await workspace.createNote({ title: 'Project notes', body: 'Local draft' });
    await workspace.updateNote(note.id, { body: 'Local edited version' });
    const dirty = await db.syncMutations.where('entityId').equals(note.id).toArray();
    const conflictRepo = new SyncConflictRepository(db);
    const serverRecord = {
      ...note,
      version: 4,
      body: 'Server edited version',
      updatedAt: Date.now(),
      updatedAtIso: new Date().toISOString(),
    };

    const conflict = await conflictRepo.record({
      entityType: 'note',
      entityId: note.id,
      mutationId: dirty[0].id,
      serverRevision: '42',
      baseVersion: dirty[0].baseVersion,
      localRecord: { ...(await db.notes.get(note.id))! },
      serverRecord,
    });

    expect((await conflictRepo.listUnresolved()).map((item) => item.id)).toContain(conflict.id);
    expect(JSON.parse(conflict.localRecordJson).body).toBe('Local edited version');
    expect(JSON.parse(conflict.serverRecordJson).body).toBe('Server edited version');
    expect((await db.syncMutations.where('entityId').equals(note.id).toArray()).every((m) => m.status === 'conflict')).toBe(true);

    await conflictRepo.resolve(conflict.id, 'keep-local');
    const resolvedNote = await db.notes.get(note.id);
    expect(resolvedNote?.body).toBe('Local edited version');
    expect(resolvedNote?.version).toBe(5);
    const mutations = await db.syncMutations.where('entityId').equals(note.id).toArray();
    const pending = mutations.filter((m) => m.status === 'pending');
    expect(pending).toHaveLength(1);
    expect(pending[0].baseVersion).toBe(4);
    expect(mutations.filter((m) => m.status === 'superseded')).toHaveLength(dirty.length);
    expect((await db.syncConflicts.get(conflict.id))?.resolution).toBe('keep-local');
    db.close();
  });

  it('can keep server version and resolve a manual merged note', async () => {
    const db = new DashpieDB(makeName());
    await db.open();
    await ensureWorkspaceSeeded(db);
    const workspace = new WorkspaceRepository(db);
    const note = await workspace.createNote({ title: 'Merge target', body: 'Local side' });
    await workspace.updateNote(note.id, { body: 'Local newer' });
    const pending = await db.syncMutations.where('entityId').equals(note.id).first();
    const repo = new SyncConflictRepository(db);
    const server = { ...note, version: 7, body: 'Server side' };
    const conflict = await repo.record({
      entityType: 'note',
      entityId: note.id,
      mutationId: pending!.id,
      serverRevision: '99',
      baseVersion: pending!.baseVersion,
      localRecord: { ...(await db.notes.get(note.id))! },
      serverRecord: server,
    });

    await repo.resolve(conflict.id, 'merged', { ...note, title: 'Combined', body: 'Local side\n\nServer side' });
    const merged = await db.notes.get(note.id);
    expect(merged?.title).toBe('Combined');
    expect(merged?.body).toContain('Server side');
    expect(merged?.version).toBe(8);
    expect((await db.syncMutations.where('entityId').equals(note.id).toArray()).some((m) => m.status === 'pending' && m.baseVersion === 7)).toBe(true);
    db.close();

    const secondDb = new DashpieDB(makeName());
    await secondDb.open();
    await ensureWorkspaceSeeded(secondDb);
    const secondWorkspace = new WorkspaceRepository(secondDb);
    const serverNote = await secondWorkspace.createNote({ title: 'Server wins', body: 'Local' });
    await secondWorkspace.updateNote(serverNote.id, { body: 'Local change' });
    const secondPending = await secondDb.syncMutations.where('entityId').equals(serverNote.id).first();
    const secondRepo = new SyncConflictRepository(secondDb);
    const serverVersion = { ...serverNote, version: 3, body: 'Canonical server body' };
    const secondConflict = await secondRepo.record({
      entityType: 'note',
      entityId: serverNote.id,
      mutationId: secondPending!.id,
      serverRevision: '100',
      baseVersion: secondPending!.baseVersion,
      localRecord: { ...(await secondDb.notes.get(serverNote.id))! },
      serverRecord: serverVersion,
    });
    await secondRepo.resolve(secondConflict.id, 'keep-server');
    expect((await secondDb.notes.get(serverNote.id))?.body).toBe('Canonical server body');
    expect((await secondDb.syncMutations.where('entityId').equals(serverNote.id).toArray()).every((m) => m.status === 'superseded')).toBe(true);
    secondDb.close();
  });
  it('recovers a revoked local device identity without deleting workspace or outbox data', async () => {
    const db = new DashpieDB(makeName());
    await db.open();
    await ensureWorkspaceSeeded(db);
    const workspace = new WorkspaceRepository(db);
    const note = await workspace.createNote({ title: 'Keep during recovery', body: 'Do not delete' });
    const before = await db.syncState.get('default');
    const oldId = before!.deviceId;
    await db.deviceSessions.update(oldId, { revokedAt: new Date().toISOString() });

    const adapter = new CloudSyncAdapter(db);
    const replacementId = await adapter.recoverCurrentDevice();
    const after = await db.syncState.get('default');

    expect(replacementId).not.toBe(oldId);
    expect(after?.deviceId).toBe(replacementId);
    expect(await db.deviceSessions.get(oldId)).toBeUndefined();
    expect((await db.deviceSessions.get(replacementId))?.revokedAt).toBeNull();
    expect((await db.notes.get(note.id))?.body).toBe('Do not delete');
    expect(await db.syncMutations.where('status').equals('pending').count()).toBeGreaterThan(0);
    db.close();
  });

});
