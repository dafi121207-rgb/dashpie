# Phase 5.8 — MCP Inspector preflight and acceptance

> **Current-state correction (2027-01-02):** This document contains the historical runbook for the original MCP Inspector / read-only v2 test path. Production now runs `dashpie-mcp` v4. The owner-validated active client is OpenBot: its consent and read/write grants are active, and project get/create/update plus mobile synchronization passed. MCP Inspector's SEP-2352 issuer-stamp warning remains specific to Inspector and is not evidence that the live OpenBot integration is failing. See [the current client guide](MCP-CLIENTS.md) and [Phase 5.9F acceptance record](PHASE-5.9F-OPENBOT-ACCEPTANCE-20270102.md).

> Historical instructions below that say OAuth Server must remain OFF or describe exactly six read-only tools are not the current production configuration. OAuth Server is ON, Dynamic Client Registration remains OFF, and the OpenBot grant is active. Do not disable the production OAuth Server, revoke OpenBot, or recreate its client as part of replaying this historical Inspector procedure. Inspector-specific exit criteria remain open unless that particular client is deliberately resumed and tested.

## Owner-confirmed post-deployment update — 2026-12-31

After PR #37 was merged and the GitHub Pages deployment completed, the owner used Dashpie → Authorized Applications and reported the following provider result in the deployed UI:

- The Inspector test app was successfully removed from the authorized-applications list.
- The UI reported that Supabase Auth had disabled the refresh token for the revoked grant and removed the OAuth client's active sessions.
- The UI showed that no applications remained authorized.

This is owner-confirmed evidence from the Supabase Auth-backed UI. It is not a separate captured attempt to exchange the revoked refresh token after revocation. Keep the read-only allowlist entry disabled independently; its earlier zero-row result established a separate immediate data-access barrier.

The MCP Inspector SEP-2352 issuer-stamp warning has not yet been cleared with a clean credential state, and the final post-revocation PWA/Android smoke check is not recorded. Therefore Phase 5.8C remains open for those remaining checks only; grant-management implementation, deployment, and the owner-confirmed revocation action are complete.

## Live acceptance addendum — 2026-12-31

The production acceptance progressed beyond the original preflight snapshot:

- Supabase Edge Function `dashpie-mcp` is ACTIVE v2 and exposes six tools.
- OAuth Server is enabled; Dynamic Client Registration remains OFF.
- A manually registered public PKCE test client completed the Inspector authorization flow and listed all six tools.
- The owner-approved client was temporarily enabled in the private read-only allowlist; positive read-only checks returned the expected synthetic workspace records.
- The same client was then disabled. A previously issued access token returned zero projects, tasks, and notes through the workspace summary. The allowlist entry remains disabled.
- This proves the database allowlist is an immediate read barrier. It does **not** prove the OAuth grant or refresh token has been revoked.

### Owner-session grant management

Dashpie now includes an Authorized Applications control in the workspace utility rail. It uses the signed-in owner's session and the Supabase Auth user-facing endpoints:

- `GET /auth/v1/user/oauth/grants` to list the current user's OAuth grants.
- `DELETE /auth/v1/user/oauth/grants?client_id=<client-id>` to revoke the selected grant.

The UI requires explicit confirmation before revocation. Supabase Auth documents that grant revocation deletes active sessions for that OAuth client and invalidates associated refresh tokens. The allowlist remains a separate immediate RLS barrier and must stay disabled until a new, separately approved authorization test.

Deployment and owner-side revocation are now complete. The owner confirmed the app disappeared from Authorized Applications and the UI reported the grant's active sessions and refresh token were invalidated. A separate post-revocation refresh-token exchange attempt is not recorded. Never copy credentials into chat or logs.

### SEP-2352 warning triage

The warning `stored OAuth credential has no 'issuer' stamp` is emitted when the MCP SDK reads a persisted OAuth credential without an issuer binding. SEP-2352 requires credentials to be isolated by authorization-server issuer. The warning can indicate a legacy pre-upgrade Inspector record or an Inspector OAuth provider that does not round-trip the SDK-added issuer field; it is not evidence of a Supabase server-side OAuth misconfiguration by itself.

For the Inspector acceptance test:

1. Disconnect the Dashpie MCP server in Inspector.
2. Clear only the Inspector's saved OAuth state/credentials for this server using Inspector's own UI/storage controls. Keep the state outside the repository and do not share it.
3. Reconnect using the same registered public client and complete PKCE again.
4. Confirm the warning is absent. If it persists after a clean state and a current Inspector release, record the Inspector version and report it upstream; do not suppress the warning or weaken issuer validation.

