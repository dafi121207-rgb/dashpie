import { describe, expect, it } from 'vitest';
import {
  getSafeOAuthRedirectUrl,
  isOAuthAuthorizationDetails,
  isSafeOAuthAuthorizationId,
  parseOAuthScopes,
} from '../services/oauthConsent';

describe('OAuth consent boundary', () => {
  it('accepts only opaque authorization IDs with a safe character set', () => {
    expect(isSafeOAuthAuthorizationId('auth_123-ABC')).toBe(true);
    expect(isSafeOAuthAuthorizationId('../admin')).toBe(false);
    expect(isSafeOAuthAuthorizationId('')).toBe(false);
    expect(isSafeOAuthAuthorizationId(null)).toBe(false);
  });

  it('parses and de-duplicates requested scopes', () => {
    expect(parseOAuthScopes('openid  email profile email')).toEqual(['openid', 'email', 'profile']);
    expect(parseOAuthScopes('  ')).toEqual([]);
  });

  it('allows only HTTP(S) redirect destinations returned by Auth', () => {
    expect(getSafeOAuthRedirectUrl('https://client.example/callback?code=abc')).toBe('https://client.example/callback?code=abc');
    expect(getSafeOAuthRedirectUrl('http://127.0.0.1:3000/callback')).toBe('http://127.0.0.1:3000/callback');
    expect(() => getSafeOAuthRedirectUrl('javascript:alert(1)')).toThrow();
    expect(() => getSafeOAuthRedirectUrl('not a URL')).toThrow();
  });

  it('distinguishes pending consent from an existing grant redirect', () => {
    expect(isOAuthAuthorizationDetails({
      authorization_id: 'auth_123',
      redirect_uri: 'https://client.example/callback',
      client: { id: 'client-1', name: 'Claude', uri: '', logo_uri: '' },
      user: { id: 'owner-1', email: 'owner@example.com' },
      scope: 'openid',
    })).toBe(true);
    expect(isOAuthAuthorizationDetails({ redirect_url: 'https://client.example/callback' })).toBe(false);
  });
});
