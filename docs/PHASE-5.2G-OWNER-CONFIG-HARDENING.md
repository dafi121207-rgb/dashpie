# Phase 5.2G — Private owner-config hardening

## Scope

Harden `private.dashpie_owner_config` without changing the owner identity, OAuth settings, JWT signing keys, workspace tables, or sync RPC behavior.

## Findings before remediation

- The owner binding table is in the non-exposed `private` schema.
- The schema had no client-role usage grant and the table had no direct grants to `PUBLIC`, `anon`, or `authenticated`.
- `private.is_dashpie_owner()` is owned by `postgres`, uses `SECURITY DEFINER`, and pins an empty `search_path`.
- The table did not have RLS enabled. Lack of direct grants already blocked API-role table access, but the table lacked defense-in-depth protection against a future accidental grant.

## Remediation

- Enable and force RLS on `private.dashpie_owner_config`.
- Revoke all direct table privileges from `PUBLIC`, `anon`, and `authenticated`.
- Add no client-facing policy: access is default-deny for client roles.
- Keep the existing postgres-owned owner-check function as the controlled read path. PostgreSQL superuser ownership allows this function to read the table while RLS is forced; its existing `auth.uid()` ownership predicate remains unchanged.

## Verification

The Supabase Database Baseline workflow replays migrations on a clean local database and runs catalog assertions for RLS/FORCE RLS, owner, direct grants, absence of client policies, and the helper's SECURITY DEFINER/empty-search_path properties.

## Production status

This phase changes repository migrations and automated tests only. It does not apply DDL to the hosted Supabase project. OAuth Server and Dynamic Client Registration remain OFF. Phase 5.2H separately handles OAuth `client_id` token denial at workspace table and RPC boundaries.
