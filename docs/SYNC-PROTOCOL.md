# Dashpie Sync Protocol — Design Only

Not implemented in v0.1.0.

1. Write to local IndexedDB in one transaction with an outbox mutation.
2. Assign a globally unique `client_mutation_id` to every mutation.
3. Push pending mutations in batches when authenticated and online.
4. Server validates user ownership and `base_version` and enforces idempotency.
5. Server returns canonical record plus revision; client marks mutation synced.
6. Pull changes after the last server cursor/revision.
7. Realtime notifications trigger a pull; they are not the source of truth.
8. Conflicts are retained for explicit resolution, never silently discarded.

Notes with concurrent content edits require a conflict UI or a merge flow. Task fields may be merged only when edits affect different fields. Deletes use tombstones/soft deletion.
