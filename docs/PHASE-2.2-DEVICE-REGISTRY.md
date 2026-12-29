# Phase 2.2 — Owner device registry

**Migration:** `20261229202000_dashpie_device_management_rpc.sql`

## Implemented

- Authenticated owners can list registered devices through `dashpie_list_devices()`.
- Owners can revoke a device through `dashpie_revoke_device(device_id)`.
- Device listing returns label, platform, app version, last-seen timestamp and revocation timestamp; it does not expose the owner's user ID.
- Device sessions are now read-only through direct REST table access. INSERT/UPDATE/DELETE are denied to `authenticated`; the push RPC maintains last-seen metadata and the device-management RPC performs revocation.
- Exposed API endpoints are `SECURITY INVOKER` wrappers; owner-checked SECURITY DEFINER implementations remain in the non-exposed `private` schema.

## Revocation behavior

A revoked device is rejected by `dashpie_push_mutations` and cannot silently re-register itself through the push path. Revocation is a server-side control; a future UI must make the currently selected device and its consequences clear before sending the request.

## Remaining

- Add a Devices panel in Dashpie Sync Status.
- Display current device and last-seen timestamps.
- Require a deliberate confirmation before revoking another device.
- Provide a safe recovery path for an owner who accidentally revokes the active device.
- Verify behavior with two real owner sessions.

This is device-registry API support, not end-to-end multi-device synchronization.
