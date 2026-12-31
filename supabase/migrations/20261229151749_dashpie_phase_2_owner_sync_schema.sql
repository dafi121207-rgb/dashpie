-- Recovered from Supabase production migration history (20261229151749).
-- Review notes and local-only owner provisioning: docs/PHASE-5.2F-SUPABASE-BASELINE.md.

-- Dashpie Phase 2: owner-scoped cloud schema and server revision feed
create extension if not exists pgcrypto with schema extensions;

create table public.profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.dashboards (
  id text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  is_default boolean not null default false,
  version integer not null default 1 check (version > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  unique (id, user_id)
);

create table public.widget_instances (
  id text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  dashboard_id text not null,
  widget_type text not null,
  title text not null,
  layout_json jsonb not null default '{}'::jsonb,
  config_json jsonb not null default '{}'::jsonb,
  sort_order integer not null default 0,
  is_visible boolean not null default true,
  version integer not null default 1 check (version > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  foreign key (dashboard_id, user_id) references public.dashboards(id, user_id) on delete cascade
);

create table public.projects (
  id text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  description text not null default '',
  status text not null default 'Planning',
  priority text not null default 'Medium',
  start_date text not null default '',
  due_date text not null default '',
  archived boolean not null default false,
  version integer not null default 1 check (version > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  unique (id, user_id)
);

create table public.tasks (
  id text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  project_id text,
  title text not null,
  description text not null default '',
  status text not null default 'Todo',
  priority text not null default 'Medium',
  due_date text not null default '',
  version integer not null default 1 check (version > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  constraint tasks_project_owner_fk foreign key (project_id, user_id)
    references public.projects(id, user_id) on delete set null (project_id)
);

create table public.notes (
  id text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  project_id text,
  title text not null,
  content_md text not null default '',
  version integer not null default 1 check (version > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  constraint notes_project_owner_fk foreign key (project_id, user_id)
    references public.projects(id, user_id) on delete set null (project_id)
);

create table public.sync_mutations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  client_mutation_id text not null,
  entity_type text not null check (entity_type in ('dashboard','widget','project','task','note')),
  entity_id text not null,
  operation text not null check (operation in ('create','update','soft_delete','restore')),
  base_version integer not null default 0,
  payload_json jsonb not null default '{}'::jsonb,
  status text not null default 'pending' check (status in ('pending','applied','conflict','error')),
  created_at timestamptz not null default now(),
  applied_at timestamptz,
  error_code text,
  unique (user_id, client_mutation_id)
);

create table public.sync_events (
  revision bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  entity_type text not null,
  entity_id text not null,
  operation text not null,
  entity_version integer not null,
  payload_json jsonb not null,
  created_at timestamptz not null default now()
);

create table public.device_sessions (
  user_id uuid not null references auth.users(id) on delete cascade,
  device_id text not null,
  label text not null default 'My device',
  platform text not null default 'web' check (platform in ('web','windows','android')),
  app_version text not null default '',
  last_seen_at timestamptz not null default now(),
  revoked_at timestamptz,
  primary key (user_id, device_id)
);

create table public.audit_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  actor text not null default 'owner' check (actor in ('owner','local-app','mcp')),
  action text not null,
  entity_type text not null,
  entity_id text not null,
  metadata_json jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index dashboards_user_updated_idx on public.dashboards(user_id, updated_at);
create index widgets_user_dashboard_idx on public.widget_instances(user_id, dashboard_id, sort_order);
create index projects_user_updated_idx on public.projects(user_id, updated_at);
create index tasks_user_updated_idx on public.tasks(user_id, updated_at);
create index tasks_user_project_idx on public.tasks(user_id, project_id);
create index notes_user_updated_idx on public.notes(user_id, updated_at);
create index notes_user_project_idx on public.notes(user_id, project_id);
create index sync_mutations_user_status_idx on public.sync_mutations(user_id, status, created_at);
create index sync_events_user_revision_idx on public.sync_events(user_id, revision);
create index device_sessions_user_seen_idx on public.device_sessions(user_id, last_seen_at desc);
create index audit_events_user_created_idx on public.audit_events(user_id, created_at desc);

alter table public.profiles enable row level security;
alter table public.dashboards enable row level security;
alter table public.widget_instances enable row level security;
alter table public.projects enable row level security;
alter table public.tasks enable row level security;
alter table public.notes enable row level security;
alter table public.sync_mutations enable row level security;
alter table public.sync_events enable row level security;
alter table public.device_sessions enable row level security;
alter table public.audit_events enable row level security;

create policy "owner manages own profile" on public.profiles
  for all to authenticated using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
create policy "owner manages own dashboards" on public.dashboards
  for all to authenticated using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
create policy "owner manages own widget instances" on public.widget_instances
  for all to authenticated using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
create policy "owner manages own projects" on public.projects
  for all to authenticated using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
create policy "owner manages own tasks" on public.tasks
  for all to authenticated using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
create policy "owner manages own notes" on public.notes
  for all to authenticated using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
create policy "owner reads own sync mutations" on public.sync_mutations
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "owner manages own sync mutations" on public.sync_mutations
  for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "owner reads own sync events" on public.sync_events
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "owner inserts own sync events" on public.sync_events
  for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "owner manages own device sessions" on public.device_sessions
  for all to authenticated using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
create policy "owner reads own audit events" on public.audit_events
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "owner inserts own audit events" on public.audit_events
  for insert to authenticated with check ((select auth.uid()) = user_id);

grant usage on schema public to authenticated;
grant select, insert, update, delete on public.profiles, public.dashboards,
  public.widget_instances, public.projects, public.tasks, public.notes,
  public.device_sessions to authenticated;
grant select, insert on public.sync_mutations, public.sync_events, public.audit_events to authenticated;
grant usage, select on all sequences in schema public to authenticated;

create or replace function public.capture_sync_event()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  row_data jsonb;
begin
  if tg_op = 'DELETE' then
    row_data := to_jsonb(old);
  else
    row_data := to_jsonb(new);
  end if;

  insert into public.sync_events (user_id, entity_type, entity_id, operation, entity_version, payload_json)
  values (
    (row_data ->> 'user_id')::uuid,
    tg_argv[0],
    row_data ->> 'id',
    lower(tg_op),
    coalesce((row_data ->> 'version')::integer, 0),
    row_data
  );

  if tg_op = 'DELETE' then return old; end if;
  return new;
end;
$$;

create trigger dashboards_capture_sync_event after insert or update or delete on public.dashboards
  for each row execute function public.capture_sync_event('dashboard');
create trigger widgets_capture_sync_event after insert or update or delete on public.widget_instances
  for each row execute function public.capture_sync_event('widget');
create trigger projects_capture_sync_event after insert or update or delete on public.projects
  for each row execute function public.capture_sync_event('project');
create trigger tasks_capture_sync_event after insert or update or delete on public.tasks
  for each row execute function public.capture_sync_event('task');
create trigger notes_capture_sync_event after insert or update or delete on public.notes
  for each row execute function public.capture_sync_event('note');

revoke all on function public.capture_sync_event() from public, anon, authenticated;
