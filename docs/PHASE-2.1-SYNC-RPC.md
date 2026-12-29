# Phase 2.1 — Server-side sync RPC foundation

**Branch:** `phase-2.1/server-sync-rpc`  
**Migrations:**
- `20261229200000_dashpie_server_sync_rpc.sql`
- `20261229201000_dashpie_private_rpc_implementations.sql`

## What this change establishes

- `dashpie_push_mutations(device_id, mutations)` accepts batches of up to 50 outbox mutations.
- The exposed `public` RPC wrappers are `SECURITY INVOKER`; the owner-checking implementations are moved into the non-exposed `private` schema as `SECURITY DEFINER` functions.
- Each implementation verifies the authenticated user against the private single-owner allowlist.
- Mutations are processed in request order and wrapped in a database transaction.
- The unique `(user_id, client_mutation_id)` ledger key makes repeat requests idempotent.
- Each update locks the current row and checks `baseVersion`; a mismatch returns `conflict` plus the current server record instead of overwriting it.
- Server row triggers append revision events. The RPC returns a server-generated cursor.
- `dashpie_pull_events(after_revision, limit)` returns ordered owner-scoped events with a string cursor to avoid JavaScript integer precision loss.
- Direct client INSERT/UPDATE/DELETE permissions are removed from `sync_mutations` and `sync_events`; authenticated clients retain SELECT access and call the public invoker wrappers instead.
- The trigger writes the revision log as a fixed-search-path SECURITY DEFINER function so clients cannot forge events.

## Push contract

Call `POST /rest/v1/rpc/dashpie_push_mutations` with a valid owner JWT:

```json
{
  "p_device_id": "stable-device-uuid",
  "p_mutations": [
    {
      "clientMutationId": "stable-outbox-mutation-uuid",
      "entityType": "note",
      "entityId": "local-note-id",
      "operation": "update",
      "baseVersion": 2,
      "payload": {
        "id": "local-note-id",
        "title": "Meeting notes",
        "body": "Markdown body",
        "projectId": null
      }
    }
  ]
}
```

Each result is one of `applied`, `conflict`, or `error`. Replaying an applied mutation ID returns its stored result instead of applying it a second time. A failed transient mutation can be retried with the same ID; a version conflict must be resolved locally and submitted as a new mutation.

## Pull contract

Call `POST /rest/v1/rpc/dashpie_pull_events` with `p_after_revision` (decimal string/number) and `p_limit` (1–250). The response contains ordered events and `nextCursor` as a decimal string. The cursor is based on server revisions, not device timestamps.

## Explicitly not complete

This migration provides the trusted server protocol. It does **not** activate end-to-end sync in the React app by itself. Still required:
- Wire the browser client to the push/pull RPCs using the signed-in session.
- Order local outbox mutations oldest-first and mark acknowledgements in Dexie.
- Apply pull events atomically to Dexie while preserving dirty local records.
- Store both local and server versions for conflicts and add conflict-resolution UI.
- Add device list/revocation controls and multi-device tests.
- Test real owner sign-in and a two-device round trip with actual app sessions.

Do not label Phase 2 complete until the UI/client integration and data-convergence tests pass.
