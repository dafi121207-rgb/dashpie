# Phase 5.2 — Supabase Auth and MCP Readiness Audit

**Audit date:** 2026-12-30  
**Scope:** read-only inspection of the existing Dashpie Supabase project and repository.  
**Production changes made:** none.

## Executive result

The existing Supabase project is active and its current single-owner data model is a workable foundation for an authenticated MCP server. The project is on the Free plan. No Edge Functions are currently deployed. The public workspace tables have RLS enabled and owner-scoped policies.

The MCP endpoint should be implemented as a dedicated Supabase Edge Function using Supabase's current `@supabase/server` OAuth-protected-resource middleware and the official MCP TypeScript SDK. The function must verify the bearer token as the signed-in owner and query with that user's Supabase client; it must not use a service-role key for workspace reads.

**Not yet verified:** whether OAuth 2.1 Server is enabled in the project dashboard, the authorization/consent URL, and the active JWT signing-key algorithm. These settings are not exposed by the connected project inspection tools. Do not infer their values from the presence of OAuth tables.

## 1. Project and repository inventory

| Item | Observed state |
|---|---|
| Supabase project | `dashpie` (`dbqobifiivrnumycfgqo`) |
| Project status | `ACTIVE_HEALTHY` |
| PostgreSQL | 17.12 |
| Organization plan | Free |
| Deployed Edge Functions | None |
| OAuth client records | 0 |
| OAuth authorization records | 0 |
| OAuth consent records | 0 |
| Local Supabase CLI config | No `supabase/config.toml` or `supabase/config.jsonc` found on `main` |
| Committed Supabase migration files | No `supabase/migrations` files found on `main` |
| Remote migration history | 7 applied migrations are recorded in the Supabase project |

The remote database has migration history, but its migration source files are not present in the repository. Before introducing Auth configuration or schema changes, recover and commit a reproducible local migration/configuration baseline. Do not run `supabase config push` or apply new migrations until this baseline has been reviewed against production.

## 2. Current RLS and owner authorization

All 10 public workspace tables were found with RLS enabled:

- `profiles`
- `dashboards`
- `widget_instances`
- `projects`
- `tasks`
- `notes`
- `sync_mutations`
- `sync_events`
- `device_sessions`
- `audit_events`

The workspace policies bind access to `auth.uid() = user_id` and `private.is_dashpie_owner()`. The owner check reads the single configured owner UUID.

### Existing database function boundaries

The inspected private sync/device functions (`dashpie_push_mutations`, `dashpie_pull_events`, `dashpie_list_devices`, `dashpie_revoke_device`, and `is_dashpie_owner`) are `SECURITY DEFINER`, owned by `postgres`, set an empty `search_path`, and perform an authenticated-user/owner check. The public RPC wrappers are `SECURITY INVOKER`. The trigger function `public.capture_sync_event` is executable only by `postgres` and `service_role` in the inspected ACL.

Do not weaken or bypass these owner checks when adding MCP. MCP must use the caller-scoped Supabase client, not a privileged database role.

### RLS advisor finding: private owner configuration

The Supabase table inventory reports a **critical RLS-disabled finding** on `private.dashpie_owner_config`. RLS is currently disabled on that table.

The ACL inspection adds important context: the `anon` role has no USAGE on schema `private`; `authenticated` has schema USAGE but neither `anon` nor `authenticated` has direct SELECT/INSERT/UPDATE/DELETE privileges on the table. Therefore, the inspected roles do not currently have direct table access through those grants. The owner lookup occurs inside a `SECURITY DEFINER` function.

This reduces direct exposure but does not remove the defense-in-depth issue. The Supabase advisor's proposed statement is:

```sql
ALTER TABLE "private"."dashpie_owner_config" ENABLE ROW LEVEL SECURITY;
```

**Do not apply this automatically.** With RLS enabled and no policies, ordinary roles remain blocked. The existing owner lookup is expected to continue through its postgres-owned SECURITY DEFINER function, but that behavior must be verified in a controlled test before changing production. No RLS change was made during this audit.

## 3. OAuth-specific authorization requirement

The existing owner policies grant the direct owner session broad CRUD access. Supabase OAuth access tokens also represent the authenticated user and include an OAuth `client_id` claim. If those existing broad policies remain unchanged, a token issued to an MCP client for the owner could inherit the owner's full database permissions even if the MCP tool registry exposes only read tools.

This is the main security blocker before OAuth is enabled.

Required policy design:

1. Preserve the existing full-access path only for direct Dashpie application sessions where `auth.jwt() ->> 'client_id' IS NULL`.
2. Add separate `FOR SELECT` policies for an explicitly approved MCP OAuth client ID on only the tables needed by read-only tools.
3. Do not grant OAuth clients INSERT, UPDATE, or DELETE on workspace tables in the read-only phase.
4. Treat ChatGPT and Claude as separate OAuth clients when the authorization server registers them separately. Approve each client deliberately.
5. Test both paths: normal Dashpie sessions retain their current behavior; the MCP client can read only the intended records and cannot write or delete.

