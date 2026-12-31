# Phase 5.5 — Production rollout preparation

## Status

**Preparation is documented; production rollout is not authorized or applied.**

Target: Supabase project `dbqobifiivrnumycfgqo` (`dashpie`, `ap-northeast-1`).

Snapshot inspected on 2026-12-31:
- Project state: `ACTIVE_HEALTHY`; PostgreSQL 17.12.
- Organization plan: Free.
- Remote migration ledger: 9 migrations; latest is `20261231061601_dashpie_harden_private_owner_config`.
- The Phase 5.4 migration `20261231073247_dashpie_oauth_readonly_allowlist` is **not** in the remote ledger.
- Current public RLS catalog: 11 owner-guarded policies. The three OAuth read-only policies and private allowlist table do not exist in production.
- Current data snapshot: 6 projects, 4 tasks, 7 notes; database size 12 MB.
- `private.dashpie_owner_config`: RLS + FORCE RLS enabled; no direct table privileges for `anon` or `authenticated`.
- `authenticated` already has `USAGE` on schema `private`; `anon` does not. The Phase 5.4 schema grant is therefore not a new effective schema privilege in this production snapshot.

The PR #33 merge and CI validation are recorded separately. The repository's fresh local migration replay and the Phase 5.4 SQL regression suite passed before merge. This production audit is read-only.

## Migration impact assessment

Migration under review:
`supabase/migrations/20261231073247_dashpie_oauth_readonly_allowlist.sql`

The migration is additive:
1. Creates `private.dashpie_oauth_readonly_clients`, initially empty.
2. Enables and forces RLS on that table and revokes direct table privileges from `PUBLIC`, `anon`, and `authenticated`.
3. Creates `private.is_dashpie_readonly_oauth_client()`, a stable `SECURITY DEFINER` boolean helper with an empty `search_path`. It checks the authenticated owner binding, signed JWT `client_id`, and exact enabled allowlist entry.
4. Adds SELECT-only policies to `public.projects`, `public.tasks`, and `public.notes`, restricted to the bound owner and rows whose `deleted_at` is null.

It does not backfill or update workspace rows, alter existing columns or constraints, change existing owner CRUD policies, change sync/device RPCs, or insert an OAuth client ID. No policy is added to profiles, dashboards, widgets, devices, sync payloads, or audit events. Writes remain governed by the existing owner-only policies.

Expected production footprint is small: one empty private table, one boolean helper, and three SELECT policies. The policy DDL takes locks on the three content tables while applying; schedule during a low-activity window and do not run concurrent schema changes. The existing dataset is small, but this is not a substitute for a backup.

## Backup gate — required before production DDL

The organization is on the **Free Plan**. Supabase's current backup documentation states that scheduled daily backups are provided for Pro, Team, and Enterprise projects; Free projects should regularly export data with the Supabase CLI and keep off-site backups. Do not assume that a daily restore point exists.

