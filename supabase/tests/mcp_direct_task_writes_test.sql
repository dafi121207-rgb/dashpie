-- Dashpie v0.3.0 direct MCP task-write security/behavior acceptance.
-- Uses synthetic OAuth consent and an isolated owner. All writes are rolled back.
begin;

do $$
declare
  owner_id uuid := 'b2f7a1e4-2e65-4e72-9e71-202701020301';
  client_id uuid := 'b2f7a1e4-2e65-4e72-9e71-202701020302';
  other_client_id uuid := 'b2f7a1e4-2e65-4e72-9e71-202701020303';
begin
  insert into auth.users (
    id,aud,role,email,encrypted_password,email_confirmed_at,created_at,updated_at,is_sso_user,is_anonymous
  ) values (
    owner_id,'authenticated','authenticated','dashpie-v030-mcp-owner@example.invalid','',now(),now(),now(),false,false
  );

  insert into private.dashpie_owner_config(singleton,owner_user_id)
  values(true,owner_id);

  insert into auth.oauth_clients (
    id,registration_type,redirect_uris,grant_types,client_name,client_type,token_endpoint_auth_method
  ) values
    (client_id,'dynamic','https://example.invalid/callback','authorization_code,refresh_token','Dashpie v0.3.0 test client','public','none'),
    (other_client_id,'dynamic','https://example.invalid/callback','authorization_code,refresh_token','Dashpie v0.3.0 unapproved client','public','none');

  insert into auth.oauth_consents(id,user_id,client_id,scopes,granted_at)
  values
    ('b2f7a1e4-2e65-4e72-9e71-202701020304',owner_id,client_id,'openid profile email',now()),
    ('b2f7a1e4-2e65-4e72-9e71-202701020305',owner_id,other_client_id,'openid profile email',now());

  insert into public.projects(id,user_id,name,description,status,priority,archived,version,created_at,updated_at)
  values('v030-mcp-project',owner_id,'MCP write test project','','Planning','Medium',false,1,now(),now());
end;
$$;

-- The direct owner enables a permission for exactly one OAuth client.
set local role authenticated;
set local request.jwt.claims='{"sub":"b2f7a1e4-2e65-4e72-9e71-202701020301","role":"authenticated"}';
set local request.jwt.claim.sub='b2f7a1e4-2e65-4e72-9e71-202701020301';

do $$
declare
  access_result jsonb;
  access_list jsonb;
  denied boolean := false;
begin
  access_result := public.dashpie_set_mcp_client_access(
    'b2f7a1e4-2e65-4e72-9e71-202701020302', true
  );
  if access_result->>'read_enabled' <> 'true'
     or access_result->>'task_write_enabled' <> 'true' then
    raise exception 'owner could not enable read+write access: %',access_result;
  end if;

  access_list := public.dashpie_list_mcp_client_access();
  if not exists (
    select 1 from jsonb_array_elements(access_list) as row_data(item)
    where row_data.item->>'client_id'='b2f7a1e4-2e65-4e72-9e71-202701020302'
      and row_data.item->>'write_enabled'='true'
      and row_data.item->>'read_enabled'='true'
  ) then
    raise exception 'owner permission list did not show the enabled OAuth client';
  end if;

  begin
    perform public.dashpie_set_mcp_client_access(
      'b2f7a1e4-2e65-4e72-9e71-202701020399', true
    );
  exception when insufficient_privilege then
    denied := true;
  end;
  if not denied then raise exception 'owner enabled a client without an active OAuth consent'; end if;
end;
$$;

-- The approved OAuth client can read and write tasks only through the guarded RPC.
set local request.jwt.claims='{"sub":"b2f7a1e4-2e65-4e72-9e71-202701020301","role":"authenticated","client_id":"b2f7a1e4-2e65-4e72-9e71-202701020302"}';
set local request.jwt.claim.sub='b2f7a1e4-2e65-4e72-9e71-202701020301';

do $$
declare
  created jsonb;
  created_retry jsonb;
  updated jsonb;
  updated_retry jsonb;
  conflict_result jsonb;
  direct_push jsonb;
  denied boolean := false;
  task_count integer;
  task_title text;
  task_version integer;
