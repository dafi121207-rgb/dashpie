-- Phase 5.4 OAuth client read-only RLS regression tests.
-- Run after a clean local migration replay. All fixtures are rolled back.
begin;

do $$
declare
  v_expected_tables text[] := array[
    'audit_events', 'dashboards', 'device_sessions', 'notes', 'profiles',
    'projects', 'sync_events', 'sync_mutations', 'tasks', 'widget_instances'
  ];
  v_actual_tables text[];
  v_actual_readonly_tables text[];
  v_policy_count integer;
  v_owner_policy_count integer;
  v_readonly_policy_count integer;
  v_user_id uuid := 'b32a45f6-1a27-4c67-9fd8-d9a83b054f7a';
  v_approved_client uuid := 'd54b3c2a-1f09-4c17-a8b3-9a0b5e000054';
  v_disabled_client uuid := 'd54b3c2a-1f09-4c17-a8b3-9a0b5e000055';
  v_helper_oid oid;
  v_helper_def text;
  v_helper_config text[];
  v_rows integer;
  v_rejected boolean;
  v_count integer;
begin
  select array_agg(distinct tablename order by tablename)
    into v_actual_tables
  from pg_policies
  where schemaname = 'public';

  if v_actual_tables is distinct from v_expected_tables then
    raise exception 'unexpected public RLS table set: %', v_actual_tables;
  end if;

  select
    count(*),
    count(*) filter (
      where position('is_dashpie_owner' in coalesce(qual, '') || ' ' || coalesce(with_check, '')) > 0
    ),
    count(*) filter (
      where position('is_dashpie_readonly_oauth_client' in coalesce(qual, '') || ' ' || coalesce(with_check, '')) > 0
    )
  into v_policy_count, v_owner_policy_count, v_readonly_policy_count
  from pg_policies
  where schemaname = 'public';

  if v_policy_count <> 14
     or v_owner_policy_count <> 11
     or v_readonly_policy_count <> 3 then
    raise exception
      'expected 14 public policies (11 owner + 3 MCP SELECT), found total %, owner %, MCP %',
      v_policy_count, v_owner_policy_count, v_readonly_policy_count;
  end if;

  if exists (
    select 1
    from pg_policies
    where schemaname = 'public'
      and position('is_dashpie_owner' in coalesce(qual, '') || ' ' || coalesce(with_check, '')) = 0
      and position('is_dashpie_readonly_oauth_client' in coalesce(qual, '') || ' ' || coalesce(with_check, '')) = 0
  ) then
    raise exception 'found a public RLS policy without an approved Dashpie security helper';
  end if;

  select array_agg(tablename order by tablename)
    into v_actual_readonly_tables
  from pg_policies
  where schemaname = 'public'
    and policyname like 'approved MCP read-only clients%'
    and cmd = 'SELECT'
    and roles = array['authenticated']::name[];

  if v_actual_readonly_tables is distinct from array['notes', 'projects', 'tasks']::text[] then
    raise exception 'MCP read-only policies must exist only on notes/projects/tasks; found %',
      v_actual_readonly_tables;
  end if;

  -- The allowlist is private, forced-RLS, empty-policy, and unavailable to API roles.
  if not exists (
    select 1
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'private'
      and c.relname = 'dashpie_oauth_readonly_clients'
      and c.relrowsecurity
      and c.relforcerowsecurity
  ) then
    raise exception 'OAuth client allowlist must have RLS and FORCE RLS enabled';
  end if;

  if exists (
    select 1 from pg_policies
    where schemaname = 'private'
      and tablename = 'dashpie_oauth_readonly_clients'
  ) then
    raise exception 'OAuth client allowlist must not have client-facing RLS policies';
  end if;

  if exists (select 1 from private.dashpie_oauth_readonly_clients) then
    raise exception 'OAuth client allowlist must start empty by default';
  end if;

  if has_table_privilege('authenticated', 'private.dashpie_oauth_readonly_clients', 'SELECT')
     or has_table_privilege('authenticated', 'private.dashpie_oauth_readonly_clients', 'INSERT')
     or has_table_privilege('authenticated', 'private.dashpie_oauth_readonly_clients', 'UPDATE')
     or has_table_privilege('authenticated', 'private.dashpie_oauth_readonly_clients', 'DELETE')
     or has_table_privilege('anon', 'private.dashpie_oauth_readonly_clients', 'SELECT') then
    raise exception 'API roles must not access the OAuth client allowlist table directly';
  end if;

  v_helper_oid := to_regprocedure('private.is_dashpie_readonly_oauth_client()')::oid;
  if v_helper_oid is null then
    raise exception 'read-only OAuth helper is missing';
  end if;

  select pg_get_functiondef(p.oid), p.proconfig
    into v_helper_def, v_helper_config
  from pg_proc p
  where p.oid = v_helper_oid;

  if not (select p.prosecdef from pg_proc p where p.oid = v_helper_oid)
     or not (coalesce(v_helper_config, array[]::text[]) @> array['search_path=""'])
     or position('client_id' in v_helper_def) = 0
     or position('dashpie_oauth_readonly_clients' in v_helper_def) = 0
     or position('dashpie_owner_config' in v_helper_def) = 0 then
    raise exception 'read-only helper must validate signed client_id and owner binding with empty search_path';
  end if;

  if not has_function_privilege('authenticated', v_helper_oid, 'EXECUTE')
     or has_function_privilege('anon', v_helper_oid, 'EXECUTE') then
    raise exception 'read-only helper must be executable only by authenticated API role';
  end if;

  -- Disposable Auth user, owner binding, allowlisted client, and sample content.
  insert into auth.users (
    id, aud, role, email, encrypted_password, email_confirmed_at,
    created_at, updated_at, is_sso_user, is_anonymous
  ) values (
    v_user_id, 'authenticated', 'authenticated',
    'dashpie-phase-5-4@example.invalid', '', now(), now(), now(), false, false
  );

  insert into private.dashpie_owner_config (singleton, owner_user_id)
  values (true, v_user_id);

  insert into auth.oauth_clients (
    id, registration_type, redirect_uris, grant_types, client_name,
    client_type, token_endpoint_auth_method
  ) values
    (v_approved_client, 'dynamic', 'https://example.invalid/callback', 'authorization_code,refresh_token',
      'Phase 5.4 approved client', 'public', 'none'),
    (v_disabled_client, 'dynamic', 'https://example.invalid/callback', 'authorization_code,refresh_token',
      'Phase 5.4 disabled client', 'public', 'none');

  insert into auth.oauth_consents (id,user_id,client_id,scopes,granted_at)
  values
    ('d54b3c2a-1f09-4c17-a8b3-9a0b5e000056',v_user_id,v_approved_client,'openid profile email',now()),
    ('d54b3c2a-1f09-4c17-a8b3-9a0b5e000057',v_user_id,v_disabled_client,'openid profile email',now());

  insert into private.dashpie_oauth_readonly_clients (client_id, enabled, consent_granted_at)
  select consent.client_id::text, true, consent.granted_at
  from auth.oauth_consents consent
  where consent.user_id = v_user_id and consent.client_id = v_approved_client
  union all
  select consent.client_id::text, false, consent.granted_at
  from auth.oauth_consents consent
  where consent.user_id = v_user_id and consent.client_id = v_disabled_client;

  -- Populate restricted tables so the OAuth-denial assertions prove that
  -- populated owner data is hidden, not merely absent in a fresh database.
  insert into public.profiles (user_id, display_name)
  values (v_user_id, 'Private owner profile');

  insert into public.dashboards (id, user_id, name)
  values ('phase54-dashboard', v_user_id, 'Private dashboard');

  insert into public.widget_instances (id, user_id, dashboard_id, widget_type, title)
  values ('phase54-widget', v_user_id, 'phase54-dashboard', 'tasks', 'Private widget');

  insert into public.device_sessions (user_id, device_id, label)
  values (v_user_id, 'phase54-owner-device', 'Private device');

  insert into public.sync_mutations (
    user_id, client_mutation_id, entity_type, entity_id, operation
  ) values (
    v_user_id, 'phase54-private-mutation', 'project', 'phase54-project', 'update'
  );

  insert into public.audit_events (user_id, actor, action, entity_type, entity_id)
  values (v_user_id, 'owner', 'phase54-private-action', 'project', 'phase54-project');

  insert into public.projects (id, user_id, name, description)
  values ('phase54-project', v_user_id, 'Phase 5.4 project', 'Read-only fixture');

  insert into public.tasks (id, user_id, project_id, title, due_date)
  values ('phase54-task', v_user_id, 'phase54-project', 'Phase 5.4 task', '2027-01-15');

  insert into public.projects (id, user_id, name, deleted_at)
  values ('phase54-deleted-project', v_user_id, 'Deleted project', now());

  insert into public.tasks (id, user_id, project_id, title, deleted_at)
  values ('phase54-deleted-task', v_user_id, 'phase54-deleted-project', 'Deleted task', now());

  insert into public.notes (id, user_id, project_id, title, content_md)
  values ('phase54-note', v_user_id, 'phase54-project', 'Phase 5.4 note', 'Private note fixture');

  insert into public.notes (id, user_id, project_id, title, content_md, deleted_at)
  values ('phase54-deleted-note', v_user_id, 'phase54-project', 'Deleted note', 'Must remain hidden', now());