References:
- MCP Inspector issuer-bound OAuth storage: https://github.com/modelcontextprotocol/inspector/blob/main/core/auth/store.ts
- TypeScript SDK SEP-2352 handling: https://github.com/modelcontextprotocol/typescript-sdk/blob/main/packages/client/src/client/auth.ts
- SDK v2 migration notes: https://ts.sdk.modelcontextprotocol.io/v2/migration/upgrade-to-v2.html

**Phase 5.8C remains open only for the remaining acceptance checks:** clear or explicitly document the SEP-2352 warning after a clean Inspector credential state, and reconfirm the normal PWA/Android smoke test. The owner-session grant UI is deployed and the owner has confirmed the revoke action and provider-reported refresh-token invalidation (see the post-deployment update above).

## Purpose

Prepare a repeatable, credential-free production preflight and a controlled MCP Inspector acceptance procedure for the five read-only workspace tools from Phase 5.7.

This document distinguishes repository readiness from production readiness. A passing source build is not proof that the new tool handlers are deployed or that OAuth works against production.

## Verified production snapshot — 2026-12-31

The Supabase control plane was queried directly during this phase:

- Edge Function `dashpie-mcp` is `ACTIVE`, version **1**, with per-function `verify_jwt=false`.
- The deployed version 1 source still contains only the data-free `dashpie_status` tool. It is the Phase 5.3 implementation.
- The five read-only workspace tools exist in the GitHub `main` source after PR #35, but have **not** been deployed to Supabase.
- OAuth Server remains OFF, Dynamic Client Registration remains OFF, and `private.dashpie_oauth_readonly_clients` remains empty.

The only intended unauthenticated surfaces are protected-resource metadata and the authentication challenge. Workspace tools must remain unavailable without a valid authenticated user token and an allowlisted top-level OAuth `client_id`.

## 5.8A — Credential-free endpoint preflight

Run from the repository root using Node.js:

```powershell
node --version
node .\scripts\mcp-preflight.mjs
```

The runner uses the production function URL by default. To point it at another compatible deployment:

```powershell
$env:DASHPIE_MCP_URL = "https://<project-ref>.supabase.co/functions/v1/dashpie-mcp"
node .\scripts\mcp-preflight.mjs
Remove-Item Env:DASHPIE_MCP_URL
```

Expected results:

1. `GET /oauth-protected-resource` returns HTTP 200 and valid protected-resource metadata containing `resource` and a non-empty `authorization_servers` array.
2. Anonymous MCP `initialize` returns HTTP 401 with a Bearer `WWW-Authenticate` challenge referencing `oauth-protected-resource`.
3. Anonymous `tools/list` returns the same HTTP 401 challenge.

The runner sends no credentials and reads no workspace content. It does not prove an OAuth grant, an allowlist entry, or that Phase 5.7 tools are deployed.

## 5.8B — MCP Inspector connection (gated)

Do not run the authenticated section until a separate production activation decision has been approved and all of these are true:

- Reviewed Phase 5.7 source is deployed to the existing Edge Function.
- OAuth Server is intentionally enabled and the consent route is configured.
- A manually registered **public** OAuth client exists with authorization-code + PKCE support and token endpoint authentication method `none`.
- The exact Inspector callback URI is registered for that client.
- Only that test client's ID has been explicitly approved in the private read-only allowlist.
- The database allowlist remains inaccessible to API roles and the RLS regression suite passes.

Dynamic Client Registration must remain OFF. Use a manually registered static client. Do not create a confidential client or pass a client secret for this Inspector test.

### Inspector CLI

The current MCP Inspector documentation requires a recent supported Node.js release (22.23.4+, 24.22.1+, or 26.12.1+). Confirm the installed version before using `npx`.

For the Inspector CLI/TUI, the default OAuth callback URI is:

`http://127.0.0.1:6276/oauth/callback`

Register that exact URI on the public OAuth client. Redirect URI matching is exact; `localhost` and `127.0.0.1` are not interchangeable.

PowerShell example after activation is approved:

```powershell
$env:DASHPIE_MCP_URL = "https://dbqobifiivrnumycfgqo.supabase.co/functions/v1/dashpie-mcp"
$env:DASHPIE_OAUTH_CLIENT_ID = Read-Host "Approved public OAuth client ID"
npx @modelcontextprotocol/inspector --cli --server-url $env:DASHPIE_MCP_URL --transport http --client-id $env:DASHPIE_OAUTH_CLIENT_ID --method tools/list --format json
```

Inspector discovers the protected resource and authorization server from the 401 challenge, starts the browser authorization-code + PKCE flow, receives the callback, and retries the request. With DCR OFF, the static client ID must be supplied. If the Inspector reports a redirect URI mismatch, stop and correct the registered exact URI; do not enable DCR to work around it.

The web UI can also be launched with:

```powershell
npx @modelcontextprotocol/inspector --server-url $env:DASHPIE_MCP_URL --transport http
```

Use the Web Inspector's OAuth client settings for the same pre-registered static client. Its callback URI differs from the CLI callback; copy the exact Redirect URI displayed by Inspector and register that URI instead.

