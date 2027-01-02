-- Dashpie MCP project write/proposal security and behavior acceptance.
-- Exercises direct OAuth writes, owner-only proposal review, idempotency and conflicts.
-- All fixtures are synthetic and rolled back.
begin;

do $$
declare
  owner_id uuid := 'b2f7a1e4-2e65-4e72-9e71-202701020401';
  client_id uuid := 'b2f7a1e4-2e65-4e72-9e71-202701020402';
  other_client_id uuid := 'b2f7a1e4-2e65-4e72-9e71-202701020403';
begin
  insert into auth.users (
    id,aud,role,email,encrypted_password,email_confirmed_at,created_at,updated_at,is_sso_user,is_anonymous
  ) values (
    owner_id,'authenticated','authenticated','dashpie-v030-project-owner@example.invalid','',now(),now(),now(),false,false
  );

  insert into private.dashpie_owner_config(singleton,owner_user_id)
  values(true,owner_id);

  insert into auth.oauth_clients (
    id,registration_type,redirect_uris,grant_types,client_name,client_type,token_endpoint_auth_method
  ) values
    (client_id,'dynamic','https://example.invalid/callback','authorization_code,refresh_token','Dashpie project write test client','public','none'),
    (other_client_id,'dynamic','https://example.invalid/callback','authorization_code,refresh_token','Dashpie unapproved project client','public','none');

  insert into auth.oauth_consents(id,user_id,client_id,scopes,granted_at)
  values
    ('b2f7a1e4-2e65-4e72-9e71-202701020404',owner_id,client_id,'openid profile email',now()),
    ('b2f7a1e4-2e65-4e72-9e71-202701020405',owner_id,other_client_id,'openid profile email',now());

  insert into public.projects (
    id,user_id,name,description,status,priority,start_date,due_date,archived,version,created_at,updated_at
  ) values (
    'v030-project-update-target',owner_id,'Before update','Initial project','Planning','Medium','','',false,1,now(),now()
  );
end;
$$;

-- Owner grants access to only the explicitly approved OAuth client.
set local role authenticated;
set local request.jwt.claims='{"sub":"b2f7a1e4-2e65-4e72-9e71-202701020401","role":"authenticated"}';
set local request.jwt.claim.sub='b2f7a1e4-2e65-4e72-9e71-202701020401';

do $$
declare
  grant_result jsonb;
  device_result jsonb;
  revoke_result jsonb;
begin
  grant_result := public.dashpie_set_mcp_client_access(
    'b2f7a1e4-2e65-4e72-9e71-202701020402', true
  );
  if grant_result->>'read_enabled' <> 'true'
     or grant_result->>'task_write_enabled' <> 'true' then
    raise exception 'owner could not enable the approved project client: %',grant_result;
  end if;

  device_result := public.dashpie_push_mutations('v030-project-revoked-device','[]'::jsonb);
  if jsonb_typeof(device_result->'results') is distinct from 'array' then
    raise exception 'could not register project revoked-device fixture';
  end if;
  revoke_result := public.dashpie_revoke_device('v030-project-revoked-device');
  if revoke_result->>'success' is distinct from 'true' then
    raise exception 'could not revoke project device fixture: %',revoke_result;
  end if;

  if has_table_privilege('authenticated','private.dashpie_mcp_project_writes','SELECT')
     or has_table_privilege('authenticated','private.dashpie_mcp_project_writes','INSERT')
     or has_table_privilege('authenticated','private.dashpie_mcp_project_writes','UPDATE')
     or has_table_privilege('authenticated','private.dashpie_mcp_project_writes','DELETE')
     or has_table_privilege('authenticated','private.dashpie_project_proposals','SELECT')
     or has_table_privilege('authenticated','private.dashpie_project_proposals','INSERT')
     or has_table_privilege('authenticated','private.dashpie_project_proposals','UPDATE')
     or has_table_privilege('authenticated','private.dashpie_project_proposals','DELETE') then
    raise exception 'OAuth API role has direct access to a private project ledger/proposal table';
  end if;
end;
$$;

-- Approved OAuth client: raw sync mutations cannot bypass the private ledger.
set local request.jwt.claims='{"sub":"b2f7a1e4-2e65-4e72-9e71-202701020401","role":"authenticated","client_id":"b2f7a1e4-2e65-4e72-9e71-202701020402"}';
set local request.jwt.claim.sub='b2f7a1e4-2e65-4e72-9e71-202701020401';

