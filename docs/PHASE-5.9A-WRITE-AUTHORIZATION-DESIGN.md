# Phase 5.9A — MCP write authorization and approval design

**Status:** design baseline; no application code, database migration, OAuth setting, allowlist row, or production deployment is changed by this phase.  
**Scope:** establish the security contract for narrowly scoped MCP writes before implementation.

## 1. Decisions

1. **MCP write calls create proposals; they never mutate workspace records directly.** A successful proposal tool response means only that a pending request was recorded.
2. **Approval happens inside the authenticated Dashpie application.** The owner must review the exact action and proposed field values, then explicitly approve or reject it. There is no MCP approval tool and no model-supplied `confirm: true` escape hatch.
3. **The existing read-only OAuth allowlist remains read-only.** A read-only client is never silently upgraded. Write capability is a separate, disabled-by-default server-side grant, keyed by the verified top-level OAuth `client_id`.
4. **No service-role database client and no generic table CRUD.** The MCP Edge Function continues to use its request-scoped Supabase user client and verified JWT claims. A purpose-specific database RPC is the only path for creating a pending proposal.
5. **Approved changes must reuse the existing canonical sync mutation protocol.** Preserve owner checks, entity validation, optimistic `baseVersion`, idempotency, server revisions, and sync events. Do not implement a second direct INSERT/UPDATE path from the MCP handler.
6. **Start with task create/update only.** No task delete, bulk operations, project/note writes, arbitrary SQL, shell, or filesystem tools in the first release.

## 2. Trust boundaries

### Proposal creation

The MCP handler must:

- Require a valid Bearer JWT and verify it with Supabase `auth.getClaims()`.
- Read only the server-verified, top-level `client_id`; never trust `user_metadata`, tool arguments, or stored workspace text as authorization input.
- Require a separate enabled MCP write grant for that exact client ID. An entry in `private.dashpie_oauth_readonly_clients` grants no write capability.
- Use `withSupabase({ auth: "user" })`, with PostgreSQL RLS and owner binding as final data boundaries.
- Submit only a validated, bounded task proposal through a purpose-specific RPC. Never expose pending-request table access to PostgREST callers.
- Return a request ID and expiry, not a claim that the workspace task was created.

### Owner approval

Approval must originate from the signed-in Dashpie owner UI, not from an MCP request. The server must independently verify the owner session and ownership of the pending request. The UI must display the exact operation, task identity or proposed title, project association, each changed field and value, expiry, and originating OAuth application/client. Workspace text is untrusted content and must not be rendered as executable instructions.

The approval decision must be bound to the immutable proposal snapshot (including its payload hash and base version). Editing the proposal creates a new request; it does not alter the request already awaiting approval.

## 3. Proposed request lifecycle

Use a private, server-owned request ledger. The following is a logical model, not a migration contract yet:

| Field | Purpose |
| --- | --- |
| `id` | Unpredictable UUID identifying one proposal |
| `user_id` | Immutable owner binding |
| `oauth_client_id` | Verified client that submitted the proposal |
| `operation` | Allowlisted operation: `task.create` or `task.update` |
| `entity_id` | Existing task ID for updates; absent for creates |
| `payload_json` | Validated, normalized proposal payload |
| `payload_hash` | Server-computed digest of the immutable payload |
| `base_version` | Expected task version for updates |
| `status` | `pending`, `applied`, `rejected`, `expired`, `conflict`, or `failed` |
| `expires_at` | Short server-generated expiry; initial target is 10 minutes |
| `mutation_id` | Stable idempotency key derived from or uniquely bound to this request |
| `created_at`, `decided_at`, `applied_at` | Server timestamps |

The ledger belongs in a non-exposed/private schema with no direct API-role table privileges. Do not put bearer tokens, refresh tokens, secrets, or full credentials in it.

### State transitions

```text
pending ── owner approves + mutation succeeds ──> applied
pending ── owner rejects ───────────────────────> rejected
pending ── expiry reached ──────────────────────> expired
pending ── base version no longer matches ──────> conflict
pending ── validated execution fails ───────────> failed
```

Only a pending request can be decided. Approval and mutation consumption must be one atomic, one-time server operation. Replaying the approval request must return the stored terminal result without applying a second mutation. A conflict requires a fresh proposal and a fresh owner review; never silently rebase an approved change.

## 4. Approval execution contract

Implement a narrow owner-session RPC or equivalent trusted server operation with these guarantees:

