import type {
  SyncConflict,
  SyncConflictResolution,
  SyncEntityType,
  SyncMutation,
} from '../domain/types';
import type { DashpieDB } from './db';

type ConflictRecord = Record<string, unknown>;
type ConflictInput = {
  entityType: SyncEntityType;
  entityId: string;
  mutationId: string | null;
  serverRevision: string;
  baseVersion: number;
  localRecord: ConflictRecord;
  serverRecord: ConflictRecord;
};

const TABLE_BY_ENTITY: Record<SyncEntityType, string> = {
  dashboard: 'dashboards',
  widget: 'widgets',
  project: 'projects',
  task: 'tasks',
  note: 'notes',
};

function safeJson<T>(raw: string): T {
  try {
    return JSON.parse(raw) as T;
  } catch {
    throw new Error('Conflict snapshot is invalid JSON; no data was changed.');
  }
}

function compareRevision(a: string, b: string): number {
  try {
    const aa = BigInt(a);
    const bb = BigInt(b);
    return aa === bb ? 0 : aa > bb ? 1 : -1;
  } catch {
    return a.localeCompare(b);
  }
}

function mutationFor(
  entityType: SyncEntityType,
  entityId: string,
  baseVersion: number,
  payload: ConflictRecord,
  createdAt: string,
): SyncMutation {
  return {
    id: crypto.randomUUID(),
    clientMutationId: crypto.randomUUID(),
    entityType,
    entityId,
    operation: 'update',
    baseVersion,
    payloadJson: JSON.stringify(payload),
    status: 'pending',
    retryCount: 0,
    errorMessage: null,
    createdAt,
    appliedAt: null,
  };
}

export class SyncConflictRepository {
  constructor(private readonly db: DashpieDB) {}

  async listUnresolved(): Promise<SyncConflict[]> {
    return (await this.db.syncConflicts.where('status').equals('unresolved').toArray())
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  async record(input: ConflictInput): Promise<SyncConflict> {
    const now = new Date().toISOString();
    const id = `conflict:${input.entityType}:${input.entityId}`;
    return this.db.transaction('rw', [this.db.syncConflicts, this.db.syncMutations], async () => {
      const existing = await this.db.syncConflicts.get(id);
      const unresolved = existing?.status === 'unresolved';
      const conflict: SyncConflict = {
        id,
        entityType: input.entityType,
        entityId: input.entityId,
        mutationId: input.mutationId ?? existing?.mutationId ?? null,
        serverRevision: existing && unresolved && compareRevision(existing.serverRevision, input.serverRevision) > 0
          ? existing.serverRevision : input.serverRevision,
        baseVersion: existing?.baseVersion ?? input.baseVersion,
        localVersion: existing?.localVersion ?? Number(input.localRecord.version ?? 0),
        serverVersion: Math.max(Number(existing?.serverVersion ?? 0), Number(input.serverRecord.version ?? 0)),
        // Preserve the first local snapshot until the owner explicitly resolves it.
        localRecordJson: unresolved ? existing!.localRecordJson : JSON.stringify(input.localRecord),
        serverRecordJson: unresolved && Number(existing!.serverVersion) > Number(input.serverRecord.version ?? 0)
          ? existing!.serverRecordJson : JSON.stringify(input.serverRecord),
        status: 'unresolved',
        resolution: null,
        createdAt: unresolved ? existing!.createdAt : now,
        resolvedAt: null,
      };
      await this.db.syncConflicts.put(conflict);
      const dirty = (await this.db.syncMutations
        .where('entityId').equals(input.entityId)
        .filter((m) => m.entityType === input.entityType && (m.status === 'pending' || m.status === 'syncing' || m.status === 'conflict' || m.status === 'error'))
        .toArray()).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
      for (const mutation of dirty) {
        await this.db.syncMutations.update(mutation.id, {
          status: 'conflict',
          errorMessage: 'Remote version changed. Resolve the preserved local/server versions before syncing again.',
        });
      }
      return conflict;
    });
  }

  async resolve(
    conflictId: string,
    resolution: SyncConflictResolution,
    mergedRecord?: ConflictRecord,
  ): Promise<void> {
    const conflict = await this.db.syncConflicts.get(conflictId);
    if (!conflict || conflict.status !== 'unresolved') throw new Error('This conflict is no longer available.');
    if (resolution === 'merged' && !mergedRecord) throw new Error('A merged record is required.');
    const tableName = TABLE_BY_ENTITY[conflict.entityType];
    const entityTable = this.db.table(tableName);
    const serverRecord = safeJson<ConflictRecord>(conflict.serverRecordJson);
    const baseLocal = safeJson<ConflictRecord>(conflict.localRecordJson);
    const now = new Date().toISOString();
    const nowMs = Date.now();

    await this.db.transaction(
      'rw',
      [entityTable, this.db.syncMutations, this.db.syncConflicts, this.db.auditEvents],
      async () => {
        const latest = await this.db.syncConflicts.get(conflictId);
        if (!latest || latest.status !== 'unresolved') throw new Error('This conflict was already resolved on this device.');
        const dirty = await this.db.syncMutations
          .where('entityId').equals(conflict.entityId)
          .filter((m) => m.entityType === conflict.entityType && (m.status === 'pending' || m.status === 'syncing' || m.status === 'conflict' || m.status === 'error'))
          .toArray();

        const currentLocal = await entityTable.get(conflict.entityId) as ConflictRecord | undefined;
        if (resolution === 'keep-server') {
          await entityTable.put(serverRecord as never);
        } else {
          const source = resolution === 'merged' ? mergedRecord! : (currentLocal ?? baseLocal);
          const payload: ConflictRecord = {
            ...source,
            id: conflict.entityId,
            version: conflict.serverVersion + 1,
            updatedAt: nowMs,
            updatedAtIso: now,
          };
          await entityTable.put(payload as never);
          const nextMutation = mutationFor(
            conflict.entityType,
            conflict.entityId,
            conflict.serverVersion,
            payload,
            now,
          );
          await this.db.syncMutations.add(nextMutation);
        }

        for (const mutation of dirty) {
          await this.db.syncMutations.update(mutation.id, {
            status: 'superseded',
            errorMessage: `Superseded after resolving conflict with ${resolution}.`,
            appliedAt: now,
          });
        }

        await this.db.syncConflicts.update(conflictId, {
          status: 'resolved',
          resolution,
          resolvedAt: now,
        });
        await this.db.auditEvents.add({
          id: crypto.randomUUID(),
          actor: 'local-app',
          action: `sync.conflict.resolve.${resolution}`,
          entityType: conflict.entityType,
          entityId: conflict.entityId,
          metadataJson: JSON.stringify({
            conflictId,
            serverVersion: conflict.serverVersion,
            supersededMutationCount: dirty.length,
          }),
          createdAt: now,
        });
      },
    );
  }
}