begin
  if private.is_dashpie_owner() is distinct from false
     or private.is_dashpie_readonly_oauth_client() is distinct from true
     or private.is_dashpie_write_oauth_client() is distinct from true then
    raise exception 'approved OAuth client did not pass the expected split permission guards';
  end if;

  if has_table_privilege('authenticated','private.dashpie_mcp_task_writes','SELECT')
     or has_table_privilege('authenticated','private.dashpie_mcp_task_writes','INSERT')
     or has_table_privilege('authenticated','private.dashpie_mcp_task_writes','UPDATE')
     or has_table_privilege('authenticated','private.dashpie_mcp_task_writes','DELETE') then
    raise exception 'OAuth client has direct access to the private idempotency ledger';
  end if;

  -- Calling the generic sync RPC directly is not a second write path. An OAuth
  -- client must possess the private, in-flight capability issued by the task RPC.
  direct_push := public.dashpie_push_mutations(
    'mcp-test-device-raw-0001',
    '[{"clientMutationId":"mcp-raw-project-0001","entityType":"project","entityId":"v030-mcp-raw-project","operation":"create","baseVersion":0,"payload":{"id":"v030-mcp-raw-project","name":"Must be blocked"}}]'::jsonb
  );
  if direct_push->'results'->0->>'status' is distinct from 'error'
     or direct_push->'results'->0->>'errorCode' is distinct from 'invalid_mutation'
     or exists (select 1 from public.projects where id='v030-mcp-raw-project') then
    raise exception 'OAuth client bypassed the task-only mutation capability: %',direct_push;
  end if;

  created := public.dashpie_mcp_write_task(
    'task.create',
    null,
    0,
    '{"title":"Created through direct MCP","description":"No manual review required","status":"Todo","priority":"High","projectId":"v030-mcp-project","dueDate":"2027-01-15"}'::jsonb,
    'v030-create-req-0001',
    'mcp-test-device-0001'
  );
  if created->>'status' is distinct from 'applied'
     or created->>'task_id' is null
     or created->>'entity_version' is distinct from '1' then
    raise exception 'direct task create failed: %',created;
  end if;

  created_retry := public.dashpie_mcp_write_task(
    'task.create',
    null,
    0,
    '{"title":"Created through direct MCP","description":"No manual review required","status":"Todo","priority":"High","projectId":"v030-mcp-project","dueDate":"2027-01-15"}'::jsonb,
    'v030-create-req-0001',
    'mcp-test-device-0001'
  );
  if created_retry->>'status' is distinct from 'applied'
     or created_retry->>'duplicate' is distinct from 'true'
     or created_retry->>'task_id' is distinct from created->>'task_id' then
    raise exception 'direct task create retry was not idempotent: %',created_retry;
  end if;

  select count(*) into task_count
  from public.tasks
  where id=created->>'task_id' and user_id='b2f7a1e4-2e65-4e72-9e71-202701020301';
  if task_count <> 1 then raise exception 'retry created duplicate tasks'; end if;

  updated := public.dashpie_mcp_write_task(
    'task.update',
    created->>'task_id',
    1,
    '{"title":"Updated through direct MCP","status":"Doing","priority":"Medium"}'::jsonb,
    'v030-update-req-0002',
    'mcp-test-device-0001'
  );
  if updated->>'status' is distinct from 'applied'
     or updated->>'entity_version' is distinct from '2' then
    raise exception 'direct task update failed: %',updated;
  end if;

  updated_retry := public.dashpie_mcp_write_task(
    'task.update',
    created->>'task_id',
    1,
    '{"title":"Updated through direct MCP","status":"Doing","priority":"Medium"}'::jsonb,
    'v030-update-req-0002',
    'mcp-test-device-0001'
  );
  if updated_retry->>'status' is distinct from 'applied'
     or updated_retry->>'duplicate' is distinct from 'true' then
    raise exception 'direct task update retry was not idempotent: %',updated_retry;
  end if;

  conflict_result := public.dashpie_mcp_write_task(
    'task.update',
    created->>'task_id',
    1,
    '{"title":"Stale write must not win"}'::jsonb,
    'v030-stale-req-0003',
    'mcp-test-device-0001'
  );
  if conflict_result->>'status' is distinct from 'conflict'
     or conflict_result->>'error_code' is distinct from 'version_conflict' then
    raise exception 'stale task update did not return a conflict: %',conflict_result;
  end if;

  select title,version into task_title,task_version
  from public.tasks where id=created->>'task_id';
  if task_title <> 'Updated through direct MCP' or task_version <> 2 then
    raise exception 'stale update unexpectedly overwrote the current task';
  end if;

  denied := false;
  begin
    perform public.dashpie_mcp_write_task(
      'task.create',null,0,'{"title":"Changed payload"}'::jsonb,
      'v030-create-req-0001','mcp-test-device-0001'
    );
  exception when invalid_parameter_value then denied := true;
  end;
  if not denied then raise exception 'reused idempotency key accepted a different payload'; end if;
end;
$$;

-- A different OAuth client with a consent but no owner-enabled allowlist remains denied.
set local request.jwt.claims='{"sub":"b2f7a1e4-2e65-4e72-9e71-202701020301","role":"authenticated","client_id":"b2f7a1e4-2e65-4e72-9e71-202701020303"}';

do $$
declare
  denied boolean := false;
begin
  if private.is_dashpie_readonly_oauth_client() is distinct from false
     or private.is_dashpie_write_oauth_client() is distinct from false then
    raise exception 'unapproved OAuth client unexpectedly passed access guard';
  end if;
  begin
    perform public.dashpie_mcp_write_task(
      'task.create',null,0,'{"title":"Unapproved"}'::jsonb,
      'v030-unapproved-req-0004','mcp-test-device-0002'
    );
  exception when insufficient_privilege then denied := true;
  end;
  if not denied then raise exception 'unapproved OAuth client unexpectedly wrote a task'; end if;
end;
$$;

