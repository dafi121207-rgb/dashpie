-- Recovered from Supabase production migration history (20261229151819).
-- Review notes and local-only owner provisioning: docs/PHASE-5.2F-SUPABASE-BASELINE.md.

-- Dashpie Phase 2 hardening: index composite foreign keys and restrict the
-- pre-existing RLS auto-enable event-trigger function to database administrators.
create index if not exists widget_instances_dashboard_owner_fk_idx
  on public.widget_instances(dashboard_id, user_id);
create index if not exists tasks_project_owner_fk_idx
  on public.tasks(project_id, user_id) where project_id is not null;
create index if not exists notes_project_owner_fk_idx
  on public.notes(project_id, user_id) where project_id is not null;

-- This is an EVENT TRIGGER function (not an application RPC). Revoking direct
-- execution does not disable its registered DDL event-trigger invocation.
revoke execute on function public.rls_auto_enable() from public, anon, authenticated;