end;
$$;

-- A normal direct Dashpie session must retain full CRUD for workspace content.
set local role authenticated;
set local request.jwt.claims = '{"sub":"b32a45f6-1a27-4c67-9fd8-d9a83b054f7a","role":"authenticated"}';
set local request.jwt.claim.sub = 'b32a45f6-1a27-4c67-9fd8-d9a83b054f7a';

do $$
declare
  v_user_id uuid := 'b32a45f6-1a27-4c67-9fd8-d9a83b054f7a';
  v_rows integer;
  v_count integer;
  v_rejected boolean;
begin
  if private.is_dashpie_owner() is distinct from true
     or private.is_dashpie_readonly_oauth_client() is distinct from false then
    raise exception 'direct Dashpie session must pass owner guard, not OAuth allowlist';
  end if;

  select count(*) into v_count from public.projects where id = 'phase54-project' and user_id = v_user_id;
  if v_count <> 1 then raise exception 'direct owner must read projects'; end if;
  select count(*) into v_count from public.tasks where id = 'phase54-task' and user_id = v_user_id;
  if v_count <> 1 then raise exception 'direct owner must read tasks'; end if;
  select count(*) into v_count from public.notes where id = 'phase54-note' and user_id = v_user_id;
  if v_count <> 1 then raise exception 'direct owner must read notes'; end if;

  insert into public.projects (id, user_id, name)
  values ('phase54-direct-project', v_user_id, 'Direct CRUD project');
  insert into public.tasks (id, user_id, project_id, title)
  values ('phase54-direct-task', v_user_id, 'phase54-direct-project', 'Direct CRUD task');
  insert into public.notes (id, user_id, project_id, title, content_md)
  values ('phase54-direct-note', v_user_id, 'phase54-direct-project', 'Direct CRUD note', 'Before edit');

  update public.projects set name = 'Direct CRUD project updated'
  where id = 'phase54-direct-project' and user_id = v_user_id;
  get diagnostics v_rows = row_count;
  if v_rows <> 1 then raise exception 'direct owner must update projects'; end if;

  update public.tasks set title = 'Direct CRUD task updated'
  where id = 'phase54-direct-task' and user_id = v_user_id;
  get diagnostics v_rows = row_count;
  if v_rows <> 1 then raise exception 'direct owner must update tasks'; end if;

  update public.notes set content_md = 'After edit'
  where id = 'phase54-direct-note' and user_id = v_user_id;
  get diagnostics v_rows = row_count;
  if v_rows <> 1 then raise exception 'direct owner must update notes'; end if;

  delete from public.tasks where id = 'phase54-direct-task' and user_id = v_user_id;
  get diagnostics v_rows = row_count;
  if v_rows <> 1 then raise exception 'direct owner must delete tasks'; end if;

  delete from public.notes where id = 'phase54-direct-note' and user_id = v_user_id;
  get diagnostics v_rows = row_count;
  if v_rows <> 1 then raise exception 'direct owner must delete notes'; end if;

  delete from public.projects where id = 'phase54-direct-project' and user_id = v_user_id;
  get diagnostics v_rows = row_count;
  if v_rows <> 1 then raise exception 'direct owner must delete projects'; end if;
