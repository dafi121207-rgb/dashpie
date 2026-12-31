-- Phase 5.2H regression tests.
-- Run after a clean local migration replay. All fixture data is rolled back.
begin;

do $$
declare
  v_expected_tables text[] := array[
    'audit_events', 'dashboards', 'device_sessions', 'notes', 'profiles',
    'projects', 'sync_events', 'sync_mutations', 'tasks', 'widget_instances'
  ];
  v_actual_tables text[];
  v_policy_count integer;
  v_owner_policy_count integer;
  v_readonly_policy_count integer;
  v_bad_policy_count integer;
  v_private_rpc_count integer;
  v_helper_def text;
  v_helper_config text[];
  v_oid oid;
  v_rpc_oids oid[];
  v_is_definer boolean;
  v_auth_exec boolean;
  v_anon_exec boolean;
  v_user_id uuid := 'f7fefee1-d9f3-4bfe-b2d1-5f0ba9c3e8f4';
begin
  -- Every workspace table must keep its RLS owner boundary.
  select array_agg(distinct tablename order by tablename)
    into v_actual_tables
  from pg_policies
  where schemaname = 'public';

  if v_actual_tables is distinct from v_expected_tables then
    raise exception 'unexpected public RLS table set: %', v_actual_tables;
  end if;

  select count(*),
         count(*) filter (
           where position(
             'is_dashpie_owner' in coalesce(qual, '') || ' ' || coalesce(with_check, '')
           ) > 0
         ),
         count(*) filter (
           where position(
             'is_dashpie_readonly_oauth_client' in coalesce(qual, '') || ' ' || coalesce(with_check, '')
           ) > 0
         ),
         count(*) filter (
           where position(
             'is_dashpie_owner' in coalesce(qual, '') || ' ' || coalesce(with_check, '')
           ) = 0
             and position(
               'is_dashpie_readonly_oauth_client' in coalesce(qual, '') || ' ' || coalesce(with_check, '')
             ) = 0
         )
    into v_policy_count, v_owner_policy_count, v_readonly_policy_count, v_bad_policy_count
  from pg_policies
  where schemaname = 'public';

  if v_policy_count <> 14
     or v_owner_policy_count <> 11
     or v_readonly_policy_count <> 3
     or v_bad_policy_count <> 0 then
    raise exception
      'expected 14 policies (11 owner + 3 MCP SELECT), found total %, owner %, MCP %, unguarded %',
      v_policy_count, v_owner_policy_count, v_readonly_policy_count, v_bad_policy_count;
  end if;

  -- All private SECURITY DEFINER implementations must share the central guard.
  select count(*)
    into v_private_rpc_count
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'private'
    and p.proname = any(array[
      'dashpie_list_devices', 'dashpie_pull_events',
      'dashpie_push_mutations', 'dashpie_revoke_device'
    ])
    and p.prosecdef
    and coalesce(p.proconfig, array[]::text[]) @> array['search_path=""']
    and position('private.is_dashpie_owner' in pg_get_functiondef(p.oid)) > 0;

  if v_private_rpc_count <> 4 then
    raise exception 'all four private SECURITY DEFINER RPCs must use the owner guard; found %',
      v_private_rpc_count;
  end if;

  -- The public RPC wrappers remain SECURITY INVOKER and authenticated-only.
  v_rpc_oids := array[
    to_regprocedure('public.dashpie_list_devices()')::oid,
    to_regprocedure('public.dashpie_pull_events(bigint,integer)')::oid,
    to_regprocedure('public.dashpie_push_mutations(text,jsonb)')::oid,
    to_regprocedure('public.dashpie_revoke_device(text)')::oid
  ];

  if array_position(v_rpc_oids, null) is not null then
    raise exception 'one or more public Dashpie RPC wrappers are missing';
  end if;

  foreach v_oid in array v_rpc_oids loop
    select p.prosecdef into v_is_definer
    from pg_proc p where p.oid = v_oid;

    v_auth_exec := has_function_privilege('authenticated', v_oid, 'EXECUTE');
    v_anon_exec := has_function_privilege('anon', v_oid, 'EXECUTE');

    if v_is_definer is distinct from false
       or v_auth_exec is distinct from true
       or v_anon_exec is distinct from false then
      raise exception 'public RPC wrapper % must be INVOKER, authenticated-only',
        v_oid::regprocedure;
    end if;
  end loop;

  -- No exposed SECURITY DEFINER function may be callable by API client roles.
  if exists (
    select 1
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.prosecdef
      and (
        has_function_privilege('anon', p.oid, 'EXECUTE')
        or has_function_privilege('authenticated', p.oid, 'EXECUTE')
      )
  ) then
    raise exception 'a public SECURITY DEFINER function is executable by an API client role';
  end if;

  -- The helper must explicitly distinguish OAuth client tokens and keep a
  -- fixed search_path while retaining its postgres-owned SECURITY DEFINER model.
  select pg_get_functiondef(p.oid), p.proconfig
    into v_helper_def, v_helper_config
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'private' and p.proname = 'is_dashpie_owner'
    and pg_get_function_identity_arguments(p.oid) = '';

  if v_helper_def is null
     or position('auth.jwt()' in v_helper_def) = 0
     or position('client_id' in v_helper_def) = 0
     or not (coalesce(v_helper_config, array[]::text[]) @> array['search_path=""']) then
    raise exception 'owner helper must deny client_id and retain an empty search_path';
  end if;

  -- Create a disposable local Auth user and owner binding. Transaction rollback
  -- removes both; never use a production user UUID in this test.
  insert into auth.users (
    id, aud, role, email, encrypted_password, email_confirmed_at,
    created_at, updated_at, is_sso_user, is_anonymous
  ) values (
    v_user_id, 'authenticated', 'authenticated',
    'dashpie-phase-5-2h@example.invalid', '', now(), now(), now(), false, false
  );

  insert into private.dashpie_owner_config (singleton, owner_user_id)
  values (true, v_user_id);
