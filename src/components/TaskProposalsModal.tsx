import { useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, Clock3, RefreshCw, ShieldCheck, X } from 'lucide-react';
import { useDialogFocus } from '../hooks/useDialogFocus';
import type { TaskProposal, TaskProposalDecision, TaskProposalStatus } from '../services/taskProposals';

function formatDate(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? 'Tanggal tidak valid' : date.toLocaleString();
}

function statusLabel(status: TaskProposalStatus): string {
  const labels: Record<TaskProposalStatus, string> = {
    pending: 'Menunggu',
    applied: 'Diterapkan',
    rejected: 'Ditolak',
    expired: 'Kedaluwarsa',
    conflict: 'Konflik',
    failed: 'Gagal',
  };
  return labels[status];
}

function formatFieldValue(value: unknown): string {
  if (value === null) return '—';
  if (typeof value === 'boolean' || typeof value === 'number') return String(value);
  if (typeof value === 'string') return value || '—';
  return JSON.stringify(value) ?? String(value);
}

export function TaskProposalsModal({
  open,
  onClose,
  onLoad,
  onDecide,
  deviceId,
}: {
  open: boolean;
  onClose: () => void;
  onLoad: () => Promise<TaskProposal[]>;
  onDecide: (id: string, decision: 'approve' | 'reject', deviceId: string, operation: TaskProposal['operation']) => Promise<TaskProposalDecision>;
  deviceId: string;
}) {
  const [proposals, setProposals] = useState<TaskProposal[]>([]);
  const [loading, setLoading] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirming, setConfirming] = useState<{ id: string; decision: 'approve' | 'reject' } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const dialogRef = useDialogFocus<HTMLDivElement>(open);

  const refresh = async () => {
    setLoading(true);
    setError(null);
    try {
      setProposals(await onLoad());
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Proposal tidak dapat dimuat.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (open) {
      setNotice(null);
      setConfirming(null);
      void refresh();
    }
  }, [open, onLoad]);

  const decide = async (proposal: TaskProposal, decision: 'approve' | 'reject') => {
    setBusyId(proposal.id);
    setError(null);
    setNotice(null);
    try {
      const result = await onDecide(proposal.id, decision, deviceId, proposal.operation);
      setConfirming(null);
      const messages: Record<TaskProposalStatus, string> = {
        pending: 'Proposal masih menunggu keputusan.',
        applied: 'Proposal disetujui dan perubahan sudah diterapkan.',
        rejected: 'Proposal ditolak. Perubahan tidak diterapkan.',
        expired: 'Proposal sudah kedaluwarsa dan tidak diterapkan.',
        conflict: 'Proposal menjadi konflik karena data target sudah berubah.',
        failed: 'Proposal gagal diterapkan. Tidak ada perubahan yang dinyatakan berhasil.',
      };
      setNotice(messages[result.status]);
      await refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Keputusan proposal gagal diproses.');
    } finally {
      setBusyId(null);
    }
  };

  if (!open) return null;

  const pending = proposals.filter((proposal) => proposal.status === 'pending');
  const history = proposals.filter((proposal) => proposal.status !== 'pending');

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="task-proposals-title">
      <div ref={dialogRef} className="modal-panel modal-lg device-modal task-proposals-modal" tabIndex={-1}>
        <div className="modal-header">
          <div>
            <h2 id="task-proposals-title" className="modal-title">MCP PROPOSALS</h2>
            <p className="muted-text">Tinjau perubahan task dan project dari aplikasi terotorisasi. Tidak ada perubahan sebelum kamu menyetujuinya.</p>
          </div>
          <div className="proposal-header-actions">
            <button type="button" className="icon-btn" onClick={() => void refresh()} disabled={loading} aria-label="Muat ulang proposal" title="Muat ulang">
              <RefreshCw size={17} className={loading ? 'auth-spin' : ''} />
            </button>
            <button type="button" className="icon-btn" onClick={onClose} aria-label="Tutup proposal"><X size={20} /></button>
          </div>
        </div>

        {error && (/could not find the function|schema cache|PGRST202/i.test(error) ? (
          <div className="proposal-backend-unavailable" role="status">
            <AlertTriangle size={19} aria-hidden="true" />
            <div>
              <strong>Backend proposal belum diaktifkan</strong>
              <p>Antarmuka peninjauan sudah tersedia, tetapi fungsi database MCP belum terpasang pada project Supabase. Proposal tidak dapat dimuat dan tidak ada perubahan task atau project yang diterapkan.</p>
              <small>Aktivasi backend memerlukan rollout database terpisah setelah pemeriksaan backup, migrasi, dan keamanan selesai.</small>
            </div>
          </div>
        ) : <p className="form-error" role="alert">{error}</p>)}
        {notice && <p className="form-success" role="status"><CheckCircle2 size={15} /> {notice}</p>}

        {loading ? (
          <p className="muted-text"><RefreshCw size={14} className="auth-spin" /> Memuat proposal…</p>
        ) : error && /could not find the function|schema cache|PGRST202/i.test(error) ? null : (
          <>
            <section className="proposal-section" aria-labelledby="pending-proposals-heading">
              <div className="proposal-section-heading">
                <h3 id="pending-proposals-heading">Perlu ditinjau</h3>
                <span className="pill-badge tone-orange">{pending.length} pending</span>
              </div>
              {pending.length === 0 ? (
                <div className="sync-summary-box">
                  <ShieldCheck size={20} className="lime-text" />
                  <div><strong>Tidak ada proposal yang menunggu</strong><p className="muted-text">Proposal baru dari MCP akan muncul di sini.</p></div>
                </div>
              ) : (
                <div className="proposal-list">
                  {pending.map((proposal) => {
                    const isProject = proposal.operation.startsWith('project.');
                    const isCreate = proposal.operation.endsWith('.create');
                    const action = isProject ? (isCreate ? 'Buat project' : 'Perbarui project') : (isCreate ? 'Buat task' : 'Perbarui task');
                    const titleValue = proposal.payload_json[isProject ? 'name' : 'title'];
                    const title = typeof titleValue === 'string' ? titleValue : (isProject ? 'Project tanpa nama' : 'Task tanpa judul');
                    const confirmation = confirming?.id === proposal.id ? confirming.decision : null;
                    return (
                      <article className="proposal-card" key={proposal.id}>
                        <div className="proposal-card-top">
                          <div>
                            <span className="eyebrow mono">{proposal.operation}</span>
                            <h4>{action}: {title}</h4>
                          </div>
                          <span className="pill-badge tone-orange">Menunggu</span>
                        </div>

                        <dl className="proposal-fields">
                          {Object.entries(proposal.payload_json).map(([key, value]) => (
                            <div key={key}>
                              <dt>{key}</dt>
                              <dd>{formatFieldValue(value)}</dd>
                            </div>
                          ))}
                        </dl>

                        {(proposal.operation === 'task.update' || proposal.operation === 'project.update') && (
                          <p className="muted-text mono">{isProject ? 'Project' : 'Task'} {proposal.entity_id} · base version {proposal.base_version}</p>
                        )}
                        <p className="muted-text">Dari client <span className="mono">{proposal.oauth_client_id}</span></p>
                        <p className="proposal-expiry"><Clock3 size={13} /> Dibuat {formatDate(proposal.created_at)} · Kedaluwarsa {formatDate(proposal.expires_at)}</p>

                        {confirmation ? (
                          <div className="proposal-confirm">
                            <span className="muted-text">
                              <AlertTriangle size={14} />
                              {confirmation === 'approve' ? 'Setujui persis perubahan yang ditampilkan?' : 'Tolak proposal ini?'}
                            </span>
                            <button
                              type="button"
                              className={confirmation === 'approve' ? 'btn btn-sm btn-primary' : 'btn btn-sm btn-danger'}
                              onClick={() => void decide(proposal, confirmation)}
                              disabled={busyId === proposal.id}
                            >
                              {busyId === proposal.id ? 'Memproses…' : confirmation === 'approve' ? 'Konfirmasi setujui' : 'Konfirmasi tolak'}
                            </button>
                            <button type="button" className="btn btn-sm btn-secondary" onClick={() => setConfirming(null)} disabled={busyId === proposal.id}>Batal</button>
                          </div>
                        ) : (
                          <div className="proposal-actions">
                            <button type="button" className="btn btn-sm btn-primary" onClick={() => setConfirming({ id: proposal.id, decision: 'approve' })}>Tinjau & setujui</button>
                            <button type="button" className="btn btn-sm btn-secondary" onClick={() => setConfirming({ id: proposal.id, decision: 'reject' })}>Tolak</button>
                          </div>
                        )}
                      </article>
                    );
                  })}
                </div>
              )}
            </section>

            {history.length > 0 && (
              <section className="proposal-section" aria-labelledby="proposal-history-heading">
                <div className="proposal-section-heading"><h3 id="proposal-history-heading">Riwayat keputusan</h3></div>
                <div className="proposal-history">
                  {history.map((proposal) => (
                    <article className="proposal-history-row" key={proposal.id}>
                      <div>
                        <strong>{proposal.operation === 'task.create' ? 'Buat task' : proposal.operation === 'task.update' ? 'Perbarui task' : proposal.operation === 'project.create' ? 'Buat project' : 'Perbarui project'}</strong>
                        <span className="muted-text">{typeof proposal.payload_json.title === 'string' ? proposal.payload_json.title : typeof proposal.payload_json.name === 'string' ? proposal.payload_json.name : proposal.result_entity_id ?? proposal.entity_id ?? proposal.id}</span>
                        <span className="muted-text">{formatDate(proposal.created_at)}</span>
                      </div>
                      <span className={proposal.status === 'applied' ? 'pill-badge tone-lime' : proposal.status === 'conflict' || proposal.status === 'failed' ? 'pill-badge tone-orange' : 'pill-badge'}>{statusLabel(proposal.status)}</span>
                    </article>
                  ))}
                </div>
              </section>
            )}
          </>
        )}
        <p className="muted-text device-safety-note">Persetujuan dilakukan dengan sesi owner Dashpie, dicek ulang terhadap versi terbaru, dan dicatat sebagai metadata audit. Proposal tidak bisa disetujui lewat MCP.</p>
      </div>
    </div>
  );
}
