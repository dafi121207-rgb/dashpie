# Phase 5.2G — Private owner-config RLS hardening

**Status:** Migration prepared and catalog assertions included. This phase is safe to merge after CI passes; it does not apply anything to the hosted production database.

## Findings before remediation

Read-only inspection of production on 2026-12-31 found:

- `private.dashpie_owner_config` contains the single owner binding and is owned by `postgres`.
- The `private` schema is not included in the local Data API exposed-schema list.
- Direct table ACLs already grant no privileges to `PUBLIC`, `anon`, or `authenticated`.
- `private.is_dashpie_owner()` is a `SECURITY DEFINER` SQL function owned by `postgres`, with an empty `search_path`; only `authenticated` has EXECUTE.
- The owner-config table did **not** have RLS enabled. This is a defense-in-depth gap even though direct grants were already revoked.

## Remediation

Migration `20261231115600_dashpie_owner_config_rls_hardening.sql`:

1. Enables RLS on `private.dashpie_owner_config`.
2. Intentionally creates no RLS policies, so client roles cannot access rows.
3. Reasserts revocation of all direct table privileges from `PUBLIC`, `anon`, and `authenticated`.
4. Keeps schema USAGE and EXECUTE on `private.is_dashpie_owner()` for `authenticated`, because existing RLS policies and trusted RPCs call the function.
5. Adds migration-time assertions for RLS, zero policies, no direct CRUD grants, and preserved function access.

The helper remains a narrow boolean owner check. Its fixed empty `search_path` is retained. The production owner binding row is not changed or copied into migration source.

## Validation and rollout boundary

The Supabase Database Baseline workflow replays the migration against a fresh local PostgreSQL 17 database. The migration's `DO` assertions fail the replay if the table is not private/locked down or if required helper execution was accidentally removed.

This change is deliberately **not applied to production** in this phase. Before production rollout, preserve the owner binding and run the normal owner login + sync smoke test against the migration in a controlled environment. No production data, Auth setting, OAuth Server setting, DCR setting, or JWT signing key is changed by this PR.

## Remaining security gate

Phase 5.2H separately adds the OAuth `client_id` default-deny check to the owner guard and verifies the same boundary across workspace RLS policies and privileged RPCs. This phase does not enable OAuth.