end;
$$;

-- Simulate a normal direct Dashpie session.
set local role authenticated;
set local request.jwt.claims = '{"sub":"f7fefee1-d9f3-4bfe-b2d1-5f0ba9c3e8f4","role":"authenticated"}';
set local request.jwt.claim.sub = 'f7fefee1-d9f3-4bfe-b2d1-5f0ba9c3e8f4';

do $$
declare
  v_user_id uuid := 'f7fefee1-d9f3-4bfe-b2d1-5f0ba9c3e8f4';
  v_count integer;
  v_rows integer;
  v_devices jsonb;
  v_pull jsonb;
  v_push jsonb;
  v_revoke jsonb;
  v_rejected boolean;
begin
  if auth.uid() is distinct from v_user_id
     or private.is_dashpie_owner() is distinct from true then
    raise exception 'direct owner session must pass the owner guard';
  end if;

  insert into public.profiles (user_id, display_name)
  values (v_user_id, 'Phase 5.2H direct session');

  select count(*) into v_count
  from public.profiles where user_id = v_user_id;
  if v_count <> 1 then
    raise exception 'direct owner session must read its profile';
  end if;

  update public.profiles
  set display_name = 'Phase 5.2H direct session updated'
  where user_id = v_user_id;
  get diagnostics v_rows = row_count;
  if v_rows <> 1 then
    raise exception 'direct owner session must update its profile';
  end if;

  v_devices := public.dashpie_list_devices();
  if jsonb_typeof(v_devices) is distinct from 'array' then
    raise exception 'direct owner device-list RPC failed';
  end if;

  v_pull := public.dashpie_pull_events(0, 10);
  if jsonb_typeof(v_pull -> 'events') is distinct from 'array' then
    raise exception 'direct owner pull-events RPC failed';
  end if;

  v_push := public.dashpie_push_mutations('phase-5-2h-direct-device', '[]'::jsonb);
  if jsonb_typeof(v_push -> 'results') is distinct from 'array'
     or jsonb_array_length(v_push -> 'results') <> 0 then
    raise exception 'direct owner push-mutations RPC failed';
  end if;

  v_revoke := public.dashpie_revoke_device('phase-5-2h-direct-device');
  if v_revoke ->> 'success' is distinct from 'true' then
    raise exception 'direct owner revoke-device RPC failed';
  end if;

  -- Same user and role, now carrying a Supabase OAuth client_id claim.
  perform set_config(
    'request.jwt.claims',
    '{"sub":"f7fefee1-d9f3-4bfe-b2d1-5f0ba9c3e8f4","role":"authenticated","client_id":"phase-5-2h-test-oauth-client"}',
    true
  );

  if private.is_dashpie_owner() is distinct from false then
    raise exception 'OAuth client token must fail the owner guard';
  end if;

  select count(*) into v_count
  from public.profiles where user_id = v_user_id;
  if v_count <> 0 then
    raise exception 'OAuth client token must not read workspace rows';
  end if;

  update public.profiles
  set display_name = 'OAuth write must not happen'
  where user_id = v_user_id;
  get diagnostics v_rows = row_count;
  if v_rows <> 0 then
    raise exception 'OAuth client token must not update workspace rows';
  end if;

  v_rejected := false;
  begin
    perform public.dashpie_list_devices();
  exception when insufficient_privilege then
    v_rejected := true;
  end;
  if not v_rejected then raise exception 'OAuth token reached list-devices RPC'; end if;

  v_rejected := false;
  begin
    perform public.dashpie_pull_events(0, 10);
  exception when insufficient_privilege then
    v_rejected := true;
  end;
  if not v_rejected then raise exception 'OAuth token reached pull-events RPC'; end if;

  v_rejected := false;
  begin
    perform public.dashpie_push_mutations('phase-5-2h-oauth-device', '[]'::jsonb);
  exception when insufficient_privilege then
    v_rejected := true;
  end;
  if not v_rejected then raise exception 'OAuth token reached push-mutations RPC'; end if;

  v_rejected := false;
  begin
    perform public.dashpie_revoke_device('phase-5-2h-direct-device');
  exception when insufficient_privilege then
    v_rejected := true;
  end;
  if not v_rejected then raise exception 'OAuth token reached revoke-device RPC'; end if;
end;
$$;

reset role;

do $$
begin
  if exists (
    select 1 from public.device_sessions
    where user_id = 'f7fefee1-d9f3-4bfe-b2d1-5f0ba9c3e8f4'
      and device_id = 'phase-5-2h-oauth-device'
  ) then
    raise exception 'OAuth push attempt created a device session';
  end if;
end;
$$;

rollback;
