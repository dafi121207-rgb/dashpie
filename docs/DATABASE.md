# Dashpie Data Model

## Local Dexie schema (`dashpie-local`, version 2 — implemented)

Version 2 upgrades existing v0.1.0 (`version(1)`) browser profiles cleanly without data loss, backfilling `version`, `createdAt`, `updatedAtIso`, and `deletedAt` fields and creating a default dashboard and `syncState` row.

Core tables:
- `dashboards`: `id`, `name`, `isDefault`, `version`, `createdAt`, `updatedAt`, `updatedAtIso`, `deletedAt`
- `widgets`: `id`, `dashboardId`, `type`, `title`, `visible`, `order`, `colSpan`, `config`, `version`, `createdAt`, `updatedAt`, `updatedAtIso`, `deletedAt`
- `projects`: `id`, `name`, `description`, `status`, `priority`, `startDate`, `dueDate`, `archived`, `version`, `createdAt`, `updatedAt`, `updatedAtIso`, `deletedAt`
- `tasks`: `id`, `title`, `description`, `status`, `priority`, `projectId`, `dueDate`, `version`, `createdAt`, `updatedAt`, `updatedAtIso`, `deletedAt`
- `notes`: `id`, `title`, `body`, `projectId`, `version`, `createdAt`, `updatedAt`, `updatedAtIso`, `deletedAt`

Offline-first & observability tables:
- `syncMutations`: `id`, `&clientMutationId`, `entityType`, `entityId`, `operation`, `baseVersion`, `payloadJson`, `status`, `retryCount`, `errorMessage`, `createdAt`, `appliedAt`
- `syncState`: `id` (`'default'`), `deviceId`, `ownerId`, `cloudConfigured`, `lastCursor`, `lastSyncAt`, `lastError`
- `deviceSessions`: `id`, `label`, `platform`, `appVersion`, `lastSeenAt`, `revokedAt`
- `auditEvents`: `id`, `actor`, `action`, `entityType`, `entityId`, `metadataJson`, `createdAt`

All writes execute inside Dexie `rw` transactions writing both the entity change and a unique outbox mutation (`clientMutationId`) with optimistic `baseVersion`. Deletes use soft-delete tombstones (`deletedAt`), with restore and permanent delete actions in Trash.

## Planned cloud schema (Phase 2 — not yet deployed)

- `profiles`: id references auth user, display_name, created_at.
- `dashboards`: id, user_id, name, is_default, timestamps, version, deleted_at.
- `widget_instances`: id, dashboard_id, user_id, widget_type, layout_json, config_json, sort_order, version, deleted_at.
- `projects`: id, user_id, name, description, status, priority, start_date, due_date, archived, timestamps, version, deleted_at.
- `tasks`: id, user_id, project_id, title, description, status, priority, due_at, timestamps, version, deleted_at.
- `notes`: id, user_id, project_id, title, content_md, timestamps, version, deleted_at.
- `sync_mutations`: id, user_id, client_mutation_id, entity_type, entity_id, operation, base_version, payload_json, status, created_at, applied_at.
- `audit_events`: id, user_id, actor, action, entity_type, entity_id, metadata_json, created_at.

Every owner-owned cloud table must have Row Level Security policies bound to the single owner ID. Never put a Supabase service-role key in client code.
