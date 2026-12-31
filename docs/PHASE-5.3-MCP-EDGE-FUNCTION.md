# Phase 5.3 — Authenticated MCP Edge Function

## Scope

Deploy a remote HTTPS MCP endpoint on Supabase Edge Functions using the official MCP TypeScript server package and Supabase's OAuth resource/authentication middleware.

Endpoint:

`https://dbqobifiivrnumycfgqo.supabase.co/functions/v1/dashpie-mcp`

Protected resource metadata endpoint:

`https://dbqobifiivrnumycfgqo.supabase.co/functions/v1/dashpie-mcp/oauth-protected-resource`

## Authentication boundary

The function uses this middleware order:

1. `withOAuthProtectedResource()` exposes the protected-resource metadata and standards-based `WWW-Authenticate` challenge.
2. `withSupabase({ auth: "user" })` validates the caller's Supabase user token and supplies a user-scoped Supabase client.
3. MCP tools execute only inside the authenticated handler. Any future database operation must use this user-scoped client and remain subject to Postgres RLS.

The Supabase Edge Function gateway's JWT verification is disabled **for this function only** (`verify_jwt = false`) so the protected-resource middleware can answer discovery requests and return the OAuth challenge before authentication. This does not make workspace tools public: `withSupabase` validates user tokens in the function. The only intended unauthenticated surface is OAuth resource metadata/challenge handling.

## Deliberate Phase 5.3 limitation

The only registered tool is `dashpie_status`. It checks that the request has an authenticated user context and returns no user identifier, email, or workspace data. There are no project, task, note, deadline, sync, or write tools in this phase.

Workspace access is intentionally deferred until Phase 5.4 establishes and tests OAuth-client-aware RLS. The production OAuth Server and Dynamic Client Registration settings remain OFF; the consent route has been deployed and its deep link/query preservation has been verified, but a real OAuth approval flow remains gated.

## Runtime and supply chain

- Deno Edge Runtime.
- MCP TypeScript server package pinned to `2.0.0`.
- Supabase middleware pinned to `1.0.0`.
- Supabase server middleware pinned to `1.6.0`.
- Zod pinned to `4.3.6`.
- No service-role key, database password, custom JWT signing key, or new secret is added to source.

## Production deployment record

- GitHub PR [#31](https://github.com/dafi121207-rgb/dashpie/pull/31) merged as `5ed8bdc26d1cf27057889452cdd744d5dd9a8699`.
- Supabase function `dashpie-mcp` deployed and confirmed `ACTIVE`, version `1`, with per-function `verify_jwt=false`.
- The deployed function source was retrieved from Supabase and matched the merged repository source.
- Supabase project remained `ACTIVE_HEALTHY`.
- OAuth table counts remained zero: 0 clients, 0 authorizations, and 0 consents.
- No production database migration, table/policy change, OAuth setting, DCR setting, or JWT signing key was changed in this phase.

## Verification status

Completed:
- Deno formatting and `deno check index.ts` passed in GitHub Actions.
- Main CI, Supabase database baseline, Android debug build, Windows installer build, Windows install/launch/uninstall smoke test, and GitHub Pages deploy passed for PR #31.
- Supabase control plane reports the deployed function as ACTIVE and the deployment source was retrieved successfully.
- Owner-run live HTTPS smoke tests passed:
  - `GET /oauth-protected-resource` returned **HTTP 200 OK** with JSON identifying this MCP resource, the Supabase Auth authorization server, and bearer-header authentication.
  - Unauthenticated `POST /` with an MCP `initialize` request returned **HTTP 401 Unauthorized** and a `WWW-Authenticate: Bearer resource_metadata=".../oauth-protected-resource"` challenge. Supabase middleware reported `MISSING_CREDENTIALS` in user-auth mode.
- The unauthenticated request returned no workspace content. The only registered tool remains `dashpie_status`, which exposes no workspace data.

Still gated:
- A real OAuth authorization/consent/token exchange and an authenticated MCP client connection have not been tested because the production OAuth Server remains OFF.
- Phase 5.4 must establish and test explicit OAuth-client read-only access before any workspace tools are added.
- OAuth Server and Dynamic Client Registration remain OFF. No production schema/policy change or JWT signing-key change was made in Phase 5.3.

The two direct HTTP responses above were observed by the owner against the deployed production endpoint and satisfy the Phase 5.3 HTTP smoke-test gate.
