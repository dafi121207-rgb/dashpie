const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL?.replace(/\/$/, '');
const SUPABASE_KEY = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;
const SESSION_KEY = 'dashpie.auth.session.v1';

export interface DashpieUser {
  id: string;
  email: string | undefined;
}

export interface DashpieSession {
  access_token: string;
  refresh_token: string;
  expires_at: number;
  user: DashpieUser;
}

interface AuthResponse {
  access_token: string;
  refresh_token: string;
  expires_in: number;
  user: DashpieUser;
}

class AuthRequestError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
    this.name = 'AuthRequestError';
  }
}

function isInvalidSessionError(error: unknown): boolean {
  return error instanceof AuthRequestError && [400, 401, 403].includes(error.status);
}

function assertConfigured(): void {
  if (!SUPABASE_URL || !SUPABASE_KEY) {
    throw new Error('Supabase belum dikonfigurasi. Isi VITE_SUPABASE_URL dan VITE_SUPABASE_PUBLISHABLE_KEY di environment lokal.');
  }
}

function saveSession(session: DashpieSession | null): void {
  if (session) localStorage.setItem(SESSION_KEY, JSON.stringify(session));
  else localStorage.removeItem(SESSION_KEY);
}

function readSession(): DashpieSession | null {
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const value = JSON.parse(raw) as DashpieSession;
    if (!value.access_token || !value.refresh_token || !value.user?.id) return null;
    return value;
  } catch {
    saveSession(null);
    return null;
  }
}

async function authRequest<T>(path: string, body?: unknown, accessToken?: string): Promise<T> {
  assertConfigured();
  const response = await fetch(`${SUPABASE_URL}/auth/v1/${path}`, {
    method: body === undefined ? 'GET' : 'POST',
    headers: {
      apikey: SUPABASE_KEY!,
      'Content-Type': 'application/json',
      ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });

  const payload = (await response.json().catch(() => ({}))) as {
    message?: string;
    msg?: string;
    error_description?: string;
    error?: string;
  };

  if (!response.ok) {
    throw new AuthRequestError(payload.msg ?? payload.message ?? payload.error_description ?? payload.error ?? `Supabase Auth gagal (${response.status}).`, response.status);
  }
  return payload as T;
}

function toSession(payload: AuthResponse): DashpieSession {
  return {
    access_token: payload.access_token,
    refresh_token: payload.refresh_token,
    expires_at: Math.floor(Date.now() / 1000) + payload.expires_in,
    user: payload.user,
  };
}

export const dashpieAuth = {
  isConfigured(): boolean {
    return Boolean(SUPABASE_URL && SUPABASE_KEY);
  },

  async signIn(email: string, password: string): Promise<DashpieSession> {
    const payload = await authRequest<AuthResponse>('token?grant_type=password', {
      email: email.trim(),
      password,
    });
    const session = toSession(payload);
    saveSession(session);
    return session;
  },

  async restoreSession(): Promise<DashpieSession | null> {
    let session = readSession();
    if (!session) return null;
    // A previously authenticated device keeps local access during outages, even when
    // the browser reports online but the Supabase endpoint cannot be reached.
    if (!navigator.onLine) return session;

    if (session.expires_at <= Math.floor(Date.now() / 1000) + 60) {
      try {
        const refreshed = await authRequest<AuthResponse>('token?grant_type=refresh_token', {
          refresh_token: session.refresh_token,
        });
        session = toSession(refreshed);
        saveSession(session);
      } catch (error) {
        if (isInvalidSessionError(error)) {
          saveSession(null);
          return null;
        }
        return session;
      }
    }

    try {
      const user = await authRequest<DashpieUser>('user', undefined, session.access_token);
      session.user = user;
      saveSession(session);
      return session;
    } catch (error) {
      if (isInvalidSessionError(error)) {
        saveSession(null);
        return null;
      }
      return session;
    }
  },

  async signOut(): Promise<void> {
    const session = readSession();
    if (session && SUPABASE_URL && SUPABASE_KEY) {
      await fetch(`${SUPABASE_URL}/auth/v1/logout`, {
        method: 'POST',
        headers: {
          apikey: SUPABASE_KEY,
          Authorization: `Bearer ${session.access_token}`,
        },
      });
    }
    saveSession(null);
  },

  getStoredSession: readSession,
};
