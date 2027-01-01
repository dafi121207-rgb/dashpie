# Phase 5.9C — In-app task proposal review

**Status:** implementation prepared for review against `main`. No production migration or grant has been enabled.

## Delivered scope

- Add a dedicated MCP Task Proposals entry in the Dashpie utility rail and mobile action area.
- Show a bounded list of the owner's proposals, including the operation, exact stored payload, target task/version, originating OAuth client, creation time, expiry, and lifecycle state.
- Require a second explicit confirmation before either approving or rejecting a pending proposal.
- Show terminal outcomes and a compact decision history; provide manual refresh.
- Add owner-session RPC functions to list and decide proposals.
- Keep all approval decisions out of MCP. A proposal cannot approve itself or be approved through an OAuth client token.

## Approval transaction and trust boundary

The public RPC wrappers are SECURITY INVOKER. Their private implementations are SECURITY DEFINER with an empty search path, and require:

1. An authenticated user matching the configured single Dashpie owner.
2. No top-level OAuth `client_id` claim. This explicitly rejects MCP OAuth sessions even if the token subject matches the owner.
3. A proposal row belonging to that owner, locked with `FOR UPDATE`.
4. A pending state and an unexpired proposal.
5. A valid SHA-256 digest matching the immutable operation, target, base version, and stored JSON payload.
6. A project association that remains active, non-deleted, and non-archived at approval time.
7. For updates, a fresh locked read of the task, requiring the task to remain non-deleted and at the reviewed base version.

The approval function invokes the canonical `private.dashpie_push_mutations` sync path inside the same database transaction. This preserves task version checks, sync mutation idempotency, server revision events, and the event feed consumed by PWA, Windows, and Android. The proposal's terminal state and audit record commit together with the canonical mutation. A row lock and stable per-proposal mutation id make repeated or concurrent decisions one-time and replay-safe.

New task proposals receive a server-generated task ID only when approved. Update proposals retain their target ID. If the current task version has changed, the proposal becomes `conflict`; the task is not overwritten.

## Lifecycle

- `pending` → `applied`: owner approved and canonical sync mutation succeeded.
- `pending` → `rejected`: owner declined the proposal.
- `pending` → `expired`: expiry elapsed before a decision.
- `pending` → `conflict`: target task version or project association is no longer valid.
- `pending` → `failed`: payload integrity or canonical mutation failed.

Terminal states are not reopened by another decision. Listing expires old pending entries and emits metadata-only audit events.

## Audit and privacy

Audit records include the owner actor, proposal ID, operation, OAuth client ID, outcome, and a bounded error reason/code where relevant. They do not contain access tokens, refresh tokens, JWTs, or raw proposal bodies. Task data itself follows the existing canonical sync event path; the audit ledger remains metadata-oriented.

The canonical sync pipeline attributes an MCP-approved task write to the active Dashpie device ID supplied by the authenticated app session. The normal device registration/revocation rules therefore remain in effect, and no synthetic device entry is created. It does not use a service-role client or expose generic CRUD.

## Validation

`supabase/tests/task_proposal_review_test.sql` exercises owner-only listing and decisions, direct private-table denial, rejection, a successful canonical create, replay idempotency, stale task version conflict, expiry, audit output, and denial of OAuth/MCP sessions.

The Supabase database workflow runs this regression test after a clean local migration replay. PWA, Android, and Windows builds are validated by their existing workflows. This branch is based directly on `main`, which already contains Phase 5.9B.

## Deployment boundary

- No migration is applied to the hosted Supabase project.
- The separate OAuth write-client grant remains empty and disabled by default.
- Phase 5.9B is already merged into `main`; this phase adds only the owner review and decision path.
- Do not enable or seed a write grant as part of this phase.
- Phase 5.9D remains the broader security/concurrency/regression acceptance gate; Phase 5.9E remains the separately approved deployment and live-acceptance gate.