do $$
declare
  raw_result jsonb;
  created jsonb;
  created_retry jsonb;
  updated jsonb;
  updated_retry jsonb;
  conflict_result jsonb;
  failed_write jsonb;
  failed_retry jsonb;
  proposal_create jsonb;
  proposal_create_retry jsonb;
  proposal_update jsonb;
  proposal_reject jsonb;
  proposal_expire jsonb;
  denied boolean := false;
  current_name text;
  current_version integer;
  create_id text;
begin
  if private.is_dashpie_owner() is distinct from false
     or private.is_dashpie_readonly_oauth_client() is distinct from true
     or private.is_dashpie_write_oauth_client() is distinct from true then
    raise exception 'approved OAuth client did not pass the expected access guards';
  end if;

  raw_result := public.dashpie_push_mutations(
    'v030-project-raw-device',
    '[{"clientMutationId":"v030-raw-project-0001","entityType":"project","entityId":"v030-raw-project","operation":"create","baseVersion":0,"payload":{"name":"Must be blocked"}}]'::jsonb
  );
  if raw_result->'results'->0->>'status' is distinct from 'error'
     or raw_result->'results'->0->>'errorCode' is distinct from 'invalid_mutation'
     or exists(select 1 from public.projects where id='v030-raw-project') then
    raise exception 'raw project sync bypass was unexpectedly accepted: %',raw_result;
  end if;

  created := public.dashpie_mcp_write_project(
    'project.create',null,0,
    '{"name":"Created by MCP","description":"Direct project write","status":"Planning","priority":"High","startDate":"2027-01-05","dueDate":"2027-01-25"}'::jsonb,
    'v030-project-create-01','v030-project-write-device'
  );
  if created->>'status' is distinct from 'applied'
     or coalesce(created->>'project_id','')=''
     or created->>'entity_version' is distinct from '1' then
    raise exception 'direct project create failed: %',created;
  end if;
  create_id := created->>'project_id';
  perform set_config('dashpie_test.direct_project_id',create_id,true);

  created_retry := public.dashpie_mcp_write_project(
    'project.create',null,0,
    '{"name":"Created by MCP","description":"Direct project write","status":"Planning","priority":"High","startDate":"2027-01-05","dueDate":"2027-01-25"}'::jsonb,
    'v030-project-create-01','v030-project-write-device'
  );
  if created_retry->>'status' is distinct from 'applied'
     or created_retry->>'duplicate' is distinct from 'true'
     or created_retry->>'project_id' is distinct from create_id then
    raise exception 'project create retry was not idempotent: %',created_retry;
  end if;

  denied := false;
  begin
    perform public.dashpie_mcp_write_project(
      'project.create',null,0,'{"name":"Different request with reused key"}'::jsonb,
      'v030-project-create-01','v030-project-write-device'
    );
  exception when invalid_parameter_value then denied := true;
  end;
  if not denied then raise exception 'reused project idempotency key accepted a different payload'; end if;

  updated := public.dashpie_mcp_write_project(
    'project.update',create_id,1,
    '{"name":"Updated by MCP","status":"Active","priority":"Medium"}'::jsonb,
    'v030-project-update-02','v030-project-write-device'
  );
  if updated->>'status' is distinct from 'applied'
     or updated->>'entity_version' is distinct from '2' then
    raise exception 'direct project update failed: %',updated;
  end if;

  updated_retry := public.dashpie_mcp_write_project(
    'project.update',create_id,1,
    '{"name":"Updated by MCP","status":"Active","priority":"Medium"}'::jsonb,
    'v030-project-update-02','v030-project-write-device'
  );
  if updated_retry->>'status' is distinct from 'applied'
     or updated_retry->>'duplicate' is distinct from 'true' then
    raise exception 'project update retry was not idempotent: %',updated_retry;
  end if;

  conflict_result := public.dashpie_mcp_write_project(
    'project.update',create_id,1,
    '{"name":"Stale project update must not win"}'::jsonb,
    'v030-project-stale-03','v030-project-write-device'
  );
  if conflict_result->>'status' is distinct from 'conflict'
     or conflict_result->>'error_code' is distinct from 'version_conflict' then
    raise exception 'stale project update did not return a version conflict: %',conflict_result;
  end if;

  select name,version into current_name,current_version
  from public.projects where id=create_id and user_id='b2f7a1e4-2e65-4e72-9e71-202701020401';
  if current_name <> 'Updated by MCP' or current_version <> 2 then
    raise exception 'stale update unexpectedly overwrote the current project';
  end if;

  denied := false;
  begin
    perform public.dashpie_mcp_write_project(
      'project.create',null,0,'{"name":"Bad enum","status":"Unknown"}'::jsonb,
      'v030-project-invalid-04','v030-project-write-device'
    );
  exception when invalid_parameter_value then denied := true;
  end;
  if not denied then raise exception 'invalid project status was accepted'; end if;

  denied := false;
  begin
    perform public.dashpie_mcp_write_project(
      'project.create',null,0,'{"name":"Bad calendar date","dueDate":"2027-02-31"}'::jsonb,
      'v030-project-invalid-05','v030-project-write-device'
    );
  exception when invalid_parameter_value then denied := true;
  end;
  if not denied then raise exception 'invalid calendar date was accepted'; end if;

  failed_write := public.dashpie_mcp_write_project(
    'project.create',null,0,'{"name":"Revoked device project must not be created"}'::jsonb,
    'v030-project-revoked-01','v030-project-revoked-device'
  );
  if failed_write->>'status' is distinct from 'failed'
     or failed_write->>'error_code' is distinct from '42501' then
    raise exception 'revoked device did not fail closed: %',failed_write;
  end if;
  failed_retry := public.dashpie_mcp_write_project(
    'project.create',null,0,'{"name":"Revoked device project must not be created"}'::jsonb,
    'v030-project-revoked-01','v030-project-revoked-device'
  );
  if failed_retry->>'status' is distinct from 'failed'
     or failed_retry->>'duplicate' is distinct from 'true' then
    raise exception 'revoked-device failure retry was not idempotent: %',failed_retry;
  end if;

  -- Proposal create is idempotent and remains pending until owner review.
  proposal_create := public.dashpie_create_project_proposal(
    'project.create',null,0,
    '{"name":"Approved project proposal","description":"Owner review required","status":"Planning","priority":"High"}'::jsonb,
    'v030-project-proposal-01'
  );
  perform set_config('dashpie_test.project_create_id',proposal_create->>'proposal_id',true);
  proposal_create_retry := public.dashpie_create_project_proposal(
    'project.create',null,0,
    '{"name":"Approved project proposal","description":"Owner review required","status":"Planning","priority":"High"}'::jsonb,
    'v030-project-proposal-01'
  );
  if proposal_create->>'status' is distinct from 'pending'
     or proposal_create_retry->>'duplicate' is distinct from 'true'
     or proposal_create_retry->>'proposal_id' is distinct from proposal_create->>'proposal_id' then
    raise exception 'project proposal retry was not idempotent: % / %',proposal_create,proposal_create_retry;
  end if;

  proposal_update := public.dashpie_create_project_proposal(
    'project.update','v030-project-update-target',1,
    '{"description":"Approved update proposal","priority":"Low"}'::jsonb,
    'v030-project-proposal-02'
  );
  perform set_config('dashpie_test.project_update_id',proposal_update->>'proposal_id',true);
  if proposal_update->>'status' is distinct from 'pending' then
    raise exception 'project update proposal was not queued: %',proposal_update;
  end if;

  proposal_reject := public.dashpie_create_project_proposal(
    'project.create',null,0,
    '{"name":"Rejected project proposal"}'::jsonb,
    'v030-project-proposal-03'
  );
  perform set_config('dashpie_test.project_reject_id',proposal_reject->>'proposal_id',true);
  proposal_expire := public.dashpie_create_project_proposal(
    'project.create',null,0,
    '{"name":"Expired project proposal"}'::jsonb,
    'v030-project-proposal-04'
  );
  perform set_config('dashpie_test.project_expire_id',proposal_expire->>'proposal_id',true);

  denied := false;
  begin
    perform public.dashpie_create_project_proposal(
      'project.update',create_id,2,'{"unexpected":"field"}'::jsonb,'v030-project-invalid-06'
    );
  exception when invalid_parameter_value then denied := true;
  end;
  if not denied then raise exception 'unsupported proposal payload field was accepted'; end if;
