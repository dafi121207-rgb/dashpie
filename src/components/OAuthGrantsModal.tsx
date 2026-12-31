import { useEffect, useState } from 'react';
import { AppWindow, AlertTriangle, CheckCircle2, LoaderCircle, ShieldCheck, X } from 'lucide-react';
import type { OAuthGrant } from '../services/supabaseAuth';
import { useDialogFocus } from '../hooks/useDialogFocus';

function formatDate(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? 'Unknown date' : date.toLocaleString();
}

export function OAuthGrantsModal({
  open,
  onClose,
  onLoad,
  onRevoke,
}: {
  open: boolean;
  onClose: () => void;
  onLoad: () => Promise<OAuthGrant[]>;
  onRevoke: (clientId: string) => Promise<void>;
}) {
  const [grants, setGrants] = useState<OAuthGrant[]>([]);
  const [loading, setLoading] = useState(false);
  const [confirmingId, setConfirmingId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const dialogRef = useDialogFocus<HTMLDivElement>(open);

  const refresh = async () => {
    setLoading(true);
    setError(null);
    try {
      setGrants(await onLoad());
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Tidak dapat memuat aplikasi yang diberi akses.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (open) {
      setNotice(null);
      void refresh();
    }
  }, [open, onLoad]);

  const revoke = async (grant: OAuthGrant) => {
    const clientId = grant.client.id;
    setBusyId(clientId);
    setError(null);
    setNotice(null);
    try {
      await onRevoke(clientId);
      setConfirmingId(null);
      setNotice('Akses aplikasi berhasil dicabut. Refresh token untuk grant ini telah dinonaktifkan oleh Supabase Auth.');
      await refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Pencabutan akses gagal.');
    } finally {
      setBusyId(null);
    }
  };

  if (!open) return null;

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="oauth-grants-title">
      <div ref={dialogRef} className="modal-panel modal-lg device-modal" tabIndex={-1}>
        <div className="modal-header">
          <div>
            <h2 id="oauth-grants-title" className="modal-title">AUTHORIZED APPLICATIONS</h2>
            <p className="muted-text">Aplikasi yang pernah kamu izinkan mengakses akun Dashpie.</p>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Tutup pengelolaan aplikasi"><X size={20} /></button>
        </div>

        {error && <p className="form-error" role="alert">{error}</p>}
        {notice && <p className="form-success" role="status"><CheckCircle2 size={15} /> {notice}</p>}
        {loading ? (
          <p className="muted-text"><LoaderCircle size={15} className="auth-spin" /> Memuat aplikasi…</p>
        ) : grants.length === 0 ? (
          <div className="sync-summary-box">
            <ShieldCheck size={20} />
            <div><strong>Tidak ada aplikasi yang diotorisasi</strong><p className="muted-text">Belum ada OAuth grant aktif untuk akun ini.</p></div>
          </div>
        ) : (
          <div className="device-list">
            {grants.map((grant) => {
              const clientId = grant.client.id;
              const name = grant.client.name || 'Aplikasi OAuth';
              return (
                <article className="device-card" key={clientId}>
                  <div className="device-card-main">
                    <div className="device-icon"><AppWindow size={19} /></div>
                    <div className="device-card-copy">
                      <strong>{name}</strong>
                      <span className="muted-text">Diberi akses: {formatDate(grant.granted_at)}</span>
                      <span className="muted-text">Scope: {grant.scopes?.length ? grant.scopes.join(', ') : 'Tidak tercantum'}</span>
                      <span className="muted-text mono">{clientId}</span>
                    </div>
                  </div>
                  <div className="device-card-action">
                    {confirmingId === clientId ? (
                      <div className="device-confirm">
                        <span className="muted-text"><AlertTriangle size={13} /> Cabut akses aplikasi ini?</span>
                        <button type="button" className="btn btn-sm btn-primary" onClick={() => void revoke(grant)} disabled={busyId === clientId}>
                          {busyId === grant.client_id ? 'Mencabut…' : 'Ya, cabut akses'}
                        </button>
                        <button type="button" className="btn btn-sm btn-secondary" onClick={() => setConfirmingId(null)} disabled={busyId === grant.client_id}>Batal</button>
                      </div>
                    ) : (
                      <button type="button" className="btn btn-sm btn-secondary" onClick={() => setConfirmingId(clientId)}>Cabut akses</button>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )}
        <p className="muted-text device-safety-note">Pencabutan dilakukan melalui sesi akun Dashpie yang sedang masuk. Supabase Auth menghapus sesi OAuth aktif dan membatalkan refresh token grant tersebut.</p>
      </div>
    </div>
  );
}
