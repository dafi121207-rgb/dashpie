import { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, Cloud, HardDrive, RefreshCw, RotateCw, X } from 'lucide-react';
import type { SyncMutation, WorkspaceSnapshot } from '../domain/types';
import { useDialogFocus } from '../hooks/useDialogFocus';

function formatActivityTime(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? 'Unknown time' : date.toLocaleString();
}

function describeMutation(mutation: SyncMutation): string {
  const labels: Record<SyncMutation['entityType'], string> = {
    dashboard: 'Dashboard',
    widget: 'Widget',
    project: 'Project',
    task: 'Task',
    note: 'Note',
  };
  const operations: Record<SyncMutation['operation'], string> = {
    create: 'created',
    update: 'updated',
    soft_delete: 'moved to trash',
    restore: 'restored',
  };
  let title = '';
  try {
    const payload = JSON.parse(mutation.payloadJson) as Record<string, unknown>;
    const value = payload.title ?? payload.name;
    if (typeof value === 'string' && value.trim()) title = ` · ${value.trim()}`;
  } catch {
    // The entity and operation remain useful when a legacy payload is malformed.
  }
  return `${labels[mutation.entityType]} ${operations[mutation.operation]}${title}`;
}

function statusTone(status: SyncMutation['status']): string {
  if (status === 'synced') return 'tone-lime';
  if (status === 'error' || status === 'conflict') return 'tone-orange';
  return 'tone-muted';
}

