# Dashpie Data Model

## Local Dexie schema (implemented)

- `projects`: id, name, description, status, priority, dueDate, updatedAt, archived.
- `tasks`: id, title, status, priority, projectId, dueDate, updatedAt.
- `notes`: id, title, body, updatedAt.
- `widgets`: id, type, title, visible, order, size.

## Planned cloud schema (not implemented)

- `profiles`: id references auth user, display_name, created_at.
- `dashboards`: id, user_id, name, is_default, timestamps, version, deleted_at.
- `widget_instances`: id, dashboard_id, user_id, widget_type, layout_json, config_json, sort_order, version, deleted_at.
- `projects`: id, user_id, name, description, status, priority, start_date, due_date, timestamps, version, deleted_at.
- `tasks`: id, user_id, project_id, title, description, status, priority, due_at, timestamps, version, deleted_at.
- `notes`: id, user_id, project_id, title, content_md, timestamps, version, deleted_at.
- `sync_mutations`: id, user_id, client_mutation_id, entity_type, entity_id, operation, base_version, payload_json, status, created_at, applied_at.
- `audit_events`: id, user_id, actor, action, entity_type, entity_id, metadata_json, created_at.

Every user-owned cloud table must have Row Level Security policies. Do not put a Supabase service-role key in client code.
