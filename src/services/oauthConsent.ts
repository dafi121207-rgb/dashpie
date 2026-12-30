export interface OAuthAuthorizationClient {
  id: string;
  name: string;
  uri: string;
  logo_uri: string;
}

export interface OAuthAuthorizationDetails {
  authorization_id: string;
  redirect_uri: string;
  client: OAuthAuthorizationClient;
  user: { id: string; email: string };
  scope: string;
}

export interface OAuthAuthorizationRedirect {
  redirect_url: string;
}

export type OAuthAuthorizationResponse = OAuthAuthorizationDetails | OAuthAuthorizationRedirect;

export function isSafeOAuthAuthorizationId(value: string | null | undefined): value is string {
  return typeof value === 'string' && /^[A-Za-z0-9_-]{1,200}$/.test(value);
}

export function parseOAuthScopes(scope: string | null | undefined): string[] {
  return [...new Set((scope ?? '').trim().split(/\s+/).filter(Boolean))];
}

export function getSafeOAuthRedirectUrl(value: string): string {
  let parsed: URL;
  try {
    parsed = new URL(value);
  } catch {
    throw new Error('Supabase mengembalikan alamat redirect yang tidak valid.');
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new Error('Skema redirect OAuth tidak diizinkan.');
  }

  return parsed.toString();
}

export function isOAuthAuthorizationDetails(
  value: OAuthAuthorizationResponse,
): value is OAuthAuthorizationDetails {
  return 'authorization_id' in value;
}
