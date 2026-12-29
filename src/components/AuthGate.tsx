import { useCallback, useEffect, useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import { LogIn, LogOut, LockKeyhole, RefreshCw } from 'lucide-react';
import { dashpieAuth, type DashpieSession } from '../services/supabaseAuth';

interface AuthGateProps {
  children: ReactNode;
}

export function AuthGate({ children }: AuthGateProps) {
  const [session, setSession] = useState<DashpieSession | null>(null);
  const [checking, setChecking] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);

  const restore = useCallback(async () => {
    setChecking(true);
    try {
      setSession(await dashpieAuth.restoreSession());
      setError(null);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Tidak dapat memeriksa sesi.');
    } finally {
      setChecking(false);
    }
  }, []);

  useEffect(() => {
    if (!dashpieAuth.isConfigured()) {
      setChecking(false);
      return;
    }
    void restore();
    const onStorage = (event: StorageEvent) => {
      if (event.key?.startsWith('dashpie.auth.session')) void restore();
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, [restore]);

  const handleSignIn = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      const next = await dashpieAuth.signIn(email, password);
      setSession(next);
      setPassword('');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Login gagal. Periksa email dan password.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSignOut = async () => {
    setSubmitting(true);
    try {
      await dashpieAuth.signOut();
      setSession(null);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Logout gagal.');
    } finally {
      setSubmitting(false);
    }
  };

  // Keep the local-first workspace usable when deployment environment variables are absent.
  // The app remains local-only until the owner configures Supabase for that deployment.
  if (!dashpieAuth.isConfigured()) return <>{children}</>;

  if (checking) {
    return (
      <main className="auth-screen" aria-live="polite">
        <div className="auth-card auth-loading"><RefreshCw size={22} className="auth-spin" /><span>Memeriksa sesi Dashpie…</span></div>
      </main>
    );
  }

  if (!session) {
    return (
      <main className="auth-screen">
        <section className="auth-card" aria-labelledby="auth-title">
          <div className="auth-brand"><span className="auth-mark">D</span><span>DASHPIE</span></div>
          <p className="auth-eyebrow">PERSONAL WORKSPACE</p>
          <h1 id="auth-title">Welcome back.</h1>
          <p className="auth-copy">Masuk ke workspace pribadi kamu. Data lokal tetap tersimpan di perangkat ini.</p>
          <form className="auth-form" onSubmit={handleSignIn}>
            <label htmlFor="dashpie-email">Email</label>
            <input id="dashpie-email" type="email" autoComplete="username" value={email} onChange={(event) => setEmail(event.target.value)} required />
            <label htmlFor="dashpie-password">Password</label>
            <input id="dashpie-password" type="password" autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} required />
            {error && <p className="auth-error" role="alert">{error}</p>}
            <button className="auth-submit" type="submit" disabled={submitting || !email.trim() || !password}>
              <LogIn size={17} /> {submitting ? 'Signing in…' : 'Sign in'}
            </button>
          </form>
          <p className="auth-footnote"><LockKeyhole size={14} /> Akses privat · Pendaftaran publik tidak tersedia</p>
        </section>
      </main>
    );
  }

  return (
    <>
      <div className="auth-session-bar">
        <span title={session.user.email}>{session.user.email ?? 'Owner session'}</span>
        <button type="button" onClick={() => void handleSignOut()} disabled={submitting} aria-label="Sign out">
          <LogOut size={15} /> {submitting ? 'Signing out…' : 'Sign out'}
        </button>
      </div>
      {children}
    </>
  );
}
