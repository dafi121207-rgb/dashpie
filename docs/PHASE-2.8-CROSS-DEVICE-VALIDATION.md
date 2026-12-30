# Phase 2.8 — Final cross-device validation

## Scope

Phase 2.8 strengthens deterministic client-side validation for the remaining reliability gates. It does not claim to replace physical laptop + Android testing.

## Automated coverage added

- **Interrupted push / process restart:** a mutation persisted as `syncing` before an app interruption is picked up on the next database open and retried with its original idempotency ID.
- **Session preflight:** missing owner session and thrown refresh/session errors are persisted as `syncState.lastError`, preventing a false `Synced` indicator.
- **Refreshed token:** push and pull RPCs use the current restored access token rather than a stale token.
- **Ambiguous network outcome:** when the server may have committed but the client lost the response, a retry reuses the same mutation ID so the server can de-duplicate it.
- **Mutation-level rejection:** a server result with status `error` produces an overall sync error instead of a false success.
- **Revoked device:** a server-side 403 response is surfaced as an actionable sync error and retained for the status UI.
- **Concurrent edits:** a stale push result preserves the local record and records the returned server record as a durable unresolved conflict.
- **Clock skew / dependency ordering:** project creates are pushed before dependent task creates even when local wall-clock timestamps disagree.
- Existing tests continue to cover offline queue retention, clean remote pull/cursor persistence, dirty-entity conflict handling, and Dexie close/reopen persistence.

Tests use isolated fake IndexedDB databases and mocked Supabase RPC responses. No production Supabase workspace rows are created, updated, deleted or replayed by this validation suite.

## Code hardening

- Persist auth/session/configuration preflight failures to the local sync state.
- Include failed outbox mutation results in the overall `syncNow()` result.
- Keep error state until a later successful sync clears it.
- Keep unresolved conflict precedence over ordinary transport errors.

## Physical validation still required

The following tests must still be run on the actual Windows laptop and Android phone before the Phase 2 gate is fully closed:

1. Put both devices in airplane mode, create different notes/tasks, then reconnect and confirm convergence.
2. Edit the same note on both devices while offline; verify both versions appear in the conflict resolver and confirm Keep Local, Use Server and Merge separately.
3. Force-close the PWA/browser during an active sync; reopen and confirm no mutation is lost or duplicated.
4. Let the access token expire, reconnect, and confirm refresh/re-auth behavior.
5. Revoke one device from the other device; confirm the revoked device cannot push and can recover without losing its local database.
6. Change one device clock significantly; confirm dependency ordering and event cursors are unaffected.
7. Inspect both devices' Sync Status after each scenario and confirm queued/failed/conflict counts match the actual state.

**Phase 2.8 gate:** automated checks passing plus the physical matrix above completed. Until then, report automated validation as complete and physical multi-device validation as pending.
