# Phase 5.9B — Pending task proposals

**Status:** implementation branch; proposal backend only. No production migration or OAuth grant is enabled by this phase.

## Scope delivered

- A separate private `dashpie_oauth_write_clients` allowlist, independent of the read-only OAuth allowlist. Its table is empty by default and `enabled` defaults to false.
- A private `dashpie_task_proposals` ledger with owner/client binding, strict operation constraint, immutable normalized payload snapshot, SHA-256 payload digest, idempotency request key, 10-minute expiry, and lifecycle status.
- A narrow `dashpie_create_task_proposal` RPC. It requires the signed-in Dashpie owner, a verified top-level OAuth `client_id`, and a matching enabled write grant. It validates task fields and project ownership. The RPC can only insert into the private proposal ledger; it never inserts or updates `public.tasks`.
- MCP tools `dashpie_propose_task_create` and `dashpie_propose_task_update`. Both use strict input schemas and return proposal metadata, not a claim that a task was created.
- Repeated requests with the same client/request key and identical payload return the original proposal. Reusing a key with a different payload is rejected.

## Security properties

- Read-only OAuth grants remain unchanged and do not imply write-proposal access.
- No service-role key, generic CRUD tool, direct task mutation, delete, bulk operation, or MCP approval tool is introduced.
- Proposal ledger and write-grant tables have forced RLS and no privileges for `public`, `anon`, or `authenticated`.
- Proposal RPC is owner-bound and checks the separate grant in the database, so an Edge Function schema check is not the authorization boundary.
- Task update proposals require the current task `baseVersion`; stale versions are rejected and must be refreshed before a new proposal.
- Project associations must reference an active, non-archived project owned by the same Dashpie owner.

## Validation still required

- Run Edge Function Deno tests and the repository CI/typecheck.
- Replay the migration in a disposable local Supabase database and inspect function/table privileges and catalog state.
- Add database integration tests for disabled/unknown/read-only-only client denial, owner binding, malformed payloads, project isolation, stale versions, idempotent replay, and direct table denial.
- Phase 5.9C must add owner-only review and atomic approval/rejection. Until then, proposals remain pending and cannot be applied.
- Production deployment and insertion/enabling of any write-grant row are out of scope. Do not enable the write grant as part of this phase.

## Files

- Migration: `supabase/migrations/20261231120000_dashpie_mcp_task_proposals.sql`
- MCP tools: `supabase/functions/dashpie-mcp/index.ts`
- Design contract: `docs/PHASE-5.9A-WRITE-AUTHORIZATION-DESIGN.md`
