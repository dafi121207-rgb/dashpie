import { describe, expect, it } from 'vitest';
import type { WorkspaceSnapshot } from '../domain/types';
import { deriveSyncStatus } from '../services/syncAdapter';

function snapshot(overrides: Partial<WorkspaceSnapshot> = {}): WorkspaceSnapshot {
  return {
    dashboards: [],
    widgets: [],
    projects: [],
    tasks: [],
    notes: [],
    trashedProjects: [],
    trashedTasks: [],
    trashedNotes: [],
    pendingMutationsCount: 0,
    conflictMutationsCount: 0,
    errorMutationsCount: 0,
    syncState: {
      id: 'default',
      deviceId: 'test-device',
      ownerId: 'owner',
      cloudConfigured: true,
      lastCursor: '0',
      lastSyncAt: null,
      lastError: null,
    },
    ...overrides,
  };
}

describe('sync status presentation', () => {
  it('shows Offline instead of a stale transport error after connectivity drops', () => {
    const result = deriveSyncStatus(snapshot({
      pendingMutationsCount: 2,
      syncState: {
        ...snapshot().syncState,
        lastError: 'Failed to fetch',
      },
    }), false);

    expect(result.status).toBe('offline');
    expect(result.label).toBe('Offline');
  });

  it('surfaces a transport/session error even when no mutation row failed', () => {
    const result = deriveSyncStatus(snapshot({
      syncState: {
        ...snapshot().syncState,
        lastError: 'Refresh token expired',
      },
    }), true);

    expect(result.status).toBe('error');
    expect(result.detail).toBe('Refresh token expired');
  });

  it('shows Syncing while an online synchronization pass is in flight', () => {
    const result = deriveSyncStatus(snapshot(), true, true);

    expect(result.status).toBe('syncing');
    expect(result.label).toBe('Syncing');
  });

  it('prioritizes unresolved conflicts so they remain actionable', () => {
    const result = deriveSyncStatus(snapshot({
      conflictMutationsCount: 1,
    }), true, true);

    expect(result.status).toBe('conflict');
    expect(result.label).toBe('Conflict (1)');
  });
});