Official references:
- [Supabase Database Backups](https://supabase.com/docs/guides/platform/backups)
- [Backup and Restore using the CLI](https://supabase.com/docs/guides/platform/migrating-within-supabase/backup-restore)
- [Supabase CLI `db dump`](https://supabase.com/docs/reference/cli/supabase-db-dump)

Before any production rollout:
1. Use a trusted Windows terminal, install/update Supabase CLI and Docker Desktop, and authenticate with `supabase login`.
2. Create a backup directory **outside the repository**, for example:

   ```powershell
   $stamp = Get-Date -Format "yyyyMMdd-HHmmss"
   $backupDir = Join-Path $env:USERPROFILE "DashpieBackups\pre-phase-5.4-$stamp"
   New-Item -ItemType Directory -Force -Path $backupDir | Out-Null
   ```

3. Using the project connection requested by the CLI (prefer the direct connection; use the Session Pooler when IPv6 connectivity is unavailable), export roles, schema, and data:

   ```powershell
   supabase --version
   supabase db dump --remote=dbqobifiivrnumycfgqo -f "$backupDir\roles.sql" --role-only
   supabase db dump --remote=dbqobifiivrnumycfgqo -f "$backupDir\schema.sql"
   supabase db dump --remote=dbqobifiivrnumycfgqo -f "$backupDir\data.sql" --use-copy --data-only -x "storage.buckets_vectors" -x "storage.vector_indexes"
   ```

   The CLI may request the database password. Enter it only in the trusted CLI prompt; never commit it, paste it into a chat, or put it into a script. Keep the dump files private because the data dump can contain Auth user data and active session material.

4. Preserve migration history separately because the normal project dump excludes it:

   ```powershell
   supabase db dump --remote=dbqobifiivrnumycfgqo -f "$backupDir\migration-history-schema.sql" --schema supabase_migrations
   supabase db dump --remote=dbqobifiivrnumycfgqo -f "$backupDir\migration-history-data.sql" --use-copy --data-only --schema supabase_migrations
   ```

5. Hash the output and keep the backup off-site in encrypted storage:

   ```powershell
   Get-ChildItem $backupDir -File | Get-FileHash -Algorithm SHA256
   ```

6. Record the backup directory, timestamp, file list, hashes, and successful completion in the rollout record. Do not upload dumps or credentials to GitHub.

**Backup limitations:** Supabase logical dumps do not contain Vault secrets, Storage object bytes, all Auth/Storage schema customizations, or migration history unless separately exported. Storage object content and project-level Auth/Edge Function settings require separate recovery procedures. The Phase 5.4 migration does not modify Auth or Storage schemas, but this limitation matters for full-project disaster recovery. A logical dump is not proof of a successful restore: perform a restore rehearsal against an isolated compatible PostgreSQL/Supabase environment before relying on it for disaster recovery.

The backup has **not** been created or restore-tested as part of this preparation phase. Therefore the production DDL gate remains closed.

## Preflight checklist

Before scheduling the migration, verify all of the following again against the live project:

- [ ] A fresh, off-repository backup exists; hashes are recorded; restore rehearsal completed or a documented recovery decision is approved.
- [ ] Remote migration ledger still ends at `20261231061601`; target migration is absent.
- [ ] The migration file reviewed in `main` has the expected version and checksum; no uncommitted or alternate SQL is being applied.
- [ ] Current public policies remain the 11 expected owner policies.
- [ ] Private owner configuration remains RLS + FORCE RLS with no client table grants or policies.
- [ ] OAuth Server and Dynamic Client Registration remain OFF.
- [ ] `auth.oauth_clients`, `auth.oauth_authorizations`, and `auth.oauth_consents` remain empty.
- [ ] The allowlist has no client IDs to approve (it will be created empty).
- [ ] No other production schema change or maintenance window conflicts with rollout.

Do not enable OAuth Server or DCR as part of this migration rollout. Do not alter JWT signing keys, owner binding, credentials, Edge Functions, sync RPCs, or existing data.

## Apply and verify — separate, explicitly authorized phase

When the backup gate is satisfied and production application is explicitly authorized, apply only the exact Phase 5.4 migration through the reviewed Supabase migration workflow. Do not run a hand-edited SQL variant.

Immediately verify:
1. The remote migration ledger contains `20261231073247`.
2. The allowlist table exists with RLS and FORCE RLS enabled, no RLS policies, no direct API-role table privileges, and zero rows.
3. The helper exists as `STABLE SECURITY DEFINER` with empty `search_path`; only `authenticated` can execute it, not `anon` or `PUBLIC`.
4. Exactly three additional policies exist: SELECT-only on `projects`, `tasks`, and `notes`. Total public policies become 14 (11 existing owner policies + 3 read-only policies).
5. Existing owner policies remain unchanged; all other public tables and sync/device RPC grants remain unchanged.
6. Supabase security/performance/health checks do not report a new finding caused by the migration.
7. Perform physical smoke tests on PWA and Android: sign-in/session persistence, project/task/note CRUD, offline creation, reconnect sync, and two-way convergence.

Since OAuth Server and DCR are OFF and the allowlist remains empty, live OAuth client access is intentionally not part of this production migration verification. Test the approved/unapproved OAuth claim cases in the local SQL regression suite until the later activation gate is passed.

## Rollback plan

The migration is additive and the allowlist must remain empty during rollout. If verification fails before OAuth clients are activated, prefer reversing only these new objects instead of restoring the whole database:

```sql
begin;

drop policy if exists "approved MCP read-only clients read own notes" on public.notes;
drop policy if exists "approved MCP read-only clients read own tasks" on public.tasks;
drop policy if exists "approved MCP read-only clients read own projects" on public.projects;

drop function if exists private.is_dashpie_readonly_oauth_client();
drop table if exists private.dashpie_oauth_readonly_clients;

commit;
```

Run this only after confirming the migration was applied and after explicitly deciding to roll it back. Do not use `CASCADE`. Do not revoke `USAGE` on schema `private`: it predates Phase 5.4 and is also needed by existing owner-guard functions.

If any allowlist entry has been created in a later phase, disable or remove that exact client first and verify the caller can no longer read data before dropping the function/table. If migration history and catalog state disagree, stop: inspect the ledger and catalog and reconcile them deliberately rather than blindly rerunning or editing migration history.

A full database restore is a disaster-recovery option, not the normal rollback for this additive RLS migration. Restoring an older backup can discard legitimate writes made after its recovery point and may cause downtime.

## Findings that remain separate

- Supabase currently reports **Leaked Password Protection Disabled** as a warning. This is an existing Auth setting, not introduced by Phase 5.4. Track it separately; do not silently change Auth settings during this database rollout.
- The INFO finding for `private.dashpie_owner_config` having RLS with no policies is intentional default-deny hardening.
- Existing unused-index and unindexed-FK INFO findings are not blockers for this additive migration; do not make unrelated performance changes in this phase.

## Exit criteria

Phase 5.5 preparation is complete when this plan is merged and reviewed. Production rollout remains blocked until the backup checklist is completed and an explicit apply authorization is given in the separate rollout phase.