end;
$$;

-- Only the signed-in owner may list, approve, or reject proposals.
reset role;
update private.dashpie_project_proposals
set expires_at=now()-interval '1 minute'
where request_key='v030-project-proposal-04';

set local role authenticated;
set local request.jwt.claims='{"sub":"b2f7a1e4-2e65-4e72-9e71-202701020401","role":"authenticated"}';
set local request.jwt.claim.sub='b2f7a1e4-2e65-4e72-9e71-202701020401';

do $$
declare
  listed jsonb;
  approved_create jsonb;
  approved_create_retry jsonb;
  approved_update jsonb;
  rejected jsonb;
  created_id text;
  current_name text;
  current_description text;
  current_version integer;
  denied boolean := false;
begin
  listed := public.dashpie_list_project_proposals(50);
  if jsonb_array_length(listed->'proposals')<>4 then
    raise exception 'expected four project proposals, got %',jsonb_array_length(listed->'proposals');
  end if;
  if not exists(
    select 1 from jsonb_array_elements(listed->'proposals') as q(proposal)
    where q.proposal->>'status'='expired'
      and q.proposal->>'id'=current_setting('dashpie_test.project_expire_id')
  ) then
    raise exception 'owner list did not expire the stale project proposal';
  end if;

  approved_create := public.dashpie_decide_project_proposal(
    current_setting('dashpie_test.project_create_id')::uuid,
    'approve','v030-project-owner-device'
  );
  if approved_create->>'status' is distinct from 'applied'
     or coalesce(approved_create->>'entity_id','')='' then
    raise exception 'project proposal approval failed: %',approved_create;
  end if;
  created_id := approved_create->>'entity_id';

  approved_create_retry := public.dashpie_decide_project_proposal(
    current_setting('dashpie_test.project_create_id')::uuid,
    'approve','v030-project-owner-device'
  );
  if approved_create_retry->>'status' is distinct from 'applied'
     or approved_create_retry->>'duplicate' is distinct from 'true'
     or approved_create_retry->>'entity_id' is distinct from created_id then
    raise exception 'replayed project approval was not idempotent: %',approved_create_retry;
  end if;

  approved_update := public.dashpie_decide_project_proposal(
    current_setting('dashpie_test.project_update_id')::uuid,
    'approve','v030-project-owner-device'
  );
  if approved_update->>'status' is distinct from 'applied'
     or approved_update->>'entity_id' is distinct from 'v030-project-update-target' then
    raise exception 'project update proposal approval failed: %',approved_update;
  end if;

  rejected := public.dashpie_decide_project_proposal(
    current_setting('dashpie_test.project_reject_id')::uuid,
    'reject','v030-project-owner-device'
  );
  if rejected->>'status' is distinct from 'rejected' then
    raise exception 'project proposal rejection failed: %',rejected;
  end if;

  -- OAuth clients cannot inspect or decide proposals, even if they can submit them.
  perform set_config('request.jwt.claims',
    '{"sub":"b2f7a1e4-2e65-4e72-9e71-202701020401","role":"authenticated","client_id":"b2f7a1e4-2e65-4e72-9e71-202701020402"}',true);
  perform set_config('request.jwt.claim.sub','b2f7a1e4-2e65-4e72-9e71-202701020401',true);
  denied := false;
  begin perform public.dashpie_list_project_proposals(50);
  exception when insufficient_privilege then denied := true; end;
  if not denied then raise exception 'OAuth client unexpectedly listed project proposals'; end if;

  denied := false;
  begin
    perform public.dashpie_decide_project_proposal(
      current_setting('dashpie_test.project_reject_id')::uuid,
      'approve','v030-project-owner-device'
    );
  exception when insufficient_privilege then denied := true; end;
  if not denied then raise exception 'OAuth client unexpectedly decided a project proposal'; end if;

  perform set_config('request.jwt.claims',
    '{"sub":"b2f7a1e4-2e65-4e72-9e71-202701020401","role":"authenticated"}',true);
  perform set_config('request.jwt.claim.sub','b2f7a1e4-2e65-4e72-9e71-202701020401',true);

  select name,description,version into current_name,current_description,current_version
  from public.projects where id='v030-project-update-target';
  if current_name<>'Before update'
     or current_description<>'Approved update proposal'
     or current_version<>2 then
    raise exception 'approved project update did not preserve target fields/version: %, %, %',
      current_name,current_description,current_version;
  end if;
