import { useRef, useState, type ChangeEvent } from 'react';
import { Download, Upload, AlertTriangle, CheckCircle2, X } from 'lucide-react';
import type { ParsedBackupResult } from '../domain/backup';
import type { DashpieBackupV2 } from '../domain/types';
import { useDialogFocus } from '../hooks/useDialogFocus';
import { isAndroidNativeShell } from '../platform/android';

export function BackupModal({
  open,
  onClose,
  onExport,
  onParse,
  onImport,
}: {
  open: boolean;
  onClose: () => void;
  onExport: () => Promise<DashpieBackupV2>;
  onParse: (rawJson: string) => ParsedBackupResult;
  onImport: (backup: DashpieBackupV2, mode: 'merge' | 'replace') => Promise<void>;
}) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [preview, setPreview] = useState<ParsedBackupResult | null>(null);
  const [mode, setMode] = useState<'merge' | 'replace'>('merge');
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const dialogRef = useDialogFocus<HTMLDivElement>(open);

  if (!open) return null;

  const handleExport = async () => {
    setError(null);
    setStatusMessage(null);
    setBusy(true);
    try {
      const payload = await onExport();
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      const stamp = new Date().toISOString().slice(0, 10);
      a.href = url;
      a.download = `dashpie-backup-${stamp}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      setStatusMessage(`Exported backup (v2) with ${payload.projects.length} projects, ${payload.tasks.length} tasks, and ${payload.notes.length} notes.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to export backup.');
    } finally {
      setBusy(false);
    }
  };

  const handleFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    setError(null);
    setStatusMessage(null);
    setPreview(null);
    if (!file) return;
    try {
      const raw = await file.text();
      const parsed = onParse(raw);
      setPreview(parsed);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not read backup file.');
    } finally {
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const handleConfirmImport = async () => {
    if (!preview) return;
    setBusy(true);
    setError(null);
    try {
      await onImport(preview.backup, mode);
      setStatusMessage(
        `Restored backup (${mode === 'merge' ? 'merged with existing records' : 'replaced local data'}).`,
      );
      setPreview(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to import backup.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="backup-title">
      <div ref={dialogRef} className="modal-panel" tabIndex={-1}>
        <div className="modal-header">
          <div>
            <h2 id="backup-title" className="modal-title">
              BACKUP &amp; RESTORE
            </h2>
            <p className="muted-text">Backups are plaintext JSON files. Store them privately.</p>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close backup modal">
            <X size={20} aria-hidden="true" />
          </button>
        </div>

        {isAndroidNativeShell() && (
          <div className="backup-transfer-note" role="note">
            <strong>Transfer data from the PWA safely</strong>
            <p>
              PWA and Android keep separate local databases. The recommended route is to finish Sync on the PWA,
              then sign in here with the same owner account so Dashpie can pull the cloud workspace.
            </p>
            <p>
              JSON restore copies records only into this device. It does not include your login session and does
              not enqueue restored records for cloud sync. Keep the PWA copy until you have verified the Android workspace.
            </p>
          </div>
        )}

        <section className="modal-section">
          <h3 className="section-label">Export local workspace</h3>
          <p className="muted-text">
            Downloads Dashpie backup format v2 containing dashboards, widgets, projects, tasks, and notes.
          </p>
          <button type="button" className="btn btn-primary" onClick={() => void handleExport()} disabled={busy}>
            <Download size={16} aria-hidden="true" />
            Export JSON backup
          </button>
        </section>

        <section className="modal-section">
          <h3 className="section-label">Import backup (v1 or v2)</h3>
          <label htmlFor="backup-file-input" className="field-label">
            Choose a Dashpie `.json` file
          </label>
          <input
            ref={fileRef}
            id="backup-file-input"
            type="file"
            accept="application/json,.json"
            className="input"
            onChange={(e) => void handleFileChange(e)}
          />

          {preview && (
            <div className="backup-preview">
              <div className="backup-preview-head">
                <span className="pill-badge tone-lime">Source v{preview.sourceVersion}</span>
                {preview.exportedAt && (
                  <span className="mono muted-text">{preview.exportedAt.slice(0, 10)}</span>
                )}
              </div>
              <p className="mono backup-counts">
                {preview.summary.dashboards} dashboards · {preview.summary.widgets} widgets ·{' '}
                {preview.summary.projects} projects · {preview.summary.tasks} tasks ·{' '}
                {preview.summary.notes} notes
              </p>

              {preview.warnings.length > 0 && (
                <ul className="backup-warnings">
                  {preview.warnings.map((w, i) => (
                    <li key={i}>
                      <AlertTriangle size={14} aria-hidden="true" /> {w}
                    </li>
                  ))}
                </ul>
              )}

              <div className="field">
                <span className="field-label">Import mode</span>
                <div className="filter-pills">
                  <button
                    type="button"
                    className={`filter-pill ${mode === 'merge' ? 'is-active' : ''}`}
                    onClick={() => setMode('merge')}
                    aria-pressed={mode === 'merge'}
                  >
                    Merge (keep existing)
                  </button>
                  <button
                    type="button"
                    className={`filter-pill ${mode === 'replace' ? 'is-active' : ''}`}
                    onClick={() => setMode('replace')}
                    aria-pressed={mode === 'replace'}
                  >
                    Replace all local data
                  </button>
                </div>
              </div>

              <div className="form-actions">
                <button type="button" className="btn btn-secondary" onClick={() => setPreview(null)}>
                  Cancel
                </button>
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={busy}
                  onClick={() => void handleConfirmImport()}
                >
                  <Upload size={16} aria-hidden="true" />
                  Confirm restore
                </button>
              </div>
            </div>
          )}
        </section>

        {error && (
          <p className="form-error" role="alert">
            <AlertTriangle size={15} aria-hidden="true" /> {error}
          </p>
        )}

        {statusMessage && (
          <p className="status-success" role="status" aria-live="polite">
            <CheckCircle2 size={15} aria-hidden="true" /> {statusMessage}
          </p>
        )}
      </div>
    </div>
  );
}
