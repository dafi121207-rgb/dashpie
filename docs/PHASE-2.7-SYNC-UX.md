# Phase 2.7 — Sync status and activity UX

## Implemented

- The top-bar indicator now reflects the actual in-flight `Syncing` state.
- Transport/session errors stored in `syncState.lastError` surface even when no individual outbox row has failed.
- Offline status takes precedence over a stale network error, making it clear that edits continue to be stored locally.
- Unresolved conflicts remain the highest-priority actionable state.
- Sync Status shows queued, failed and conflict counts, last successful sync time, cloud configuration and connectivity.
- A clear last-error panel explains that the local workspace remains available and gives the owner a manual retry action.
- The activity list shows recent entity operations, timestamps, mutation status, retry count and safe error details.
- The existing Dashpie dark/lime design tokens and layout language are retained; the metrics adapt to two columns on narrow screens.

## Verification

- Unit tests cover Offline vs stale error, transport/session errors without a failed mutation, Syncing state, and conflict priority.
- CI runs typecheck, all repository tests and production PWA build.
- No sync test writes to or deletes live Supabase workspace data.

## UX status semantics

1. Conflict — a local/server version decision is required.
2. Offline — edits remain local and retry when connectivity returns.
3. Syncing — a sync pass is currently in progress.
4. Sync error — an auth, transport or mutation failure needs attention.
5. Local only — cloud is not configured for this profile.
6. Pending — changes are queued for server confirmation.
7. Synced — no pending/error/conflict work remains and a successful pass has completed.

The status is informational; the IndexedDB outbox remains the durable source of truth for local pending changes.
