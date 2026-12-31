# Phase 5.4 — OAuth-client-aware read-only RLS

## Result

This phase adds a narrow, default-deny read path for explicitly approved Supabase OAuth clients while preserving the existing direct Dashpie session's CRUD behavior.

- OAuth clients remain denied by default. The server-managed allowlist starts empty.
- An allowlisted OAuth token can read only its bound owner's active rows from `projects`, `tasks`, and `notes`.
- Soft-deleted rows are excluded from the OAuth read path.
- No OAuth client access is added to `profiles`, dashboards, widget configuration, device sessions, sync events, sync mutations, or audit events.
- All existing owner `FOR ALL` policies and the `private.is_dashpie_owner()` guard remain unchanged.
- The existing public sync/device RPCs continue to reject OAuth tokens, including allowlisted clients.
- No MCP workspace tools are added in this phase; Phase 5.5 consumes the RLS boundary through the per-user Supabase client.

## Database design

Migration: `20261231073247_dashpie_oauth_readonly_allowlist.sql`

A private table, `private.dashpie_oauth_readonly_clients`, stores OAuth client IDs approved for the read-only content path. It has RLS and FORCE RLS enabled, no client-facing policies, and no privileges for `PUBLIC`, `anon`, or `authenticated`. It is intentionally not seeded.

The helper `private.is_dashpie_readonly_oauth_client()` returns true only when all conditions hold:

1. The request is authenticated as the one Dashpie owner.
2. The signed Supabase JWT contains a non-empty `client_id`.
3. That exact `client_id` exists in the private allowlist and is enabled.

The helper is `STABLE SECURITY DEFINER`, uses an empty `search_path`, exposes only a boolean, and is executable by `authenticated` but not `anon` or `PUBLIC`. It reads only the private owner binding and allowlist.

Three additional RLS policies grant `SELECT` only on `projects`, `tasks`, and `notes`. PostgreSQL's existing owner policies remain the only policies that authorize INSERT, UPDATE, and DELETE. The OAuth helper is never added to a write policy.

The OAuth client's `client_id` is supplied by Supabase Auth in the signed access token. User-editable `user_metadata` is not used for authorization. OAuth scopes such as `openid`, `email`, and `profile` are not treated as database permissions.

## Regression coverage

`supabase/tests/oauth_client_readonly_test.sql` verifies:

- The full public RLS table set remains unchanged.
- Exactly 11 existing owner policies and three new MCP SELECT-only policies exist.
- The allowlist is forced-RLS, has no client-facing policy, and is not directly accessible by API roles.
- Direct owner sessions retain project/task/note SELECT, INSERT, UPDATE, and DELETE.
- An allowlisted OAuth client can read active projects, tasks, and notes only.
- Soft-deleted notes and all non-content/internal tables remain hidden from OAuth.
- OAuth UPDATE and DELETE affect zero rows; INSERT raises an RLS permission error.
- Existing sync/device RPCs reject an approved OAuth client.
- An OAuth client absent from the allowlist remains fully denied.

The existing Phase 5.2H regression test is updated to distinguish the 11 owner policies from the three new SELECT-only policies while retaining its default-deny checks.

## Allowlist operations

The migration does not add an OAuth client ID. After the separate OAuth activation and manual-client approval gates are satisfied, a trusted database administrator can explicitly grant read-only access by inserting the exact registered client ID:

```sql
insert into private.dashpie_oauth_readonly_clients (client_id, enabled)
values ('<registered-oauth-client-id>', true);
```

Disable access immediately with:

```sql
update private.dashpie_oauth_readonly_clients
set enabled = false
where client_id = '<registered-oauth-client-id>';
```

Remove the allowlist entry with:

```sql
delete from private.dashpie_oauth_readonly_clients
where client_id = '<registered-oauth-client-id>';
```

These statements are operational guidance only; this phase does not provision a client or execute any allowlist changes.

## Deployment boundary

This phase changes repository migrations and local CI tests only. The production migration is **not applied** by this PR. Supabase OAuth Server and Dynamic Client Registration remain OFF. JWT signing keys, production Auth settings, existing data, Edge Functions, and sync behavior are not changed.

Before any production rollout, review the PR and its CI results. After rollout, run the existing PWA + Android smoke test again. Phase 5.5 remains gated until the migration is deliberately applied and the MCP read-only client is validated against the live endpoint.
