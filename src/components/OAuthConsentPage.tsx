import { useEffect, useState } from 'react';
import { ArrowUpRight, CheckCircle2, CircleAlert, LoaderCircle, LockKeyhole, ShieldCheck, XCircle } from 'lucide-react';
import { dashpieAuth } from '../services/supabaseAuth';
import {
  getSafeOAuthRedirectUrl,
  isOAuthAuthorizationDetails,
  isSafeOAuthAuthorizationId,
  parseOAuthScopes,
  type OAuthAuthorizationDetails,
} from '../services/oauthConsent';

const scopeLabels: Record<string, string> = {
  openid: 'Identitas akun untuk proses login',
  email: 'Alamat email akun',
  profile: 'Informasi profil akun',
};

export function OAuthConsentPage() {
  const authorizationId = new URLSearchParams(window.location.search).get('authorization_id');
  const [details, setDetails] = useState<OAuthAuthorizationDetails | null>(null);
  const [loading, setLoading] = useState(true);
  const [decision, setDecision] = useState<'approve' | 'deny' | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;

    async function load() {
      if (!isSafeOAuthAuthorizationId(authorizationId)) {
        setError('Permintaan otorisasi tidak valid atau tidak memiliki authorization_id.');
        setLoading(false);
        return;
      }

      try {
        const response = await dashpieAuth.getOAuthAuthorizationDetails(authorizationId);
        if (!active) return;

        if (!isOAuthAuthorizationDetails(response)) {
          window.location.assign(getSafeOAuthRedirectUrl(response.redirect_url));
          return;
        }

        setDetails(response);
      } catch (cause) {
        if (active) setError(cause instanceof Error ? cause.message : 'Tidak dapat memuat permintaan OAuth.');
      } finally {
        if (active) setLoading(false);
      }
    }

    void load();
    return () => { active = false; };
  }, [authorizationId]);

  const handleDecision = async (next: 'approve' | 'deny') => {
    if (!authorizationId || decision) return;
    setDecision(next);
    setError(null);

    try {
      const result = next === 'approve'
        ? await dashpieAuth.approveOAuthAuthorization(authorizationId)
        : await dashpieAuth.denyOAuthAuthorization(authorizationId);
      window.location.assign(getSafeOAuthRedirectUrl(result.redirect_url));
    } catch (cause) {
      setDecision(null);
      setError(cause instanceof Error ? cause.message : 'Keputusan OAuth gagal diproses.');
    }
  };

  const scopes = parseOAuthScopes(details?.scope);

  return (
    <main className="auth-screen oauth-screen">
      <section className="auth-card oauth-card" aria-labelledby="oauth-title">
        <div className="auth-brand"><span className="auth-mark">D</span><span>DASHPIE</span></div>
        <p className="auth-eyebrow">SECURE CONNECTION</p>

        {loading ? (
          <div className="oauth-state" role="status"><LoaderCircle size={22} className="auth-spin" />Memeriksa permintaan akses…</div>
        ) : error && !details ? (
          <div className="oauth-state oauth-error-state" role="alert">
            <CircleAlert size={24} />
            <h1 id="oauth-title">Permintaan tidak dapat diverifikasi</h1>
            <p>{error}</p>
            <p className="oauth-footnote">Pastikan kamu membuka tautan otorisasi dari aplikasi yang tepercaya. Jangan bagikan URL ini kepada orang lain.</p>
          </div>
        ) : details ? (
          <>
            <div className="oauth-heading-icon"><ShieldCheck size={25} /></div>
            <h1 id="oauth-title">Izinkan akses?</h1>
            <p className="auth-copy">Aplikasi berikut meminta izin untuk terhubung ke workspace Dashpie kamu.</p>

            <div className="oauth-client">
              <div className="oauth-client-mark">{details.client.name.trim().charAt(0).toUpperCase() || 'A'}</div>
              <div className="oauth-client-copy">
                <strong>{details.client.name || 'Aplikasi pihak ketiga'}</strong>
                {details.client.uri && <a href={details.client.uri} target="_blank" rel="noreferrer">{details.client.uri}<ArrowUpRight size={12} /></a>}
              </div>
            </div>

            <div className="oauth-detail-list">
              <div><span>Akun Dashpie</span><strong>{details.user.email}</strong></div>
              <div><span>Redirect URI</span><code>{details.redirect_uri}</code></div>
            </div>

            <div className="oauth-scopes">
              <h2>Informasi yang diminta</h2>
              {scopes.length ? (
                <ul>{scopes.map((scope) => <li key={scope}><CheckCircle2 size={15} /><span>{scopeLabels[scope] ?? scope}<small>{scopeLabels[scope] ? scope : 'Izin OAuth yang diminta aplikasi'}</small></span></li>)}</ul>
              ) : <p className="oauth-footnote">Tidak ada scope tambahan yang diminta.</p>}
            </div>

            <div className="oauth-warning"><LockKeyhole size={16} /><p>Berikan izin hanya jika kamu mengenali aplikasi ini dan memahami informasi yang diminta. Kamu dapat menolak permintaan ini.</p></div>
            {error && <p className="auth-error" role="alert">{error}</p>}
            <div className="oauth-actions">
              <button className="oauth-deny" type="button" onClick={() => void handleDecision('deny')} disabled={decision !== null}>
                <XCircle size={16} /> {decision === 'deny' ? 'Menolak…' : 'Tolak'}
              </button>
              <button className="auth-submit" type="button" onClick={() => void handleDecision('approve')} disabled={decision !== null}>
                {decision === 'approve' ? <LoaderCircle size={16} className="auth-spin" /> : <CheckCircle2 size={16} />}
                {decision === 'approve' ? 'Menyetujui…' : 'Izinkan akses'}
              </button>
            </div>
          </>
        ) : null}
        <p className="auth-footnote"><LockKeyhole size={14} /> Otorisasi dikelola oleh Supabase Auth · Dashpie</p>
      </section>
    </main>
  );
}
