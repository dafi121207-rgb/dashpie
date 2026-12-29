# Phase 2.5 — Device management UI

## What is implemented

- Added an owner-only device panel reachable from Sync & Storage Status.
- Lists server-registered devices with device ID, label, platform, app version, last-seen timestamp, and revoked state.
- Marks the local device as **This device**.
- Revoking another device requires a two-step confirmation.
- The currently active device cannot revoke itself from the UI, preventing accidental lockout.
- If the current device was revoked elsewhere, the owner can create a replacement device identity.
- Device recovery only rotates the local device ID and updates the local device-session record; it does not clear Dexie, notes, projects, tasks, or the pending outbox.
- Every sync sends an empty-capable push batch first, which registers/touches the device even when there are no pending mutations. A recovered identity is therefore registered on the next successful sync.
- Owner device list/revoke RPCs are the existing server-side functions from Phase 2.2; no new secrets or privileged client keys are introduced.

## Recovery behavior

1. The owner opens Sync Status → Manage devices.
2. If the current device is shown as revoked, choose **Recover this device** and confirm.
3. Dashpie creates a new local device ID while retaining all local workspace data and the last pull cursor.
4. When online, the sync engine registers the new device identity. The revoked historical device remains visible as revoked.

## Verification

- The server-side registry/revoke API had already passed PostgreSQL smoke tests in Phase 2.2.
- Added a client test that rotates a revoked device identity and verifies the workspace and pending outbox remain intact.
- GitHub Actions CI must pass typecheck, tests, and production build.
- Actual owner-session and multi-device revoke/recovery behavior still requires a real device test.