**Important PostgreSQL policy semantics:** permissive policies are combined with OR. Adding a read-only permissive policy alone does not narrow an existing permissive `FOR ALL` policy. The direct-session policies must be narrowed (or a rigorously tested restrictive policy must be used) before OAuth clients are allowed to access the same tables.

Supabase OAuth scopes such as `openid`, `email`, and `profile` do not define database row permissions. Use JWT `client_id`-aware RLS policies for database authorization.

## 4. Auth and signing configuration still requiring dashboard verification

The following items cannot be established from the inspected database/catalog APIs:

- Is **Authentication → OAuth Server** enabled?
- What is the configured authorization/consent path?
- Is dynamic client registration enabled?
- Which JWT signing algorithm/key is currently active (for example ES256/RS256 versus a legacy HS256 secret)?
- Is the project's Auth Site URL/redirect setup suitable for the owner consent UI?

The existence of `auth.oauth_clients`, `auth.oauth_authorizations`, and `auth.oauth_consents` tables is not proof that OAuth Server is enabled. They currently contain no client, authorization, or consent records.

Before activation, verify the current signing-key state in **Authentication → JWT Signing Keys**. Do not rotate or replace a signing key as part of this phase. Preserve the existing owner login and device sessions; any key migration needs a separate compatibility/recovery plan.

## 5. MCP implementation target

Use a dedicated function, separate from the PWA, Android, and Windows bundles:

```text
supabase/functions/dashpie-mcp/
  index.ts
  tools/
    workspace.ts
    projects.ts
    tasks.ts
    notes.ts
    deadlines.ts
  schemas.ts
```

Use:

- Supabase Edge Functions (Deno runtime).
- Streamable HTTP transport.
- Official MCP TypeScript SDK with Zod input validation.
- `@supabase/server` with `withOAuthProtectedResource()` and `withSupabase({ auth: 'user' })`.
- Caller-scoped Supabase queries so existing RLS is enforced.
- A dedicated `verify_jwt = false` setting for this function only, because OAuth discovery must be able to return the protected-resource challenge before a user token exists; the in-function middleware must validate the bearer token. Do not disable JWT verification globally or for the app's existing RPCs.
- Read-only tool registration for the first release.

Never add a service-role key, database password, signing key, or OAuth client secret to the PWA, APK, Windows app, repository, or tool response. Keep secrets in Supabase-managed secrets.

## 6. Security issues observed

| Finding | Severity | Notes |
|---|---|---|
| `private.dashpie_owner_config` RLS disabled | Critical advisor | No direct table grants to anon/authenticated were found; still requires reviewed defense-in-depth remediation |
| Leaked-password protection disabled | Warning | Supabase Auth advisor finding; current Free plan may limit this setting |
| Unindexed FK on `private.dashpie_owner_config.owner_user_id` | Info | Performance advisor |
| 9 unused indexes | Info | Not an MCP blocker; do not remove without workload evidence |

The full-schema inventory also includes internal Supabase-managed `auth`, `storage`, `realtime`, and `vault` tables. Their RLS status is platform-managed and is not a reason to alter those schemas as part of Dashpie MCP work.

## 7. Phase 5.2 exit checklist

- [x] Confirm project is active and record current plan/runtime.
- [x] Inventory all schemas, public workspace table RLS, policies, privileges, and security-definer RPC boundaries.
- [x] Confirm no Edge Functions or OAuth client/consent records are currently deployed/registered.
- [x] Identify that local Supabase config/migration source files are missing from the repository.
- [x] Define the mandatory OAuth-client-aware RLS split before connecting an MCP client.
- [ ] Owner verifies OAuth Server enablement and consent path in the Supabase Dashboard.
- [ ] Owner verifies active JWT signing algorithm/key in the Supabase Dashboard; no key rotation yet.
- [ ] Recover and commit a reviewed local Supabase config/migration baseline.
- [ ] Review and test the private owner-config RLS remediation before applying it to production.

**Phase status:** database and repository inspection complete; dashboard-only Auth/signing checks and migration baseline recovery remain open. No production configuration or database rows were changed.

## References

- Supabase OAuth 2.1 Server: https://supabase.com/docs/guides/auth/oauth-server
- Supabase MCP Authentication: https://supabase.com/docs/guides/auth/oauth-server/mcp-authentication
- Supabase Token Security and RLS: https://supabase.com/docs/guides/auth/oauth-server/token-security
- Supabase Deploy MCP Servers: https://supabase.com/docs/guides/ai-tools/byo-mcp
- Supabase RLS: https://supabase.com/docs/guides/database/postgres/row-level-security
