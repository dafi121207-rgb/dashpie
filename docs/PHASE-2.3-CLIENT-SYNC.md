# Phase 2.3 — Browser client sync engine

## Implemented

- Replaced the local-only adapter with an authenticated Supabase RPC adapter.
- Pushes pending Dexie outbox mutations in stable creation order, batches of at most 50, and reuses each mutation's stable idempotency key.
- Marks server-acknowledged mutations as synced; server conflicts and errors remain visible in the local outbox.
- Retries transport failures by returning the batch to pending and incrementing retry metadata.
- Pulls revision events using the persisted server cursor and applies clean remote records inside Dexie transactions.
- Never overwrites an entity with pending/syncing/conflicted local mutations. Pull cursor stops before the first blocked event so it can be retried after conflict resolution.
- Runs sync after authenticated app startup, on reconnect, every 60 seconds while online, and from the Sync Status modal.
- Refuses to sync a local workspace linked to a different owner account.

## Safety boundary

This is the first client integration, not proof of full multi-device convergence. If a remote event meets a dirty local entity, the engine deliberately stops at that event and preserves local data. Phase 2.4 must add durable server-version retention and an explicit conflict-resolution flow before the cursor can safely progress through those conflicts.

## Manual verification still required

- Sign in with the actual owner account on two physical devices.
- Create/edit a task, project and note on device A; verify device B receives them.
- Edit the same note on both devices while offline; verify neither version is silently lost.
- Test refresh-token expiry, revoked device, airplane mode, and browser process termination.
