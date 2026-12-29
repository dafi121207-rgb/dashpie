import { useEffect, useState } from 'react';
import { HardDrive, X } from 'lucide-react';
import type { SyncMutation, WorkspaceSnapshot } from '../domain/types';

export function SyncStatusModal({
  open,
  onClose,
  snapshot,
  syncLabel,
  syncDetail,
  onLoadMutations,
}: {
  open: boolean;
  onClose: () => void;
  snapshot: WorkspaceSnapshot;
  syncLabel: string;
  syncDetail: string;
  onLoadMutations: () => Promise<SyncMutation[]>;
}) {
  const [mutations, setMutations] = useState<SyncMutation[]>([]);

  useEffect(() => {
    if (open) {
      void onLoadMutations().then(setMutations);
    }
  }, [open, onLoadMutations]);

  if (!open) return null;

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="sync-modal-title">
      <div className="modal-panel">
        <div className="modal-header">
          <div>
            <h2 id="sync-modal-title" className="modal-title">
              SYNC &amp; STORAGE STATUS
            </h2>
            <p className="muted-text">Offline-first IndexedDB outbox ready for Phase 2 cloud sync.</p>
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
              <dd>Not configured (Phase 2)</dd>
            </div>
          </dl>
        </section>

        <section className="modal-section">
          <h3 className="section-label">Recent outbox mutations ({mutations.length})</h3>
          {mutations.length === 0 ? (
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