1. Lock the pending request and verify owner, status, expiry, and immutable payload hash.
2. Verify that the caller is the Dashpie owner session. The MCP client cannot call this path using its OAuth token.
3. For updates, compare the requested `base_version` with the current canonical task version. Return and record a conflict when stale.
4. Consume the proposal exactly once using a stable idempotency key.
5. Apply the mutation through the existing trusted sync mutation implementation (or a thin internal wrapper around that same implementation). Preserve its validation, owner checks, version checks, idempotency ledger, revisions, and sync event generation.
6. Record the final outcome and append an audit event in the same transaction where possible. The database must not leave a request marked applied if its workspace mutation rolled back.
7. Return a minimal result to the app: request ID, terminal state, entity ID, resulting version/revision, and a safe error code where applicable.

The implementation must first inspect the current migration/RPC signatures and reuse the actual deployed contract. Do not assume the documentation's historical migration paths or invent a new mutation shortcut.

## 5. Initial tool and payload scope

The first write-enabled MCP release may expose only:

- `dashpie_propose_task_create`
- `dashpie_propose_task_update`

Tool schemas must be strict and reject unknown keys. Normalize and validate fields against the existing Dashpie task domain model and database constraints; implementation must read the current source-of-truth enums and length limits rather than inventing them.

Initial write scope is limited to one task per proposal. For task updates, only explicitly supplied fields may change. Require a current task ID and base version. Verify any project association belongs to the same owner and is eligible for the requested association. Limit text lengths and total payload size. No bulk arrays, delete, archive, or cascading project operation.

A read-only status tool may expose the caller's own proposal status, filtered by the same verified `oauth_client_id`; it must not expose another client's pending requests. The Dashpie UI remains the source of truth for approval.

## 6. Audit and privacy requirements

Use the existing audit-event model where it can record the lifecycle safely; extend it only through a reviewed migration. Record:

- actor class (`mcp_client` for proposal, `owner` for decision),
- OAuth client ID (never an OAuth token),
- request ID, operation, entity type/ID,
- transition/outcome, server timestamp, and safe failure code,
- payload digest and changed field names where useful.

Do not log full note/task bodies, secrets, authorization headers, refresh tokens, or raw JWTs. Proposal payload storage is for the pending approval workflow, not for diagnostic logs. Audit records must be owner-scoped, non-forgeable by API clients, and unavailable to MCP read/write tools unless a later, separately reviewed feature explicitly needs them.

## 7. Required security and regression tests

Before enabling any production write grant, automated tests must cover:

- anonymous request, invalid JWT, missing `client_id`, and spoofed `user_metadata.client_id`;
- ordinary PWA/Android owner JWT without OAuth `client_id`;
- unknown, disabled, and read-only-only OAuth client IDs;
- owner isolation and cross-client proposal/status isolation;
- attempted direct table access and attempted approval through MCP;
- unsupported operations/fields, malformed IDs, oversized payloads, invalid enums, and invalid project association;
- exact snapshot/hash binding and expiry;
- stale base version, duplicate proposal submission, duplicate approval, concurrent approvals, and replay after a terminal state;
- transactional consistency between task mutation, sync idempotency/revision events, request state, and audit event;
- no audit/token/body leakage in returned errors or logs;
- unchanged PWA, Windows, Android, existing read-only MCP, RLS, sync, and OAuth grant-revocation behavior.

Keep the existing read-only MCP negative tests and RLS regression suite intact.

## 8. Delivery sequence and production gate

- **5.9A — Design:** this document and roadmap update only.
- **5.9B — Proposal backend:** separate write grant, private request ledger, strict proposal RPC and two proposal tools; no workspace writes.
- **5.9C — Owner approval:** review UI, owner-only atomic approval/rejection path, canonical sync mutation reuse, and audit trail.
- **5.9D — Security validation:** SQL/RLS, Edge Function, replay/concurrency, and PWA/Windows/Android regression tests.
- **5.9E — Controlled rollout:** deploy only after review and tests; keep all write grants disabled until a separately approved live acceptance. Verify disable/revocation as an immediate write barrier.

Rollback is to disable the separate write grant. Do not alter the existing read-only allowlist, OAuth Server setting, DCR setting, JWT signing keys, or unrelated owner configuration as part of this design phase.

## 9. Explicit non-goals

CLI-Anything integration, generic CLI execution, shell/process access, arbitrary database access, raw SQL, project/note writes, task deletion, bulk mutation, and autonomous approvals are out of scope. MCP remains the AI protocol boundary; a future CLI adapter is independent of this authorization design.
