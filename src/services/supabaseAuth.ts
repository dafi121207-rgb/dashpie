import { SecureStorage } from '@aparajita/capacitor-secure-storage';
import { isAndroidNativeShell } from '../platform/android';
import { createSessionPersistence } from './sessionPersistence';
import { isSafeOAuthAuthorizationId, type OAuthAuthorizationResponse } from './oauthConsent';

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL?.replace(/\/$/, '');
const SUPABASE_KEY = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;
const SESSION_KEY = 'dashpie.auth.session.v1';
const SECURE_SESSION_KEY = 'owner-session';
const SECURE_STORAGE_PREFIX = 'dashpie-session-v1-';

let securePrefixReady: Promise<void> | null = null;
function ensureSecurePrefix(): Promise<void> {
  securePrefixReady ??= SecureStorage.setKeyPrefix(SECURE_STORAGE_PREFIX);
  return securePrefixReady;
}

const sessionPersistence = createSessionPersistence({
  native: isAndroidNativeShell(),
  secure: {
    async getItem(key) {
      await ensureSecurePrefix();
      return SecureStorage.getItem(key);
    },
    async setItem(key, value) {
      await ensureSecurePrefix();
      await SecureStorage.setItem(key, value);
    },
    async removeItem(key) {
      await ensureSecurePrefix();
      await SecureStorage.removeItem(key);
    },
  },
  legacy: {
    getItem: (key) => localStorage.getItem(key),
    setItem: (key, value) => localStorage.setItem(key, value),
    removeItem: (key) => localStorage.removeItem(key),
  },
  secureKey: SECURE_SESSION_KEY,
  legacyKey: SESSION_KEY,
});

export interface OAuthGrant {
  client: { id: string; name: string; uri?: string; logo_uri?: string };
  scopes: string[];
  granted_at: string;
}

export interface McpClientAccess {
  client_id: string;
  name: string;
  scopes: string;
  granted_at: string;
  read_enabled: boolean;
  write_enabled: boolean;
}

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

async function saveSession(session: DashpieSession | null): Promise<void> {
  if (session) await sessionPersistence.write(JSON.stringify(session));
  else await sessionPersistence.remove();
}

