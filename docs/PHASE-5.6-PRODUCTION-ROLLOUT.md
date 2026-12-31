# Phase 5.6 — Production rollout of OAuth read-only RLS

## Result

**Production migration applied and verified; migration history reconciled; owner smoke test passed.**

Target: Supabase project `dbqobifiivrnumycfgqo` (`dashpie`, `ap-northeast-1`).

## Backup and restore rehearsal

Before production DDL, a custom-format PostgreSQL 17.12 dump was created outside the repository:

- File: `dashpie-full-20261231-154933.dump`
- Size: 501,819 bytes
- SHA-256: `74E2E7BFF274D69A8CCCDE055CB6BBF0FBBAC03F923EBF084CCCE0B8E90CB7BC`
- `pg_restore --list` completed successfully.
- Source and local restore target used PostgreSQL 17.12.
- The isolated restore to `dashpie_restore_test` completed with exit code 0 after excluding the unavailable `supabase_vault` extension entries and creating the required API roles locally.

Restore verification found the expected 10 public tables, 205 rows, 13 validated foreign keys, 10 CHECK constraints, 10 primary keys, 3 unique constraints, and 11 existing public RLS policies. The checked project/task/note counts matched the production preflight (6/4/7).

**Recovery limitation:** this was a logical PostgreSQL rehearsal, not a full Supabase project restore. The local vanilla PostgreSQL target did not contain the Supabase Vault extension; Vault entries were excluded. This rehearsal does not prove recovery of Storage object bytes, all Auth/Storage customizations, project-level Auth settings, Edge Function settings, or secrets. Backup files remain private and outside the repository.

## Production migration

The exact reviewed migration was applied:

`supabase/migrations/20261231073247_dashpie_oauth_readonly_allowlist.sql`

Verified production state:

- `private.dashpie_oauth_readonly_clients` exists with RLS and FORCE RLS enabled.
- The allowlist has no client-facing policies or direct `anon`/`authenticated` table privileges.
- The allowlist row count is zero.
- `private.is_dashpie_readonly_oauth_client()` is SECURITY DEFINER, uses an empty `search_path`, and is executable by `authenticated` but not `anon`.
- Exactly three new SELECT-only policies protect active rows in `public.projects`, `public.tasks`, and `public.notes`.
- No workspace rows, existing owner policies, sync/device RPCs, JWT signing keys, Auth settings, or Edge Function source were changed by this database migration.

## Migration history reconciliation

The migration runner initially recorded the applied SQL under an automatic timestamp (`20261231094736`) while the canonical repository migration version is `20261231073247`.

Using the Supabase CLI from the repository root:

- `20261231073247` was marked `applied`.
- `20261231094736` was marked `reverted`.
- A final `supabase migration list --remote` showed all 10 local and remote migrations aligned, including canonical version `20261231073247`; the automatic duplicate no longer appears.

No schema or workspace data was changed by the repair commands; they reconciled migration history only.

## Application smoke test

After the migration and history reconciliation, the owner confirmed that the PWA and Android login/synchronization smoke test passed.

## Security posture retained

- OAuth Server remains OFF.
- Dynamic Client Registration remains OFF.
- The OAuth read-only allowlist remains empty.
- No OAuth client has been approved for workspace data access.
- The existing Supabase Leaked Password Protection warning is separate and was not changed in this phase.

## Exit criteria

Phase 5.6 is complete: backup/restore rehearsal performed with documented limits, exact migration applied, production catalog inspected, migration history reconciled, and owner-confirmed PWA/Android smoke test passed. The next phase can implement read-only MCP tool definitions, but OAuth activation and live client access remain separately gated.