### Expected tools after the new function is deployed

The authenticated `tools/list` response must contain exactly these application tools:

- `dashpie_status` — data-free connection check.
- `dashpie_workspace_summary` — counts only.
- `dashpie_list_projects` — bounded, active project metadata.
- `dashpie_list_tasks` — bounded, non-deleted task metadata.
- `dashpie_list_notes` — bounded excerpts, clearly marked as untrusted content.
- `dashpie_list_deadlines` — bounded due-date results.

The five workspace tools must advertise read-only behavior. Do not add write tools in this phase.

### Acceptance matrix

| Test | Expected result |
| --- | --- |
| No Authorization header | HTTP 401 + protected-resource Bearer challenge |
| Ordinary Dashpie PWA/Android user token without top-level `client_id` | Workspace tool call rejected |
| OAuth token for a client absent from the allowlist | No workspace rows visible |
| Approved test client's token | Only the bound owner's active projects, tasks, and notes are visible |
| Soft-deleted records | Never returned |
| Oversized limits / invalid date range | Rejected by input validation or bounded to documented limits |
| Profiles, dashboards, widgets, devices, sync payloads, audit events, and RPC writes | Not exposed |
| Note contains instruction-like text | Returned only as untrusted data; never treated as tool instructions |
| Revoked/disabled client | No workspace rows remain visible; refresh/re-authorization is denied until new consent |

For the five read-only tools, verify summary counts, project/task/note results, filtering, date ordering, and result caps. Do not use existing private notes as adversarial test fixtures; use synthetic test content only if a separate test is approved.

## Revocation and emergency disablement

Use two independent controls. The database allowlist is the immediate data-access gate; OAuth grant revocation prevents refresh and future token issuance.

1. In the Supabase SQL Editor, disable the exact approved client ID. The table intentionally has no client-facing privileges:

   ```sql
   update private.dashpie_oauth_readonly_clients
   set enabled = false
   where client_id = '<exact-approved-client-id>';
   ```

   Verify exactly one row was updated. The helper used by RLS checks the enabled flag on every query, so a still-unexpired JWT must no longer see workspace rows.

2. Revoke the user's OAuth grant for that client using the authenticated owner's OAuth grant-management flow:

   ```ts
   const { error } = await supabase.auth.oauth.revokeGrant(clientId);
   if (error) throw error;
   ```

   Supabase documents that revoking a grant invalidates that client's active sessions and refresh tokens. Treat any already-issued access JWT as potentially valid until it expires; the disabled database allowlist remains the immediate RLS barrier.

3. In MCP Inspector, clear the server's saved OAuth state and credentials. Do not export or commit Inspector secret-store files.
4. Re-test with the previously issued access token: no projects, tasks, notes, or deadlines may be returned. A refresh attempt must fail. Leave the allowlist entry disabled; do not re-enable it as part of a test cleanup.

Re-enabling a client or inserting any allowlist row is a production authorization change and requires a separate explicit approval.

## Security and data handling

- Never paste access tokens, refresh tokens, client secrets, service-role keys, or database passwords into chat, GitHub issues, PRs, or logs.
- The recommended Inspector client is public + PKCE; no client secret is needed.
- Inspector may store tokens in the OS keychain. On systems without a keychain, its fallback secret file may be unencrypted. Keep Inspector state outside the repository and do not sync/export it.
- Do not use `NODE_TLS_REJECT_UNAUTHORIZED=0`.
- Do not use `--header "Authorization: Bearer ..."` as a substitute for OAuth client authentication during acceptance.
- The preflight script never sends or displays credentials.

## Exit criteria

Phase 5.8 is complete only after all of the following are recorded:

- The new Edge Function version is deliberately deployed and verified.
- OAuth activation and a single manually approved client are separately authorized.
- MCP Inspector completes the real PKCE consent flow and lists all six expected tools.
- All negative and positive rows in the acceptance matrix pass, including owner-session denial and default-deny for unapproved client IDs.
- Revocation is demonstrated: disable allowlist, revoke grant, clear Inspector state, and prove old credentials expose no data.
- The normal PWA/Android login and sync smoke test still passes.

The original MCP Inspector-specific exit criteria above remain incomplete because the SEP-2352 issuer-stamp warning has not been cleared and Inspector's stored credential state has not been independently re-tested. This is an Inspector-only diagnostic gap, not the status of the current OpenBot production client.

As of 2027-01-02, OAuth Server is ON, Dynamic Client Registration remains OFF, and the existing OpenBot client has active owner consent plus MCP read/write grants. OpenBot project get/create/update and mobile synchronization have passed owner-confirmed live acceptance. Do not apply the historical instruction to keep OAuth Server OFF or the allowlist empty to the current OpenBot production connection.
