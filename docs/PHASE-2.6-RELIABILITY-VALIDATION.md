# Phase 2.6 — Reliability and multi-device validation

## Automated coverage added

The browser sync adapter now accepts injected transport, auth-session, connectivity and Supabase endpoint dependencies. Production defaults remain the existing browser APIs and Supabase configuration; dependency injection exists to make failure behavior deterministic in CI without owner credentials.

src/__tests__/cloudSyncReliability.test.ts covers:

1. Offline mode: no RPC is attempted and queued local mutations remain pending.
2. Transport interruption: a failed push returns the mutation to pending, increments retry metadata, and the next attempt reuses the exact same client mutation ID.
3. Remote pull: a clean server event is applied to Dexie and the server revision cursor is persisted.
4. Concurrent local/remote edit: the local record is not overwritten; both snapshots are persisted as an unresolved conflict and the cursor advances only after the conflict is durable.
5. Restart persistence: closing and reopening the IndexedDB database preserves local data, outbox identity/status and the pull cursor.

## Reliability invariants

- Local edits are committed to Dexie and the outbox before any network operation.
- Offline mode never clears or acknowledges queued mutations.
- Retries reuse the original clientMutationId; the server ledger remains the idempotency authority.
- Pull progress uses server revisions, not client wall-clock timestamps.
- A remote event colliding with dirty local state is captured as a durable conflict before the pull cursor advances.
- Revoked-device sync is rejected by the server RPC; local workspace data is retained so the owner can recover using a replacement device identity.

## Physical-device gate — still required

CI cannot prove real browser lifecycle or Android network behavior. Complete this matrix on the actual Windows laptop and Android phone before declaring Phase 2 fully validated.

| Scenario | Laptop | Android | Expected result |
|---|---|---|---|
| Create/edit while online | Required | Required | Other device receives the change |
| Airplane mode, edit, reconnect | Required | Required | Queued changes sync once after reconnect |
| Force-close during push | Required | Required | Retry is idempotent; no duplicate entity |
| Edit same Note offline on both | Required | Required | Conflict UI preserves both versions |
| Device clock ahead/behind | Required | Required | Server revision ordering remains correct |
| Revoke one device from the other | Required | Required | Revoked device cannot push or pull |
| Recover revoked device | Required | Required | New device identity syncs; local data remains |
| Refresh-token expiry | Required | Required | Session refresh or clear re-authentication path |

## Completion criteria

Phase 2.6 is implemented and its deterministic automated tests are in CI. The overall Phase 2 gate remains open until the physical-device matrix above is executed and recorded. Do not label full multi-device validation complete before that evidence exists.
