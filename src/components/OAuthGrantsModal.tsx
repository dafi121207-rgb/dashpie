import { useEffect, useState } from 'react';
import { AppWindow, AlertTriangle, CheckCircle2, LoaderCircle, ShieldCheck, X } from 'lucide-react';
import type { McpClientAccess, OAuthGrant } from '../services/supabaseAuth';
import { useDialogFocus } from '../hooks/useDialogFocus';

function formatDate(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? 'Unknown date' : date.toLocaleString();
}

export function OAuthGrantsModal({
  open,
  onClose,
  onLoad,
  onLoadAccess,
  onSetAccess,
  onRevoke,
}: {
  open: boolean;
  onClose: () => void;
  onLoad: () => Promise<OAuthGrant[]>;
  onLoadAccess: () => Promise<McpClientAccess[]>;
  onSetAccess: (clientId: string, enabled: boolean) => Promise<void>;
  onRevoke: (clientId: string) => Promise<void>;
}) {
  const [grants, setGrants] = useState<OAuthGrant[]>([]);
  const [access, setAccess] = useState<McpClientAccess[]>([]);
  const [accessBusyId, setAccessBusyId] = useState<string | null>(null);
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
      const [nextGrants, nextAccess] = await Promise.all([onLoad(), onLoadAccess()]);
      setGrants(nextGrants);
      setAccess(nextAccess);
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
  }, [open, onLoad, onLoadAccess]);


  const toggleAccess = async (clientId: string, enabled: boolean) => {
    setAccessBusyId(clientId);
    setError(null);
    setNotice(null);
    try {
      await onSetAccess(clientId, enabled);
      setNotice(enabled
        ? 'Akses baca serta pembuatan/pembaruan task dan project MCP diaktifkan untuk aplikasi ini.'
        : 'Akses MCP aplikasi ini dinonaktifkan.');
      await refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Pengaturan akses MCP gagal disimpan.');
    } finally {
      setAccessBusyId(null);
    }
  };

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
              const clientAccess = access.find((item) => item.client_id === clientId);
              const writeEnabled = clientAccess?.write_enabled ?? false;
              return (
                <article className="device-card" key={clientId}>
                  <div className="device-card-main">
                    <div className="device-icon"><AppWindow size={19} /></div>
                    <div className="device-card-copy">
                      <strong>{name}</strong>
                      <span className="muted-text">Diberi akses: {formatDate(grant.granted_at)}</span>
                      <span className="muted-text">Scope: {grant.scopes?.length ? grant.scopes.join(', ') : 'Tidak tercantum'}</span>

                      <span className="muted-text mono">{clientId}</span>
                      <span className={writeEnabled ? 'pill-badge tone-lime' : 'pill-badge'}>
                        {writeEnabled ? 'MCP baca + task/project write aktif' : 'MCP write nonaktif'}
                      </span>
                    </div>
                  </div>
                  <div className="device-card-action">
                    <button
                      type="button"
                      className={writeEnabled ? 'btn btn-sm btn-secondary' : 'btn btn-sm btn-primary'}
                      onClick={() => void toggleAccess(clientId, !writeEnabled)}
                      disabled={accessBusyId === clientId}
                    >
                      {accessBusyId === clientId
                        ? 'Menyimpan…'
                        : writeEnabled ? 'Nonaktifkan MCP' : 'Aktifkan MCP baca + task/project write'}
                    </button>
                    {confirmingId === clientId ? (
                      <div className="device-confirm">
                        <span className="muted-text"><AlertTriangle size={13} /> Cabut akses aplikasi ini?</span>
                        <button type="button" className="btn btn-sm btn-primary" onClick={() => void revoke(grant)} disabled={busyId === clientId}>
                          {busyId === clientId ? 'Mencabut…' : 'Ya, cabut akses'}
                        </button>
                        <button type="button" className="btn btn-sm btn-secondary" onClick={() => setConfirmingId(null)} disabled={busyId === clientId}>Batal</button>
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
        <p className="muted-text device-safety-note">Aktifkan akses MCP hanya untuk aplikasi yang kamu percayai. Setelah aktif, aplikasi dapat membaca workspace serta membuat dan memperbarui task dan project. Penghapusan task maupun project tidak disediakan lewat MCP. Mencabut OAuth grant akan menghentikan akses aplikasi.</p>
      </div>
    </div>
  );
}
