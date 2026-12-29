# Phase 2.4 — Conflict retention and resolution

## What is implemented

- Dexie schema v3 adds a `syncConflicts` store. Existing v2 workspace data, outbox mutations, and device state are preserved during upgrade.
- The sync engine stores both local and normalized server snapshots whenever a push response returns a version conflict or a pulled server event collides with a dirty local entity.
- Conflict records retain entity type/ID, original base version, local/server versions, server revision, both JSON snapshots, and resolution metadata.
- An unresolved conflict does not overwrite the current local entity.
- The pull cursor advances only after a remote event has been applied or a durable conflict snapshot has been written.
- Conflict resolution offers:
  - **Keep local:** rebase the latest local record as a new mutation with `baseVersion = serverVersion`.
  - **Use server:** replace the local entity with the preserved server version.
  - **Merge note:** edit a combined title and Markdown body, then enqueue the merged record against the server version.
- Old queued mutations for the resolved entity are marked `superseded` so they cannot replay with stale base versions.
- Resolved conflict snapshots remain in the local conflict store for inspection/audit.

## Data safety

- Conflict snapshots are stored locally before the pull cursor acknowledges the event.
- No conflict is auto-resolved.
- The local workspace is never cleared during the v2→v3 upgrade.
- The owner explicitly chooses which record becomes current.

## Verification

- Added tests for v2→v3 migration, snapshot retention, Keep local rebasing, Use server, Notes merge, and superseded outbox mutations.
- GitHub Actions CI must pass typecheck, tests, and production build.
- Real cross-device simultaneous-edit behavior still needs a manual test with two authenticated devices.
