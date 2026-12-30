import type { SyncStatus, WorkspaceSnapshot } from '../domain/types';

export interface SyncAdapter {
  readonly kind: 'local-only' | 'cloud';
  isConfigured(): boolean;
  syncNow(): Promise<{ status: SyncStatus; message: string }>;
}

export class LocalOnlySyncAdapter implements SyncAdapter {
  readonly kind = 'local-only' as const;

  isConfigured(): boolean {
    return false;
  }

  async syncNow(): Promise<{ status: SyncStatus; message: string }> {
    return {
      status: 'local-only',
      message: 'Cloud sync is not configured yet. All changes are safely saved in this browser profile.',
    };
  }
}

export function deriveSyncStatus(snapshot: WorkspaceSnapshot, online: boolean, syncing = false): {
  status: SyncStatus;
  label: string;
  detail: string;
} {
  if (snapshot.conflictMutationsCount > 0) {
    return {
      status: 'conflict',
      label: `Conflict (${snapshot.conflictMutationsCount})`,
      detail: 'One or more edits conflict with server state and need review.',
    };
  }
  // A disconnected device should read as Offline even when its last online
  // attempt failed. The queued data remains local and safe.
  if (!online) {
    return {
      status: 'offline',
      label: 'Offline',
      detail: 'No internet connection. Edits continue saving locally to IndexedDB and will retry when online.',
    };
  }
  if (syncing) {
    return {
      status: 'syncing',
      label: 'Syncing',
      detail: 'Sending local changes and checking for updates from other devices.',
    };
  }
  // lastError also records failures before a mutation is created/acknowledged
  // (for example token expiry or a device revoked on the server).
  if (snapshot.errorMutationsCount > 0 || Boolean(snapshot.syncState.lastError)) {
    return {
      status: 'error',
      label: 'Sync error',
      detail: snapshot.syncState.lastError ?? `${snapshot.errorMutationsCount} mutation(s) need attention.`,
    };
  }
  if (!snapshot.syncState.cloudConfigured) {
    return {
      status: 'local-only',
      label: 'Local only',
      detail: `${snapshot.pendingMutationsCount} queued outbox mutation${snapshot.pendingMutationsCount === 1 ? '' : 's'} waiting for cloud sync setup.`,
    };
  }
  if (snapshot.pendingMutationsCount > 0) {
    return {
      status: 'pending',
      label: `Pending (${snapshot.pendingMutationsCount})`,
      detail: 'Local changes are queued and waiting for server confirmation.',
    };
  }
  return {
    status: 'synced',
    label: 'Synced',
    detail: snapshot.syncState.lastSyncAt
      ? `Last synced ${new Date(snapshot.syncState.lastSyncAt).toLocaleString()}.`
      : 'All changes confirmed by server.',
  };
}
