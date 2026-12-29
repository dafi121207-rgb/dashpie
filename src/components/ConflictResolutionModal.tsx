import { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, Check, GitMerge, Server, Smartphone, X } from 'lucide-react';
import type { SyncConflict, SyncConflictResolution } from '../domain/types';
import { useDialogFocus } from '../hooks/useDialogFocus';

type ConflictRecord = Record<string, unknown>;

function parseRecord(json: string): ConflictRecord {
  try { return JSON.parse(json) as ConflictRecord; } catch { return {}; }
}

function VersionPreview({ title, record }: { title: string; record: ConflictRecord }) {
  const note = typeof record.body === 'string' || typeof record.content_md === 'string';
  return (
    <article className="conflict-version">
      <h4>{title}</h4>
      <strong>{String(record.title ?? record.name ?? record.id ?? 'Untitled record')}</strong>
      {note ? (
        <p className="conflict-body-preview">{String(record.body ?? record.content_md ?? '') || 'Empty note body'}</p>
      ) : (
        <pre>{JSON.stringify(record, null, 2)}</pre>
      )}
      <span className="muted-text mono">Version {Number(record.version ?? 0)}</span>
    </article>
  );
}

export function ConflictResolutionModal({
  open,
  onClose,
  onLoadConflicts,
  onResolve,
}: {
  open: boolean;
  onClose: () => void;
  onLoadConflicts: () => Promise<SyncConflict[]>;
  onResolve: (id: string, resolution: SyncConflictResolution, mergedRecord?: ConflictRecord) => Promise<void>;
}) {
  const [conflicts, setConflicts] = useState<SyncConflict[]>([]);
  const [mergedBodies, setMergedBodies] = useState<Record<string, string>>({});
  const [mergedTitles, setMergedTitles] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const dialogRef = useDialogFocus<HTMLDivElement>(open);

  const refresh = async () => {
    const items = await onLoadConflicts();
    setConflicts(items);
    setMergedBodies((current) => {
      const next = { ...current };
      for (const item of items) {
        const local = parseRecord(item.localRecordJson);
        if (!(item.id in next)) next[item.id] = String(local.body ?? '');
      }
      return next;
    });
    setMergedTitles((current) => {
      const next = { ...current };
      for (const item of items) {
        const local = parseRecord(item.localRecordJson);
        if (!(item.id in next)) next[item.id] = String(local.title ?? '');
      }
      return next;
    });
  };

  useEffect(() => {
    if (!open) return;
    let active = true;
    void onLoadConflicts().then((items) => {
      if (!active) return;
      setConflicts(items);
      setError(null);
      setMergedBodies(Object.fromEntries(items.map((item) => [item.id, String(parseRecord(item.localRecordJson).body ?? '')])));
      setMergedTitles(Object.fromEntries(items.map((item) => [item.id, String(parseRecord(item.localRecordJson).title ?? '')])));
    }).catch((cause: unknown) => {
      if (active) setError(cause instanceof Error ? cause.message : 'Could not load saved conflicts.');
    });
    return () => { active = false; };
  }, [open, onLoadConflicts]);

  const unresolved = useMemo(() => conflicts.filter((item) => item.status === 'unresolved'), [conflicts]);

  const resolve = async (item: SyncConflict, strategy: SyncConflictResolution) => {
    setBusyId(item.id);
    setError(null);
    try {
      let merged: ConflictRecord | undefined;
      if (strategy === 'merged') {
        const local = parseRecord(item.localRecordJson);
        merged = { ...local, title: mergedTitles[item.id] ?? local.title, body: mergedBodies[item.id] ?? local.body };
      }
      await onResolve(item.id, strategy, merged);
      await refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Conflict resolution failed.');
    } finally {
      setBusyId(null);
    }
  };

  if (!open) return null;

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="conflict-modal-title">
      <div ref={dialogRef} className="modal-panel modal-lg conflict-modal" tabIndex={-1}>
        <div className="modal-header">
          <div>
            <h2 id="conflict-modal-title" className="modal-title">CONFLICT RESOLUTION</h2>
            <p className="muted-text">Both versions are stored locally. Nothing is discarded until you choose a resolution.</p>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close conflict resolution"><X size={20} /></button>
        </div>

        {error && <p className="form-error" role="alert">{error}</p>}
        {unresolved.length === 0 ? (
          <div className="sync-summary-box">
            <Check size={20} className="lime-text" />
            <div><strong>No unresolved conflicts</strong><p className="muted-text">All saved conflicts on this device have been resolved.</p></div>
          </div>
        ) : (
          <div className="conflict-list">
            {unresolved.map((item) => {
              const local = parseRecord(item.localRecordJson);
              const server = parseRecord(item.serverRecordJson);
              const isNote = item.entityType === 'note';
              return (
                <section className="conflict-card" key={item.id}>
                  <div className="conflict-card-header">
                    <div>
                      <span className="eyebrow mono">{item.entityType} · {item.entityId.slice(0, 10)}</span>
                      <h3>{String(local.title ?? local.name ?? 'Conflicting record')}</h3>
                    </div>
                    <span className="pill-badge tone-orange"><AlertTriangle size={12} /> Conflict</span>
                  </div>
                  <div className="conflict-versions">
                    <VersionPreview title="This device · local version" record={local} />
                    <VersionPreview title="Cloud · server version" record={server} />
                  </div>
                  <div className="conflict-meta muted-text mono">Base v{item.baseVersion} · Local v{item.localVersion} · Server v{item.serverVersion}</div>
                  {isNote && (
                    <div className="conflict-merge">
                      <label htmlFor={`merge-title-${item.id}`}>Merged title</label>
                      <input id={`merge-title-${item.id}`} className="input" value={mergedTitles[item.id] ?? ''} onChange={(event) => setMergedTitles((state) => ({ ...state, [item.id]: event.target.value }))} />
                      <label htmlFor={`merge-body-${item.id}`}>Merged Markdown body</label>
                      <textarea id={`merge-body-${item.id}`} className="input conflict-merge-body" value={mergedBodies[item.id] ?? ''} onChange={(event) => setMergedBodies((state) => ({ ...state, [item.id]: event.target.value }))} rows={6} />
                    </div>
                  )}
                  <div className="conflict-actions">
                    <button type="button" className="btn btn-sm btn-secondary" onClick={() => void resolve(item, 'keep-server')} disabled={busyId === item.id}>
                      <Server size={15} /> Use server
                    </button>
                    <button type="button" className="secondary-btn" onClick={() => void resolve(item, 'keep-local')} disabled={busyId === item.id}>
                      <Smartphone size={15} /> Keep local
                    </button>
                    {isNote && (
                      <button type="button" className="btn btn-sm btn-primary" onClick={() => void resolve(item, 'merged')} disabled={busyId === item.id || !(mergedTitles[item.id] ?? '').trim()}>
                        <GitMerge size={15} /> Merge note
                      </button>
                    )}
                  </div>
                  {busyId === item.id && <p className="muted-text">Saving resolution…</p>}
                </section>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