-- Revoking an OAuth consent blocks the current token immediately. A later
-- re-consent with a new granted_at does not inherit the old per-client grant.
reset role;
update auth.oauth_consents
set revoked_at = now()
where user_id = 'b2f7a1e4-2e65-4e72-9e71-202701020301'
  and client_id = 'b2f7a1e4-2e65-4e72-9e71-202701020302';

set local role authenticated;
set local request.jwt.claims='{"sub":"b2f7a1e4-2e65-4e72-9e71-202701020301","role":"authenticated","client_id":"b2f7a1e4-2e65-4e72-9e71-202701020302"}';

do $$
declare
  denied boolean := false;
begin
  if private.is_dashpie_readonly_oauth_client() is distinct from false
     or private.is_dashpie_write_oauth_client() is distinct from false then
    raise exception 'revoked OAuth consent retained MCP access';
  end if;
  begin
    perform public.dashpie_mcp_write_task(
      'task.create',null,0,'{"title":"Revoked grant"}'::jsonb,
      'v030-revoked-req-0006','mcp-test-device-0001'
    );
  exception when insufficient_privilege then denied := true;
  end;
  if not denied then raise exception 'revoked OAuth consent unexpectedly wrote a task'; end if;
end;
$$;

reset role;
update auth.oauth_consents
set granted_at = now() + interval '5 seconds', revoked_at = null
where user_id = 'b2f7a1e4-2e65-4e72-9e71-202701020301'
  and client_id = 'b2f7a1e4-2e65-4e72-9e71-202701020302';

set local role authenticated;
set local request.jwt.claims='{"sub":"b2f7a1e4-2e65-4e72-9e71-202701020301","role":"authenticated","client_id":"b2f7a1e4-2e65-4e72-9e71-202701020302"}';

do $$
declare
  denied boolean := false;
begin
  if private.is_dashpie_readonly_oauth_client() is distinct from false
     or private.is_dashpie_write_oauth_client() is distinct from false then
    raise exception 're-consented OAuth client silently inherited the old MCP grant';
  end if;
  begin
    perform public.dashpie_mcp_write_task(
      'task.create',null,0,'{"title":"Re-consented stale grant"}'::jsonb,
      'v030-reconsent-req-0007','mcp-test-device-0001'
    );
  exception when insufficient_privilege then denied := true;
  end;
  if not denied then raise exception 're-consented client unexpectedly retained the old MCP grant'; end if;
end;
$$;

-- The owner can disable access without deleting OAuth consent.
set local request.jwt.claims='{"sub":"b2f7a1e4-2e65-4e72-9e71-202701020301","role":"authenticated"}';
set local request.jwt.claim.sub='b2f7a1e4-2e65-4e72-9e71-202701020301';

do $$
declare
  result jsonb;
begin
  result := public.dashpie_set_mcp_client_access(
    'b2f7a1e4-2e65-4e72-9e71-202701020302', false
  );
  if result->>'task_write_enabled' <> 'false' or result->>'read_enabled' <> 'false' then
    raise exception 'owner could not disable MCP access: %',result;
  end if;
end;
$$;

set local request.jwt.claims='{"sub":"b2f7a1e4-2e65-4e72-9e71-202701020301","role":"authenticated","client_id":"b2f7a1e4-2e65-4e72-9e71-202701020302"}';

do $$
declare
  denied boolean := false;
begin
  if private.is_dashpie_readonly_oauth_client() is distinct from false
     or private.is_dashpie_write_oauth_client() is distinct from false then
    raise exception 'disabled OAuth client retained read or write access';
  end if;
  begin
    perform public.dashpie_mcp_write_task(
      'task.create',null,0,'{"title":"Disabled client"}'::jsonb,
      'v030-disabled-req-0005','mcp-test-device-0001'
    );
  exception when insufficient_privilege then denied := true;
  end;
  if not denied then raise exception 'disabled OAuth client unexpectedly wrote a task'; end if;
end;
$$;

reset role;

do $$
declare
  owner_id uuid := 'b2f7a1e4-2e65-4e72-9e71-202701020301';
  created_id text;
  n integer;
begin
  select count(*) into n from private.dashpie_mcp_task_writes
  where user_id=owner_id and status in ('applied','conflict');
  if n <> 3 then raise exception 'expected create/update/conflict write ledger rows; got %',n; end if;

  select count(*) into n from public.audit_events
  where user_id=owner_id and actor='mcp'
    and action in ('mcp.task.created','mcp.task.updated');
  if n <> 3 then raise exception 'direct MCP task outcomes were not fully audited'; end if;

  if has_function_privilege('anon','public.dashpie_mcp_write_task(text,text,integer,jsonb,text,text)','EXECUTE')
     or not has_function_privilege('authenticated','public.dashpie_mcp_write_task(text,text,integer,jsonb,text,text)','EXECUTE')
     or has_function_privilege('anon','public.dashpie_set_mcp_client_access(text,boolean)','EXECUTE')
     or not has_function_privilege('authenticated','public.dashpie_set_mcp_client_access(text,boolean)','EXECUTE') then
    raise exception 'MCP write/permission RPC grants are not authenticated-only';
  end if;
end;
$$;

rollback;
