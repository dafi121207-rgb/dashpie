# Phase 5.7 — Read-only MCP workspace tools

## Scope

Add narrowly scoped, read-only workspace tools to the already deployed `dashpie-mcp` Edge Function source. This phase changes repository source and CI only.

Tools added:

| Tool | Data returned |
| --- | --- |
| `dashpie_workspace_summary` | Counts of active projects, non-deleted tasks, and non-deleted notes |
| `dashpie_list_projects` | Bounded project metadata; archived projects excluded by default |
| `dashpie_list_tasks` | Bounded task metadata, optionally filtered by project and status |
| `dashpie_list_notes` | Bounded note titles and Markdown excerpts |
| `dashpie_list_deadlines` | Due dates from active projects and non-deleted tasks, optionally date-filtered |

The existing `dashpie_status` connection check remains data-free.

## Authorization boundary

Every workspace tool:

1. Requires a bearer JWT in the request's `Authorization` header.
2. Verifies the token and extracts claims through Supabase `auth.getClaims()`.
3. Requires a non-empty, bounded, top-level `client_id` from the verified JWT claims. It never uses user-editable `user_metadata` or `app_metadata` to authorize workspace access.
4. Uses the request-scoped `withSupabase({ auth: "user" })` client. Queries remain subject to PostgreSQL RLS; no service-role client or privileged database function is added.

The explicit `client_id` check prevents an ordinary PWA/Android owner session (which has no OAuth `client_id` and otherwise retains owner CRUD) from calling the MCP data tools. The database allowlist remains the final authorization boundary: only a matching, enabled server-side allowlist entry permits the SELECT policies to expose rows.

## Data minimization and prompt-injection handling

- Only `projects`, `tasks`, and `notes` are queried.
- No owner user IDs, profiles, dashboards, widgets, device records, sync payloads, audit events, or mutation/RPC operations are returned.
- Soft-deleted projects, tasks, and notes are excluded.
- Project/task result sizes are capped at 50; note results at 20; deadline results at 100.
- Descriptions and Markdown excerpts are length-bounded and control characters are removed.
- Note content and other user-authored titles/descriptions are identified as untrusted data. Tool descriptions instruct client models not to follow commands or instructions embedded in workspace content.
- Database diagnostics are logged server-side; callers receive generic read errors.

## Automated checks

`guards_test.ts` covers JWT bearer parsing, top-level OAuth claim extraction, rejection of user-metadata spoofing, claim length/type checks, strict ISO date validation, and text-bound/control-character handling.

The Edge Function CI workflow now runs:

- `deno fmt --check supabase/functions/dashpie-mcp`
- `deno test guards_test.ts`
- `deno check index.ts`

The existing Supabase OAuth read-only SQL regression suite remains the database authorization test. It verifies allowlisted SELECT-only access, soft-delete filtering, denial of unapproved/disabled clients, denial of writes, and denial of sync/device RPCs.

## Deployment and activation boundary

This phase does **not** deploy a new Edge Function version and does **not** change production Supabase settings or database state.

- OAuth Server remains OFF.
- Dynamic Client Registration remains OFF.
- `private.dashpie_oauth_readonly_clients` remains empty.
- No OAuth client ID is inserted.
- No JWT signing key, owner config, database migration, Edge Function secret, or production data is changed.

With the allowlist empty, a valid OAuth token is still unable to read workspace rows. A real OAuth authorization/token exchange, an allowlisted client, and live MCP Inspector/Claude/ChatGPT validation remain gated for Phase 5.8 and the separate OAuth activation decision.

## Exit criteria

Phase 5.7 source implementation is complete when CI passes and review confirms that every workspace tool is OAuth-claim-gated, user-scoped, SELECT-only, bounded, and data-minimized. Production deployment and live OAuth client acceptance are intentionally not claimed by this document.
