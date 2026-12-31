# Phase 5.2H — OAuth client default-deny

## Goal

Prevent a Supabase OAuth access token from inheriting the owner's broad Dashpie database permissions merely because the OAuth token represents the same Auth user.

Supabase documents that OAuth access tokens use the `authenticated` role and include a `client_id` claim. OIDC scopes such as `openid`, `email`, and `profile` do not restrict database access. Database authorization must be enforced separately through RLS and trusted RPC boundaries.

Reference: https://supabase.com/docs/guides/auth/oauth-server/token-security

## Live security audit

Read-only inspection of the hosted schema found:

- Ten workspace tables in `public`, all with RLS enabled.
- Eleven public RLS policies across those tables; every policy calls `private.is_dashpie_owner()`.
- Four private sync/device `SECURITY DEFINER` implementations; all require the same owner helper before doing work.
- Four public RPC wrappers; all are `SECURITY INVOKER`, executable by `authenticated`, and not executable by `anon`.
- Public trigger/event-trigger `SECURITY DEFINER` functions are not executable by `anon` or `authenticated`.

This makes the centralized owner helper the correct enforcement point. Rewriting the existing policies or changing RPC payloads would add unnecessary risk to the working PWA/Android sync implementation.

## Change

The new migration updates `private.is_dashpie_owner()` to require both:

1. The token has no `client_id` claim (direct Dashpie Auth session).
2. `auth.uid()` matches the single configured owner.

An OAuth token has a non-null `client_id`, so the helper returns false even when its `sub` is the owner. This blocks access through all existing workspace RLS policies and causes all four private privileged RPC implementations to raise `42501` before reading or changing user data.

The helper remains postgres-owned `SECURITY DEFINER` with an empty `search_path`. Its authenticated EXECUTE contract is retained because RLS policies and the private invoker wrappers need to call it. No public RPC signature, policy definition, table, column, or data row is changed.

## Regression coverage

`supabase/tests/oauth_client_default_deny_test.sql` verifies:

- The expected ten workspace tables and eleven policies remain covered by the owner helper.
- All four private privileged RPCs remain guarded `SECURITY DEFINER` functions with an empty `search_path`.
- The four public wrappers remain `SECURITY INVOKER`, executable by `authenticated`, and unavailable to `anon`.
- No public `SECURITY DEFINER` function is exposed to API client roles.
- A disposable direct owner session can read/update its profile and call device-list, pull, push, and revoke RPCs.
- The same user/role with an OAuth `client_id` claim cannot read or update workspace rows and is rejected by every RPC with `42501`.
- A rejected OAuth push does not create a device session.

The test creates only a disposable local Auth user and owner binding inside a transaction, then rolls all fixture data back.

## Production boundary

This phase changes repository migrations, docs, and local CI tests only. The hosted Supabase project has not been migrated by this change. OAuth Server and Dynamic Client Registration remain OFF. JWT signing keys, hosted Auth settings, production owner binding, and production workspace data are unchanged.

Do not activate OAuth until the exact consent deep-link test is complete and the Phase 5.2H database/CI checks pass. Later Phase 5.4 may add explicit, allowlisted, read-only access for approved MCP client IDs; do not weaken this default-deny rule into broad CRUD permissions.