async function readSession(): Promise<DashpieSession | null> {
  const raw = await sessionPersistence.read();
  if (!raw) return null;

  try {
    const value = JSON.parse(raw) as Partial<DashpieSession>;
    if (
      typeof value.access_token !== 'string' ||
      typeof value.refresh_token !== 'string' ||
      typeof value.expires_at !== 'number' ||
      typeof value.user?.id !== 'string'
    ) {
      await sessionPersistence.remove();
      return null;
    }
    return value as DashpieSession;
  } catch {
    await sessionPersistence.remove();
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

  async listOAuthGrants(): Promise<OAuthGrant[]> {
    const session = await this.restoreSession();
    if (!session) throw new Error('Sesi Dashpie tidak ditemukan. Silakan masuk kembali.');
    const response = await fetch(`${SUPABASE_URL}/auth/v1/user/oauth/grants`, {
      method: 'GET',
      headers: { apikey: SUPABASE_KEY!, Authorization: `Bearer ${session.access_token}` },
    });
    const payload = await response.json().catch(() => ({})) as OAuthGrant[] | { message?: string; msg?: string };
    if (!response.ok) {
      const errorPayload = payload as { message?: string; msg?: string };
      throw new AuthRequestError(errorPayload.msg ?? errorPayload.message ?? `Gagal memuat OAuth grants (${response.status}).`, response.status);
    }
    return Array.isArray(payload) ? payload : [];
  },

  async listMcpClientAccess(): Promise<McpClientAccess[]> {
    assertConfigured();
    const session = await this.restoreSession();
    if (!session) throw new Error('Sesi Dashpie tidak ditemukan. Silakan masuk kembali.');
    const response = await fetch(`${SUPABASE_URL}/rest/v1/rpc/dashpie_list_mcp_client_access`, {
      method: 'POST',
      headers: {
        apikey: SUPABASE_KEY!,
        Authorization: `Bearer ${session.access_token}`,
        'Content-Type': 'application/json',
      },
      body: '{}',
    });
    const payload = await response.json().catch(() => null) as McpClientAccess[] | { message?: string; details?: string } | null;
    if (!response.ok || !Array.isArray(payload)) {
      const message = payload && !Array.isArray(payload) ? payload.message : undefined;
      throw new AuthRequestError(message ?? `Gagal memuat izin MCP (${response.status}).`, response.status);
    }
    return payload;
  },

  async setMcpClientAccess(clientId: string, enabled: boolean): Promise<void> {
    assertConfigured();
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(clientId)) {
      throw new Error('OAuth client ID tidak valid.');
    }
    const session = await this.restoreSession();
    if (!session) throw new Error('Sesi Dashpie tidak ditemukan. Silakan masuk kembali.');
    const response = await fetch(`${SUPABASE_URL}/rest/v1/rpc/dashpie_set_mcp_client_access`, {
      method: 'POST',
      headers: {
        apikey: SUPABASE_KEY!,
        Authorization: `Bearer ${session.access_token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ p_client_id: clientId, p_enabled: enabled }),
    });
    const payload = await response.json().catch(() => ({})) as { message?: string };
    if (!response.ok) {
      throw new AuthRequestError(payload.message ?? `Gagal mengubah izin MCP (${response.status}).`, response.status);
    }
  },

  async revokeOAuthGrant(clientId: string): Promise<void> {
    if (!/^[A-Za-z0-9_-]{1,200}$/.test(clientId)) throw new Error('OAuth client ID tidak valid.');
    const session = await this.restoreSession();
    if (!session) throw new Error('Sesi Dashpie tidak ditemukan. Silakan masuk kembali.');
    const response = await fetch(`${SUPABASE_URL}/auth/v1/user/oauth/grants?client_id=${encodeURIComponent(clientId)}`, {
      method: 'DELETE',
      headers: { apikey: SUPABASE_KEY!, Authorization: `Bearer ${session.access_token}` },
    });
    if (!response.ok) {
      const payload = await response.json().catch(() => ({})) as { message?: string; msg?: string };
      throw new AuthRequestError(payload.msg ?? payload.message ?? `Gagal mencabut OAuth grant (${response.status}).`, response.status);
    }
  },

  async getOAuthAuthorizationDetails(authorizationId: string): Promise<OAuthAuthorizationResponse> {
    if (!isSafeOAuthAuthorizationId(authorizationId)) {
      throw new Error('ID otorisasi tidak valid.');
    }
    const session = await this.restoreSession();
    if (!session) throw new Error('Sesi Dashpie tidak ditemukan. Silakan masuk kembali.');
    const details = await authRequest<OAuthAuthorizationResponse>(
      `oauth/authorizations/${encodeURIComponent(authorizationId)}`,
      undefined,
      session.access_token,
    );
    if ('authorization_id' in details && details.user.id !== session.user.id) {
      throw new Error('Permintaan OAuth ini tidak ditujukan untuk akun Dashpie yang sedang masuk.');
    }
    return details;
  },

  async approveOAuthAuthorization(authorizationId: string): Promise<{ redirect_url: string }> {
    return this.submitOAuthDecision(authorizationId, 'approve');
  },

  async denyOAuthAuthorization(authorizationId: string): Promise<{ redirect_url: string }> {
    return this.submitOAuthDecision(authorizationId, 'deny');
  },

  async submitOAuthDecision(authorizationId: string, action: 'approve' | 'deny'): Promise<{ redirect_url: string }> {
    if (!isSafeOAuthAuthorizationId(authorizationId)) {
      throw new Error('ID otorisasi tidak valid.');
    }
    const session = await this.restoreSession();
    if (!session) throw new Error('Sesi Dashpie tidak ditemukan. Silakan masuk kembali.');
    return authRequest<{ redirect_url: string }>(
      `oauth/authorizations/${encodeURIComponent(authorizationId)}/consent`,
      { action },
      session.access_token,
    );
  },

  async signIn(email: string, password: string): Promise<DashpieSession> {
    const payload = await authRequest<AuthResponse>('token?grant_type=password', {
      email: email.trim(),
      password,
    });
    const session = toSession(payload);
    // On Android this must complete and verify in Android Keystore-backed storage
    // before the UI treats sign-in as persisted.
    await saveSession(session);
    return session;
  },

  async restoreSession(): Promise<DashpieSession | null> {
    let session = await readSession();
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
        await saveSession(session);
      } catch (error) {
        if (isInvalidSessionError(error)) {
          await saveSession(null);
          return null;
        }
        return session;
      }
    }

    try {
      const user = await authRequest<DashpieUser>('user', undefined, session.access_token);
      session.user = user;
      await saveSession(session);
      return session;
    } catch (error) {
      if (isInvalidSessionError(error)) {
        await saveSession(null);
        return null;
      }
      return session;
    }
  },

  async signOut(): Promise<void> {
    const session = await readSession();
    // Clear local secure storage first so an offline logout does not leave a
    // reusable refresh token on this device.
    await saveSession(null);
    if (session && SUPABASE_URL && SUPABASE_KEY) {
      try {
        await fetch(`${SUPABASE_URL}/auth/v1/logout`, {
          method: 'POST',
          headers: {
            apikey: SUPABASE_KEY,
            Authorization: `Bearer ${session.access_token}`,
          },
        });
      } catch {
        // Local sign-out is complete; server-side token expiry/revocation may lag offline.
      }
    }
  },
};
