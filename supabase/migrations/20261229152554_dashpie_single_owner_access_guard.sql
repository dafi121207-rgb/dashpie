-- Recovered from Supabase production migration history (20261229152554).
-- Review notes and local-only owner provisioning: docs/PHASE-5.2F-SUPABASE-BASELINE.md.

-- Lock Dashpie cloud data to the one manually provisioned owner account.
create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

create table if not exists private.dashpie_owner_config (
  singleton boolean primary key default true check (singleton),
  owner_user_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);
revoke all on private.dashpie_owner_config from public, anon, authenticated;

-- Local owner binding is intentionally not seeded in this migration.
-- Provision a local Supabase Auth user and bind its local UUID manually;
-- see docs/PHASE-5.2F-SUPABASE-BASELINE.md.


create or replace function private.is_dashpie_owner()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from private.dashpie_owner_config c
    where c.singleton = true
      and c.owner_user_id = (select auth.uid())
  );
$$;
revoke all on function private.is_dashpie_owner() from public, anon;
grant usage on schema private to authenticated;
grant execute on function private.is_dashpie_owner() to authenticated;

drop policy if exists "owner manages own profile" on public.profiles;
drop policy if exists "owner manages own dashboards" on public.dashboards;
drop policy if exists "owner manages own widget instances" on public.widget_instances;
drop policy if exists "owner manages own projects" on public.projects;
drop policy if exists "owner manages own tasks" on public.tasks;
drop policy if exists "owner manages own notes" on public.notes;
drop policy if exists "owner reads own sync mutations" on public.sync_mutations;
drop policy if exists "owner manages own sync mutations" on public.sync_mutations;
drop policy if exists "owner reads own sync events" on public.sync_events;
drop policy if exists "owner inserts own sync events" on public.sync_events;
drop policy if exists "owner manages own device sessions" on public.device_sessions;
drop policy if exists "owner reads own audit events" on public.audit_events;

create policy "single owner manages own profile" on public.profiles
  for all to authenticated using ((select auth.uid()) = user_id and (select private.is_dashpie_owner()))
  with check ((select auth.uid()) = user_id and (select private.is_dashpie_owner()));
create policy "single owner manages own dashboards" on public.dashboards
  for all to authenticated using ((select auth.uid()) = user_id and (select private.is_dashpie_owner()))
  with check ((select auth.uid()) = user_id and (select private.is_dashpie_owner()));
create policy "single owner manages own widget instances" on public.widget_instances
  for all to authenticated using ((select auth.uid()) = user_id and (select private.is_dashpie_owner()))
  with check ((select auth.uid()) = user_id and (select private.is_dashpie_owner()));
create policy "single owner manages own projects" on public.projects
  for all to authenticated using ((select auth.uid()) = user_id and (select private.is_dashpie_owner()))
  with check ((select auth.uid()) = user_id and (select private.is_dashpie_owner()));
create policy "single owner manages own tasks" on public.tasks
  for all to authenticated using ((select auth.uid()) = user_id and (select private.is_dashpie_owner()))
  with check ((select auth.uid()) = user_id and (select private.is_dashpie_owner()));
create policy "single owner manages own notes" on public.notes
  for all to authenticated using ((select auth.uid()) = user_id and (select private.is_dashpie_owner()))
  with check ((select auth.uid()) = user_id and (select private.is_dashpie_owner()));
create policy "single owner reads own sync mutations" on public.sync_mutations
  for select to authenticated using ((select auth.uid()) = user_id and (select private.is_dashpie_owner()));
create policy "single owner inserts own sync mutations" on public.sync_mutations
  for insert to authenticated with check ((select auth.uid()) = user_id and (select private.is_dashpie_owner()));
create policy "single owner reads own sync events" on public.sync_events
  for select to authenticated using ((select auth.uid()) = user_id and (select private.is_dashpie_owner()));
create policy "single owner inserts own sync events" on public.sync_events
  for insert to authenticated with check ((select auth.uid()) = user_id and (select private.is_dashpie_owner()));
create policy "single owner manages own device sessions" on public.device_sessions
  for all to authenticated using ((select auth.uid()) = user_id and (select private.is_dashpie_owner()))
  with check ((select auth.uid()) = user_id and (select private.is_dashpie_owner()));
create policy "single owner reads own audit events" on public.audit_events
  for select to authenticated using ((select auth.uid()) = user_id and (select private.is_dashpie_owner()));
create policy "single owner inserts own audit events" on public.audit_events
  for insert to authenticated with check ((select auth.uid()) = user_id and (select private.is_dashpie_owner()));