export function SyncStatusModal({
  open,
  onClose,
  snapshot,
  syncLabel,
  syncDetail,
  onLoadMutations,
  onSyncNow,
  syncing,
  conflictCount,
  onOpenConflicts,
  onOpenDevices,
}: {
  open: boolean;
  onClose: () => void;
  snapshot: WorkspaceSnapshot;
  syncLabel: string;
  syncDetail: string;
  onLoadMutations: () => Promise<SyncMutation[]>;
  onSyncNow: () => Promise<void>;
  syncing: boolean;
  conflictCount: number;
  onOpenConflicts: () => void;
  onOpenDevices: () => void;
}) {
  const [mutations, setMutations] = useState<SyncMutation[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const dialogRef = useDialogFocus<HTMLDivElement>(open);

  const refreshMutations = useCallback(async () => {
    setRefreshing(true);
    try {
      setMutations(await onLoadMutations());
      setLoadError(null);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Could not load sync history.');
    } finally {
      setRefreshing(false);
    }
  }, [onLoadMutations]);

  useEffect(() => {
    if (open) void refreshMutations();
  }, [open, refreshMutations]);

  const runSync = async () => {
    setActionError(null);
    try {
      await onSyncNow();
      await refreshMutations();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Sync could not be completed.');
    }
  };

  if (!open) return null;

  const queuedCount = Math.max(
    0,
    snapshot.pendingMutationsCount - snapshot.errorMutationsCount,
  );
  const lastSync = snapshot.syncState.lastSyncAt
    ? formatActivityTime(snapshot.syncState.lastSyncAt)
    : 'Not synced yet';

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="sync-modal-title">
      <div ref={dialogRef} className="modal-panel sync-modal" tabIndex={-1}>
        <div className="modal-header">
          <div>
            <h2 id="sync-modal-title" className="modal-title">
              SYNC &amp; STORAGE STATUS
            </h2>
            <p className="muted-text">Offline-first storage with owner-authenticated cloud sync.</p>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close sync modal">
            <X size={20} aria-hidden="true" />
          </button>
        </div>

        <section className="modal-section">
          <div className={`sync-summary-box sync-summary-${snapshot.syncState.lastError ? 'error' : 'default'}`}>
            {snapshot.syncState.lastError
              ? <AlertTriangle size={20} className="sync-error-icon" aria-hidden="true" />
              : <HardDrive size={20} className="lime-text" aria-hidden="true" />}
            <div className="sync-summary-copy">
              <strong>{syncLabel}</strong>
              <p className="muted-text">{syncDetail}</p>
            </div>
          </div>

          {snapshot.syncState.lastError && (
            <div className="sync-error-callout" role="status">
              <strong>Last sync issue</strong>
              <p>{snapshot.syncState.lastError}</p>
              <span className="muted-text">Your local workspace remains available. Retry when the connection or account is ready.</span>
            </div>
          )}

          <div className="sync-metrics-grid" aria-label="Sync queue summary">
            <div className="sync-metric">
              <span className="sync-metric-value mono">{queuedCount}</span>
              <span className="sync-metric-label">Queued</span>
            </div>
            <div className="sync-metric">
              <span className="sync-metric-value mono">{snapshot.errorMutationsCount}</span>
              <span className="sync-metric-label">Failed</span>
            </div>
            <div className="sync-metric">
              <span className="sync-metric-value mono">{snapshot.conflictMutationsCount}</span>
              <span className="sync-metric-label">Conflicts</span>
            </div>
            <div className="sync-metric">
              <span className="sync-metric-value sync-last-date">{lastSync}</span>
              <span className="sync-metric-label">Last successful sync</span>
            </div>
          </div>

          <dl className="meta-dl sync-meta-grid">
            <div>
              <dt>Device ID</dt>
              <dd className="mono">{snapshot.syncState.deviceId.slice(0, 12)}…</dd>
            </div>
            <div>
              <dt>Cloud</dt>
              <dd>{snapshot.syncState.cloudConfigured ? 'Configured' : 'Local only'}</dd>
            </div>
            <div>
              <dt>Connection</dt>
              <dd>{navigator.onLine ? 'Online' : 'Offline'}</dd>
            </div>
          </dl>

          <div className="sync-primary-actions">
            <button
              type="button"
              className="auth-submit sync-now-button"
              onClick={() => void runSync()}
              disabled={syncing || !navigator.onLine}
            >
              {syncing ? <RefreshCw size={16} className="auth-spin" /> : <Cloud size={16} />}
              {syncing ? 'Syncing…' : 'Sync now'}
            </button>
            <button
              type="button"
              className="btn btn-secondary sync-refresh-button"
              onClick={() => void refreshMutations()}
              disabled={refreshing}
              aria-label="Refresh sync activity"
              title="Refresh activity"
            >
              <RotateCw size={15} className={refreshing ? 'auth-spin' : ''} />
            </button>
          </div>
          {actionError && <p className="form-error" role="alert">{actionError}</p>}
        </section>

        <section className="modal-section">
          <div className="sync-management-actions">
            <button type="button" className="btn btn-secondary" onClick={onOpenDevices}>Manage devices</button>
            {conflictCount > 0 && (
              <button type="button" className="btn btn-secondary" onClick={onOpenConflicts}>
                Review {conflictCount} conflict{conflictCount === 1 ? '' : 's'}
              </button>
            )}
          </div>
          <div className="sync-history-heading">
            <div>
              <h3 className="section-label">Sync activity</h3>
              <p className="muted-text">Recent local changes and server acknowledgements.</p>
            </div>
            <span className="pill-badge tone-muted">{mutations.length} records</span>
          </div>
          {loadError ? (
            <p className="form-error" role="alert">{loadError}</p>
          ) : mutations.length === 0 ? (
            <p className="muted-text">No sync activity yet. New changes will appear here.</p>
          ) : (
            <div className="sync-activity-list">
              {mutations.slice(0, 10).map((mutation) => (
                <article className="sync-activity-row" key={mutation.id}>
                  <div className="sync-activity-main">
                    <strong>{describeMutation(mutation)}</strong>
                    <span className="muted-text mono">{formatActivityTime(mutation.appliedAt ?? mutation.createdAt)}</span>
                    {mutation.errorMessage && (
                      <span className="sync-activity-error">{mutation.errorMessage}</span>
                    )}
                    {mutation.retryCount > 0 && (
                      <span className="muted-text">{mutation.retryCount} retry attempt{mutation.retryCount === 1 ? '' : 's'}</span>
                    )}
                  </div>
                  <span className={`pill-badge ${statusTone(mutation.status)}`}>{mutation.status}</span>
                </article>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