end;
$$;

-- An approved OAuth client gets SELECT on active projects/tasks/notes only.
select set_config(
  'request.jwt.claims',
  '{"sub":"b32a45f6-1a27-4c67-9fd8-d9a83b054f7a","role":"authenticated","client_id":"d54b3c2a-1f09-4c17-a8b3-9a0b5e000054"}',
  true
);
select set_config('request.jwt.claim.sub', 'b32a45f6-1a27-4c67-9fd8-d9a83b054f7a', true);

do $$
declare
  v_user_id uuid := 'b32a45f6-1a27-4c67-9fd8-d9a83b054f7a';
  v_rows integer;
  v_count integer;
  v_rejected boolean;
  v_result jsonb;
begin
  if private.is_dashpie_owner() is distinct from false
     or private.is_dashpie_readonly_oauth_client() is distinct from true then
    raise exception 'approved OAuth client must use read-only guard, never owner CRUD guard';
  end if;

  select count(*) into v_count from public.projects where user_id = v_user_id;
  if v_count <> 1 then raise exception 'approved MCP client must read its active project'; end if;

  select count(*) into v_count from public.tasks where user_id = v_user_id;
  if v_count <> 1 then raise exception 'approved MCP client must read its active task'; end if;

  select count(*) into v_count from public.notes where user_id = v_user_id;
  if v_count <> 1 then raise exception 'approved MCP client must read its active note only'; end if;

  select count(*) into v_count from public.projects where id = 'phase54-deleted-project';
  if v_count <> 0 then raise exception 'approved MCP client must not read soft-deleted projects'; end if;
  select count(*) into v_count from public.tasks where id = 'phase54-deleted-task';
  if v_count <> 0 then raise exception 'approved MCP client must not read soft-deleted tasks'; end if;
  select count(*) into v_count from public.notes where id = 'phase54-deleted-note';
  if v_count <> 0 then raise exception 'approved MCP client must not read soft-deleted notes'; end if;

  -- These tables contain fixtures above. Zero visible rows proves default-deny
  -- RLS, rather than an empty test database, protects sensitive content.
  select count(*) into v_count from public.profiles where user_id = v_user_id;
  if v_count <> 0 then raise exception 'MCP client must not read profiles'; end if;
  select count(*) into v_count from public.dashboards where id = 'phase54-dashboard';
  if v_count <> 0 then raise exception 'MCP client must not read dashboards'; end if;
  select count(*) into v_count from public.widget_instances where id = 'phase54-widget';
  if v_count <> 0 then raise exception 'MCP client must not read widget configuration'; end if;
  select count(*) into v_count from public.device_sessions where device_id = 'phase54-owner-device';
  if v_count <> 0 then raise exception 'MCP client must not read device sessions'; end if;
  select count(*) into v_count from public.sync_events where user_id = v_user_id;
  if v_count <> 0 then raise exception 'MCP client must not read sync event payloads'; end if;
  select count(*) into v_count from public.sync_mutations where client_mutation_id = 'phase54-private-mutation';
  if v_count <> 0 then raise exception 'MCP client must not read sync mutation payloads'; end if;
  select count(*) into v_count from public.audit_events where action = 'phase54-private-action';
  if v_count <> 0 then raise exception 'MCP client must not read audit events'; end if;

  if has_table_privilege('authenticated', 'private.dashpie_oauth_readonly_clients', 'SELECT') then
    raise exception 'OAuth client must not inspect the private allowlist';
  end if;

  -- SELECT-only policies must not permit any direct mutations.
  update public.projects set name = 'MCP write forbidden' where id = 'phase54-project';
  get diagnostics v_rows = row_count;
  if v_rows <> 0 then raise exception 'MCP client unexpectedly updated projects'; end if;

  update public.tasks set title = 'MCP write forbidden' where id = 'phase54-task';
  get diagnostics v_rows = row_count;
  if v_rows <> 0 then raise exception 'MCP client unexpectedly updated tasks'; end if;

  update public.notes set content_md = 'MCP write forbidden' where id = 'phase54-note';
  get diagnostics v_rows = row_count;
  if v_rows <> 0 then raise exception 'MCP client unexpectedly updated notes'; end if;

  delete from public.projects where id = 'phase54-project';
  get diagnostics v_rows = row_count;
  if v_rows <> 0 then raise exception 'MCP client unexpectedly deleted projects'; end if;

  delete from public.tasks where id = 'phase54-task';
  get diagnostics v_rows = row_count;
  if v_rows <> 0 then raise exception 'MCP client unexpectedly deleted tasks'; end if;

  delete from public.notes where id = 'phase54-note';
  get diagnostics v_rows = row_count;
  if v_rows <> 0 then raise exception 'MCP client unexpectedly deleted notes'; end if;

  v_rejected := false;
  begin
    insert into public.projects (id, user_id, name)
    values ('phase54-oauth-insert-project', v_user_id, 'Forbidden');
  exception when insufficient_privilege then
    v_rejected := true;
  end;
  if not v_rejected then raise exception 'MCP client unexpectedly inserted a project'; end if;

  v_rejected := false;
  begin
    insert into public.tasks (id, user_id, title)
    values ('phase54-oauth-insert-task', v_user_id, 'Forbidden');
  exception when insufficient_privilege then
    v_rejected := true;
  end;
  if not v_rejected then raise exception 'MCP client unexpectedly inserted a task'; end if;

  v_rejected := false;
  begin
    insert into public.notes (id, user_id, title, content_md)
    values ('phase54-oauth-insert-note', v_user_id, 'Forbidden', 'Forbidden');
  exception when insufficient_privilege then
    v_rejected := true;
  end;
  if not v_rejected then raise exception 'MCP client unexpectedly inserted a note'; end if;

  -- The legacy sync and device RPCs remain unavailable to OAuth clients,
  -- including allowlisted read-only clients.
  v_rejected := false;
  begin
    perform public.dashpie_list_devices();
  exception when insufficient_privilege then v_rejected := true;
  end;
  if not v_rejected then raise exception 'MCP client unexpectedly called list-devices RPC'; end if;

  v_rejected := false;
  begin
    perform public.dashpie_pull_events(0, 10);
  exception when insufficient_privilege then v_rejected := true;
  end;
  if not v_rejected then raise exception 'MCP client unexpectedly called pull-events RPC'; end if;

  v_rejected := false;
  begin
    perform public.dashpie_push_mutations('phase54-mcp-device', '[]'::jsonb);
  exception when insufficient_privilege then v_rejected := true;
  end;
  if not v_rejected then raise exception 'MCP client unexpectedly called push-mutations RPC'; end if;

  v_rejected := false;
  begin
    perform public.dashpie_revoke_device('phase54-mcp-device');
  exception when insufficient_privilege then v_rejected := true;
  end;
  if not v_rejected then raise exception 'MCP client unexpectedly called revoke-device RPC'; end if;

  -- An OAuth client that is not in the server-side allowlist remains default-denied.
  perform set_config(
    'request.jwt.claims',
    '{"sub":"b32a45f6-1a27-4c67-9fd8-d9a83b054f7a","role":"authenticated","client_id":"phase-5-4-unapproved-client"}',
    true
  );

  if private.is_dashpie_readonly_oauth_client() is distinct from false then
    raise exception 'unapproved OAuth client must fail the read-only guard';
  end if;

  select count(*) into v_count from public.projects where user_id = v_user_id;
  if v_count <> 0 then raise exception 'unapproved OAuth client unexpectedly read projects'; end if;
  select count(*) into v_count from public.tasks where user_id = v_user_id;
  if v_count <> 0 then raise exception 'unapproved OAuth client unexpectedly read tasks'; end if;
  select count(*) into v_count from public.notes where user_id = v_user_id;
  if v_count <> 0 then raise exception 'unapproved OAuth client unexpectedly read notes'; end if;

  -- A known but disabled client ID is also denied.
  perform set_config(
    'request.jwt.claims',
    '{"sub":"b32a45f6-1a27-4c67-9fd8-d9a83b054f7a","role":"authenticated","client_id":"d54b3c2a-1f09-4c17-a8b3-9a0b5e000055"}',
    true
  );

  if private.is_dashpie_readonly_oauth_client() is distinct from false then
    raise exception 'disabled OAuth client must fail the read-only guard';
  end if;

  select count(*) into v_count from public.projects where user_id = v_user_id;
  if v_count <> 0 then raise exception 'disabled OAuth client unexpectedly read projects'; end if;
  select count(*) into v_count from public.tasks where user_id = v_user_id;
  if v_count <> 0 then raise exception 'disabled OAuth client unexpectedly read tasks'; end if;
  select count(*) into v_count from public.notes where user_id = v_user_id;
  if v_count <> 0 then raise exception 'disabled OAuth client unexpectedly read notes'; end if;
end;
$$;

reset role;
rollback;
