# Phase 5.2F — Supabase local baseline recovery

**Status:** Recovered and reviewed from the live migration history. No production schema, data, Auth setting, JWT key, or migration history was changed.

## Source of truth

The seven SQL files in `supabase/migrations/` were recovered from the production project's `supabase_migrations.schema_migrations` records, using each row's stored `statements` array. The source versions and names are:

| Version | Migration |
| --- | --- |
| `20261229151749` | `dashpie_phase_2_owner_sync_schema` |
| `20261229151819` | `dashpie_phase_2_security_and_fk_indexes` |
| `20261229152554` | `dashpie_single_owner_access_guard` |
| `20261229152614` | `dashpie_remove_duplicate_audit_policy` |
| `20261229154912` | `dashpie_server_sync_rpc` |
| `20261229155058` | `dashpie_private_rpc_implementations` |
| `20261229155349` | `dashpie_device_management_rpc` |

Migration statements are preserved in order. The one deliberate local-baseline adjustment is in `20261229152554_dashpie_single_owner_access_guard.sql`: the production owner UUID seed was removed from the committed SQL. That UUID is environment-specific account data, not schema. The migration still creates the private owner-config table and owner-check function; a local owner must be provisioned separately.

The base repository also contained seven legacy migration files with versions `20261229160000`, `20261229161000`, `20261229162000`, `20261229163000`, `20261229200000`, `20261229201000`, and `20261229202000`. None appears in the live migration ledger. They duplicated the base schema, security/index and owner-guard changes, audit-policy cleanup, sync RPC implementation, private RPC move, and device-management RPC. Their presence after the seven recovered migrations caused clean local replay failures. All seven have been removed from the active migration directory. The seven migrations listed above are the complete production ledger for this project.

No production rows or secrets were exported. There is intentionally no production `seed.sql`.

## Live schema review

Read-only catalog inspection on 2026-12-31 confirmed:

- PostgreSQL server version: **17.12**.
- Ten application tables in `public`: `audit_events`, `dashboards`, `device_sessions`, `notes`, `profiles`, `projects`, `sync_events`, `sync_mutations`, `tasks`, and `widget_instances`.
- One owner configuration table in the non-exposed `private` schema: `dashpie_owner_config`.
- Primary keys, owner-scoped foreign keys, unique constraints, version checks, status checks, and the composite FK indexes are present.
- Five row-trigger groups capture INSERT/UPDATE/DELETE events for dashboards, widgets, projects, tasks, and notes.
- Private implementations exist for owner verification, sync push/pull, and device listing/revocation. Public RPC wrappers are invoker functions.
- Current grants/policies were inspected separately; the OAuth `client_id` default-deny work remains in Phase 5.2H.

The production project also has a Supabase `ensure_rls` event trigger backed by `public.rls_auto_enable()`. This helper/event trigger is not created by the seven application migration records and is absent from the standard local database bootstrap. Migration 2 therefore wraps its EXECUTE revoke in a catalog existence check: the revoke still runs on a hosted schema where the helper exists, while a clean local replay does not depend on this platform-only object. This is a local-baseline portability adjustment; it does not create, drop, or alter the hosted event trigger.

Installed production extensions observed: `pg_stat_statements`, `pgcrypto`, `plpgsql`, `supabase_vault`, and `uuid-ossp`. The application migration explicitly installs `pgcrypto`; the others are Supabase environment extensions.

## Local CLI configuration

`supabase/config.jsonc` uses the current JSONC config format. It sets the local Postgres major version to 17 and keeps the Data API schemas to `public` and `graphql_public`; do not add `private` to exposed API schemas.

It contains no production project reference, database password, service-role key, publishable key, JWT secret, or OAuth credentials. It is only a local stack configuration.

## Local validation procedure

Run these commands from the repository root on a machine with Docker and the Supabase CLI installed:

```bash
supabase --version
supabase start
supabase db reset
```

The reset is destructive to the **local Docker database only**. Never run `supabase db reset` against the hosted production project. Do not link the local CLI to production for this baseline check and do not run `supabase db push`.

After the local reset, create a disposable local Auth user in local Supabase Studio. Then bind only that test user to the local owner-config table in the **local** SQL editor:

```sql
insert into private.dashpie_owner_config (singleton, owner_user_id)
values (true, '<LOCAL_TEST_AUTH_USER_UUID>'::uuid)
on conflict (singleton) do update
set owner_user_id = excluded.owner_user_id;
```

Replace the placeholder with the disposable local Auth user's UUID. Do not use the production user's UUID. The owner seed is environment data and must remain outside versioned migrations.

## Safety boundary

Phase 5.2F did not modify the hosted database. Keep OAuth Server OFF, Dynamic Client Registration OFF, and the JWT signing-key configuration unchanged. Do not begin OAuth activation until Phases 5.2G and 5.2H and the exact consent deep-link test are complete.

## References

- [Supabase local development workflow](https://supabase.com/docs/guides/local-development/cli-workflows)
- [Supabase CLI: migration fetch](https://supabase.com/docs/reference/cli/supabase-migration-fetch)
- [Supabase CLI config format change](https://supabase.com/changelog/supabase-cli-config-jsonc-default)