end;
$$;

-- An OAuth client with consent but no owner grant remains unable to write projects.
set local request.jwt.claims='{"sub":"b2f7a1e4-2e65-4e72-9e71-202701020401","role":"authenticated","client_id":"b2f7a1e4-2e65-4e72-9e71-202701020403"}';
set local request.jwt.claim.sub='b2f7a1e4-2e65-4e72-9e71-202701020401';

do $$
declare
  denied boolean := false;
begin
  if private.is_dashpie_readonly_oauth_client() is distinct from false
     or private.is_dashpie_write_oauth_client() is distinct from false then
    raise exception 'unapproved OAuth client unexpectedly passed a grant check';
  end if;
  begin
    perform public.dashpie_mcp_write_project(
      'project.create',null,0,'{"name":"Unapproved project"}'::jsonb,
      'v030-project-unapproved-01','v030-project-write-device'
    );
  exception when insufficient_privilege then denied := true;
  end;
  if not denied then raise exception 'unapproved OAuth client unexpectedly wrote a project'; end if;
end;
$$;

reset role;

do $$
declare
  owner_id uuid := 'b2f7a1e4-2e65-4e72-9e71-202701020401';
  n integer;
  audit_text text;
begin
  select count(*) into n from public.projects
  where user_id=owner_id
    and id=current_setting('dashpie_test.direct_project_id')
    and name='Updated by MCP'
    and version=2;
  if n<>1 then raise exception 'idempotent project create/update result was not the single expected project row'; end if;

  select count(*) into n from private.dashpie_mcp_project_writes
  where user_id=owner_id and status in ('applied','conflict');
  if n<>3 then raise exception 'expected direct create/update/conflict ledger rows; got %',n; end if;

  select count(*) into n from private.dashpie_mcp_project_writes
  where user_id=owner_id and request_key='v030-project-revoked-01' and status='failed';
  if n<>1 then raise exception 'revoked-device project failure was not durably recorded'; end if;

  if exists(
    select 1 from public.projects
    where user_id=owner_id and name='Revoked device project must not be created'
  ) then
    raise exception 'revoked device unexpectedly created a project';
  end if;

  select count(*) into n from public.audit_events
  where user_id=owner_id and actor='mcp'
    and action in ('mcp.project.created','mcp.project.updated');
  if n<>4 then raise exception 'direct project outcomes were not fully audited'; end if;

  select count(*) into n from private.dashpie_project_proposals
  where user_id=owner_id and status='applied';
  if n<>2 then raise exception 'expected approved create and update project proposals; got %',n; end if;

  select count(*) into n from public.audit_events
  where user_id=owner_id and entity_type='project_proposal'
    and action in (
      'mcp.project_proposal.approved',
      'mcp.project_proposal.rejected',
      'mcp.project_proposal.expired'
    );
  if n<4 then raise exception 'project proposal outcomes/expiry lack audit events'; end if;

  if has_function_privilege('anon','public.dashpie_mcp_write_project(text,text,integer,jsonb,text,text)','EXECUTE')
     or has_function_privilege('anon','public.dashpie_create_project_proposal(text,text,integer,jsonb,text)','EXECUTE')
     or has_function_privilege('anon','public.dashpie_list_project_proposals(integer)','EXECUTE')
     or has_function_privilege('anon','public.dashpie_decide_project_proposal(uuid,text,text)','EXECUTE')
     or not has_function_privilege('authenticated','public.dashpie_mcp_write_project(text,text,integer,jsonb,text,text)','EXECUTE')
     or not has_function_privilege('authenticated','public.dashpie_create_project_proposal(text,text,integer,jsonb,text)','EXECUTE')
     or not has_function_privilege('authenticated','public.dashpie_list_project_proposals(integer)','EXECUTE')
     or not has_function_privilege('authenticated','public.dashpie_decide_project_proposal(uuid,text,text)','EXECUTE') then
    raise exception 'project MCP RPC grants are not authenticated-only';
  end if;

  select coalesce(string_agg(metadata_json::text,E'\n'),'')
  into audit_text
  from public.audit_events
  where user_id=owner_id and entity_type='project_proposal';
  if audit_text ~* '(access_token|refresh_token|payload_json|approved project proposal)' then
    raise exception 'project proposal audit metadata contains credentials or raw proposal payload';
  end if;

  if not exists(
    select 1 from public.device_sessions
    where user_id=owner_id and device_id='v030-project-owner-device' and revoked_at is null
  ) then
    raise exception 'owner proposal approval did not use the active app device';
  end if;

  if not exists(
    select 1 from public.device_sessions
    where user_id=owner_id and device_id='v030-project-revoked-device' and revoked_at is not null
  ) then
    raise exception 'revoked project device was silently re-registered';
  end if;
end;
$$;

rollback;
