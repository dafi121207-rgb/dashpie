# Phase 5.2I — Production database migration rollout

## Result

The production database hardening is applied and verified. The migration rollout brought the two security migrations that were still missing from production into the remote migration ledger.

Project: `dbqobifiivrnumycfgqo` (Dashpie, `ap-northeast-1`, PostgreSQL 17.12, `ACTIVE_HEALTHY`).

## Applied migrations

The Supabase migration ledger records these versions:

1. `20261231061454_dashpie_oauth_client_default_deny`
2. `20261231061601_dashpie_harden_private_owner_config`

The repository migration filenames must use these exact remote versions so a later `supabase db push` does not try to replay already-applied SQL. The migration replay order is therefore OAuth-client default-deny first, then forced RLS on the private owner-config table. Both migrations are idempotent and the final catalog state is verified below.

## Production verification

- `private.dashpie_owner_config` remains owned by `postgres`.
- RLS and FORCE RLS are both enabled.
- No RLS policies exist on the private owner-config table (default deny).
- `anon` and `authenticated` have no direct SELECT or INSERT privilege on that table.
- PUBLIC has no direct SELECT/INSERT/UPDATE/DELETE table grants.
- `private.is_dashpie_owner()` remains `SECURITY DEFINER` with an empty `search_path`.
- `authenticated` can execute the owner guard; `anon` cannot.
- A transaction-scoped synthetic OAuth claim containing `client_id` returned `false` from the owner guard; the transaction was rolled back.
- `auth.oauth_clients`, `auth.oauth_authorizations`, and `auth.oauth_consents` each contain zero rows.
- The Supabase project remains `ACTIVE_HEALTHY`.

## Scope and remaining acceptance

No OAuth Server or Dynamic Client Registration setting was enabled. No JWT signing key, owner binding, or workspace row was changed by this rollout.

**Owner-confirmed physical smoke test: PASS.** After the production migrations were applied, the owner tested both the live PWA and Android app. Both remained usable and cross-device synchronization worked in both directions. The separate clean-session OAuth consent deep-link test remains pending. Keep OAuth Server and DCR disabled until that route-level test and the remaining OAuth security gates are complete.

## Outstanding Supabase warning

The Supabase security check still reports **Leaked Password Protection Disabled**. This is separate from the database migrations above and requires an Auth password-security setting change in the Supabase Dashboard; it was not changed in this phase.
