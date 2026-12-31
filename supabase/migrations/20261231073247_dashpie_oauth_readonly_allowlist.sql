-- Phase 5.4: explicitly approved OAuth clients may read only selected workspace content.
-- The allowlist is empty by default and is writable only by trusted database administrators.

create table private.dashpie_oauth_readonly_clients (
  client_id text primary key
    check (length(btrim(client_id)) between 1 and 255),
  enabled boolean not null default true,
  created_at timestamptz not null default now()
);

alter table private.dashpie_oauth_readonly_clients enable row level security;
alter table private.dashpie_oauth_readonly_clients force row level security;

-- The allowlist is never exposed to API roles. No client-facing policies exist.
revoke all on table private.dashpie_oauth_readonly_clients
  from public, anon, authenticated;

comment on table private.dashpie_oauth_readonly_clients is
  'Server-managed allowlist of Supabase OAuth client IDs with read-only access to projects, tasks, and notes. Empty by default.';

create or replace function private.is_dashpie_readonly_oauth_client()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select
    (select auth.uid()) is not null
    and nullif((select auth.jwt() ->> 'client_id'), '') is not null
    and exists (
      select 1
      from private.dashpie_owner_config owner_config
      join private.dashpie_oauth_readonly_clients approved_client
        on approved_client.client_id = (select auth.jwt() ->> 'client_id')
       and approved_client.enabled
      where owner_config.singleton = true
        and owner_config.owner_user_id = (select auth.uid())
    );
$$;

-- This boolean helper exposes no workspace rows; only authenticated requests
-- may evaluate it. Its SECURITY DEFINER body reads only the private allowlist
-- and owner binding, with a fixed empty search_path.
revoke all on function private.is_dashpie_readonly_oauth_client()
  from public, anon;
grant usage on schema private to authenticated;
grant execute on function private.is_dashpie_readonly_oauth_client()
  to authenticated;

comment on function private.is_dashpie_readonly_oauth_client() is
  'True only for the bound Dashpie owner using a server-allowlisted OAuth client_id. Does not grant writes or RPC access.';

-- Keep existing owner FOR ALL policies unchanged. These additional permissive
-- SELECT-only policies are the sole OAuth path, and hide soft-deleted content.
create policy "approved MCP read-only clients read own projects"
  on public.projects
  for select to authenticated
  using (
    (select auth.uid()) = user_id
    and deleted_at is null
    and (select private.is_dashpie_readonly_oauth_client())
  );

create policy "approved MCP read-only clients read own tasks"
  on public.tasks
  for select to authenticated
  using (
    (select auth.uid()) = user_id
    and deleted_at is null
    and (select private.is_dashpie_readonly_oauth_client())
  );

create policy "approved MCP read-only clients read own notes"
  on public.notes
  for select to authenticated
  using (
    (select auth.uid()) = user_id
    and deleted_at is null
    and (select private.is_dashpie_readonly_oauth_client())
  );
