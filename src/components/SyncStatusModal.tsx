import { useEffect, useState } from 'react';
import { Cloud, HardDrive, RefreshCw, X } from 'lucide-react';
import type { SyncMutation, WorkspaceSnapshot } from '../domain/types';
import { useDialogFocus } from '../hooks/useDialogFocus';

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
  const dialogRef = useDialogFocus<HTMLDivElement>(open);

  useEffect(() => {
    if (!open) return;

    let active = true;
    void onLoadMutations()
      .then((result) => {
        if (active) {
          setMutations(result);
          setLoadError(null);
        }
      })
      .catch((err: unknown) => {
        if (active) setLoadError(err instanceof Error ? err.message : 'Could not load sync history.');
      });

    return () => {
      active = false;
    };
  }, [open, onLoadMutations]);

  if (!open) return null;

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="sync-modal-title">
      <div ref={dialogRef} className="modal-panel" tabIndex={-1}>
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
          <div className="sync-summary-box">
            <HardDrive size={20} className="lime-text" aria-hidden="true" />
            <div>
              <strong>{syncLabel}</strong>
              <p className="muted-text">{syncDetail}</p>
            </div>
          </div>

          <dl className="meta-dl">
            <div>
              <dt>Device ID</dt>
              <dd className="mono">{snapshot.syncState.deviceId.slice(0, 12)}…</dd>
            </div>
            <div>
              <dt>Queued outbox</dt>
              <dd className="mono">{snapshot.pendingMutationsCount}</dd>
            </div>
            <div>
              <dt>Conflicts</dt>
              <dd className="mono">{snapshot.conflictMutationsCount}</dd>
            </div>
            <div>
              <dt>Cloud sync</dt>
              <dd>{snapshot.syncState.cloudConfigured ? 'Connected' : 'Waiting for first sync'}</dd>
            </div>
          </dl>
          <button type="button" className="auth-submit sync-now-button" onClick={() => void onSyncNow().then(() => onLoadMutations()).then(setMutations)} disabled={syncing || !navigator.onLine}>
            {syncing ? <RefreshCw size={16} className="auth-spin" /> : <Cloud size={16} />}
            {syncing ? 'Syncing…' : 'Sync now'}
          </button>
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
          <h3 className="section-label">Recent outbox mutations ({mutations.length})</h3>
          {loadError ? (
            <p className="form-error" role="alert">{loadError}</p>
          ) : mutations.length === 0 ? (
            <p className="muted-text">No mutations queued yet.</p>
          ) : (
            <div className="outbox-list">
              {mutations.slice(0, 8).map((m) => (
                <div className="outbox-row mono" key={m.id}>
                  <span>
                    {m.entityType}.{m.operation}
                  </span>
                  <span className="pill-badge tone-muted">{m.status}</span>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
