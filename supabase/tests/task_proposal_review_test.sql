-- Phase 5.9C owner-only proposal review regression checks.
-- Run after clean migration replay. Everything is rolled back.
begin;

do $$
declare
  u uuid := 'e7c6a8d4-2131-4ab7-9e9d-202701010001';
  p_create jsonb := '{"title":"Approved proposal task","description":"From MCP","status":"Todo","priority":"High","dueDate":"2027-01-20"}';
  p_stale jsonb := '{"title":"Must not overwrite current task"}';
  p_update jsonb := '{"title":"Updated after review","status":"Doing"}';
  p_reject jsonb := '{"title":"Rejected proposal task"}';
  p_expire jsonb := '{"title":"Expired proposal task"}';
  p_oauth jsonb := '{"title":"OAuth cannot approve"}';
begin
  insert into auth.users (id,aud,role,email,encrypted_password,email_confirmed_at,created_at,updated_at,is_sso_user,is_anonymous)
  values (u,'authenticated','authenticated','dashpie-phase-5-9c@example.invalid','',now(),now(),now(),false,false);
  insert into private.dashpie_owner_config(singleton,owner_user_id) values(true,u);
  insert into public.tasks(id,user_id,title,description,status,priority,due_date,version,created_at,updated_at)
  values
    ('phase59c-stale-task',u,'Keep current title','','Todo','Medium','',2,now(),now()),
    ('phase59c-update-task',u,'Before update','','Todo','Medium','',3,now(),now());

  insert into private.dashpie_task_proposals(
    id,user_id,oauth_client_id,request_key,operation,entity_id,base_version,payload_json,payload_hash
  ) values
  ('e7c6a8d4-2131-4ab7-9e9d-202701010011',u,'phase59c-test-client','phase59c-create-0001','task.create',null,0,p_create,
    encode(extensions.digest(convert_to('task.create::0:'||p_create::text,'UTF8'),'sha256'),'hex')),
  ('e7c6a8d4-2131-4ab7-9e9d-202701010012',u,'phase59c-test-client','phase59c-stale-0002','task.update','phase59c-stale-task',1,p_stale,
    encode(extensions.digest(convert_to('task.update:phase59c-stale-task:1:'||p_stale::text,'UTF8'),'sha256'),'hex')),
  ('e7c6a8d4-2131-4ab7-9e9d-202701010013',u,'phase59c-test-client','phase59c-reject-0003','task.create',null,0,p_reject,
    encode(extensions.digest(convert_to('task.create::0:'||p_reject::text,'UTF8'),'sha256'),'hex')),
  ('e7c6a8d4-2131-4ab7-9e9d-202701010014',u,'phase59c-test-client','phase59c-expire-0004','task.create',null,0,p_expire,
    encode(extensions.digest(convert_to('task.create::0:'||p_expire::text,'UTF8'),'sha256'),'hex')),
  ('e7c6a8d4-2131-4ab7-9e9d-202701010015',u,'phase59c-test-client','phase59c-oauth-0005','task.create',null,0,p_oauth,
    encode(extensions.digest(convert_to('task.create::0:'||p_oauth::text,'UTF8'),'sha256'),'hex')),
  ('e7c6a8d4-2131-4ab7-9e9d-202701010016',u,'phase59c-test-client','phase59c-update-0006','task.update','phase59c-update-task',3,p_update,
    encode(extensions.digest(convert_to('task.update:phase59c-update-task:3:'||p_update::text,'UTF8'),'sha256'),'hex'));

  update private.dashpie_task_proposals set expires_at=now()-interval '1 minute'
  where id='e7c6a8d4-2131-4ab7-9e9d-202701010014';
end;
$$;

set local role authenticated;
set local request.jwt.claims='{"sub":"e7c6a8d4-2131-4ab7-9e9d-202701010001","role":"authenticated"}';
set local request.jwt.claim.sub='e7c6a8d4-2131-4ab7-9e9d-202701010001';

do $$
declare
  r jsonb;
  l jsonb;
  denied boolean;
begin
  if private.is_dashpie_owner() is distinct from true then
    raise exception 'direct owner session did not pass owner guard';
  end if;
  if has_table_privilege('authenticated','private.dashpie_task_proposals','SELECT')
     or has_table_privilege('authenticated','private.dashpie_task_proposals','INSERT')
     or has_table_privilege('authenticated','private.dashpie_task_proposals','UPDATE')
     or has_table_privilege('authenticated','private.dashpie_task_proposals','DELETE') then
    raise exception 'API role has direct proposal-table access';
  end if;
  denied:=false;
  begin
    perform count(*) from private.dashpie_task_proposals;
  exception when insufficient_privilege then denied:=true;
  end;
  if not denied then raise exception 'direct proposal table query unexpectedly succeeded'; end if;

  l:=public.dashpie_list_task_proposals(50);
  if jsonb_array_length(l->'proposals')<>6 then
    raise exception 'expected six proposals, got %',jsonb_array_length(l->'proposals');
  end if;

  r:=public.dashpie_decide_task_proposal('e7c6a8d4-2131-4ab7-9e9d-202701010013','reject','phase59c-owner-device-v1');
  if r->>'status'<>'rejected' then raise exception 'reject failed: %',r; end if;

  r:=public.dashpie_decide_task_proposal('e7c6a8d4-2131-4ab7-9e9d-202701010011','approve','phase59c-owner-device-v1');
  if r->>'status'<>'applied' or coalesce(r->>'entity_id','')='' then
    raise exception 'approval failed: %',r;
  end if;
  r:=public.dashpie_decide_task_proposal('e7c6a8d4-2131-4ab7-9e9d-202701010011','approve','phase59c-owner-device-v1');
  if r->>'status'<>'applied' or r->>'duplicate'<>'true' then
    raise exception 'replayed approval was not idempotent: %',r;
  end if;

  r:=public.dashpie_decide_task_proposal('e7c6a8d4-2131-4ab7-9e9d-202701010012','approve','phase59c-owner-device-v1');
  if r->>'status'<>'conflict' then raise exception 'stale update did not conflict: %',r; end if;

  r:=public.dashpie_decide_task_proposal('e7c6a8d4-2131-4ab7-9e9d-202701010016','approve','phase59c-owner-device-v1');
  if r->>'status'<>'applied' then raise exception 'valid task update was not applied: %',r; end if;

  l:=public.dashpie_list_task_proposals(50);
  if not exists (
    select 1 from jsonb_array_elements(l->'proposals') as q(proposal)
    where q.proposal->>'id'='e7c6a8d4-2131-4ab7-9e9d-202701010014' and q.proposal->>'status'='expired'
  ) then raise exception 'list call did not expire old proposal'; end if;

  denied:=false;
  begin
    perform public.dashpie_decide_task_proposal(
      'e7c6a8d4-2131-4ab7-9e9d-202701010015', null, 'phase59c-owner-device-v1'
    );
  exception when invalid_parameter_value then denied:=true;
  end;
  if not denied then raise exception 'null decision was unexpectedly accepted'; end if;

  perform set_config('request.jwt.claims',
    '{"sub":"e7c6a8d4-2131-4ab7-9e9d-202701010001","role":"authenticated","client_id":"phase59c-test-client"}',true);
  perform set_config('request.jwt.claim.sub','e7c6a8d4-2131-4ab7-9e9d-202701010001',true);
  denied:=false;
  begin perform public.dashpie_list_task_proposals(50);
  exception when insufficient_privilege then denied:=true; end;
  if not denied then raise exception 'OAuth client unexpectedly listed proposals'; end if;
  denied:=false;
  begin perform public.dashpie_decide_task_proposal('e7c6a8d4-2131-4ab7-9e9d-202701010015','approve','phase59c-owner-device-v1');
  exception when insufficient_privilege then denied:=true; end;
  if not denied then raise exception 'OAuth client unexpectedly approved a proposal'; end if;

end;
$$;

reset role;

do $$
declare
  u uuid := 'e7c6a8d4-2131-4ab7-9e9d-202701010001';
  title_now text;
  version_now integer;
  n integer;
begin
  select count(*) into n from public.tasks where user_id=u and title='Approved proposal task';
  if n<>1 then raise exception 'approval must create exactly one task, got %',n; end if;

  select title,version into title_now,version_now
  from public.tasks where id='phase59c-stale-task' and user_id=u;
  if title_now<>'Keep current title' or version_now<>2 then
    raise exception 'stale proposal modified current task';
  end if;

  select title,version into title_now,version_now
  from public.tasks where id='phase59c-update-task' and user_id=u;
  if title_now<>'Updated after review' or version_now<>4 then
    raise exception 'approved update did not preserve canonical task versioning';
  end if;

  if (select status from private.dashpie_task_proposals where id='e7c6a8d4-2131-4ab7-9e9d-202701010013')<>'rejected'
    or (select status from private.dashpie_task_proposals where id='e7c6a8d4-2131-4ab7-9e9d-202701010012')<>'conflict'
    or (select status from private.dashpie_task_proposals where id='e7c6a8d4-2131-4ab7-9e9d-202701010014')<>'expired'
    or (select status from private.dashpie_task_proposals where id='e7c6a8d4-2131-4ab7-9e9d-202701010015')<>'pending'
    or (select status from private.dashpie_task_proposals where id='e7c6a8d4-2131-4ab7-9e9d-202701010016')<>'applied' then
    raise exception 'unexpected proposal lifecycle state';
  end if;

  select count(*) into n from public.sync_mutations
  where user_id=u and client_mutation_id='mcp-proposal-e7c6a8d421314ab79e9d202701010011' and status='applied';
  if n<>1 then raise exception 'canonical sync mutation is missing or duplicated'; end if;

  select count(*) into n from public.sync_mutations
  where user_id=u and client_mutation_id='mcp-proposal-e7c6a8d421314ab79e9d202701010016' and status='applied';
  if n<>1 then raise exception 'canonical update mutation is missing or duplicated'; end if;

  if (select entity_id from private.dashpie_task_proposals where id='e7c6a8d4-2131-4ab7-9e9d-202701010011') is not null
     or (select result_entity_id from private.dashpie_task_proposals where id='e7c6a8d4-2131-4ab7-9e9d-202701010011') is null then
    raise exception 'create proposal must preserve a null target id and store the created id separately';
  end if;

  select count(*) into n from public.sync_events
  where user_id=u and entity_type='task' and entity_id=(
    select result_entity_id from private.dashpie_task_proposals where id='e7c6a8d4-2131-4ab7-9e9d-202701010011'
  ) and operation='insert';
  if n<>1 then raise exception 'approved task did not emit exactly one sync event'; end if;

  select count(*) into n from public.sync_events
  where user_id=u and entity_type='task' and entity_id='phase59c-update-task' and operation='update';
  if n<>1 then raise exception 'approved update did not emit exactly one update event'; end if;

  select count(*) into n from public.audit_events
  where user_id=u and entity_type='task_proposal'
    and action in ('mcp.task_proposal.approved','mcp.task_proposal.rejected','mcp.task_proposal.expired','mcp.task_proposal.conflict');
  if n<4 then raise exception 'proposal decisions/expiry lack audit events'; end if;

  if not exists (
    select 1 from public.device_sessions
    where user_id=u and device_id='phase59c-owner-device-v1' and revoked_at is null
  ) then
    raise exception 'canonical approval was not attributed to the active app device';
  end if;
  if exists (
    select 1 from public.device_sessions
    where user_id=u and device_id='dashpie-mcp-review-v1'
  ) then
    raise exception 'approval must not create a synthetic device session';
  end if;

  if has_function_privilege('anon','public.dashpie_list_task_proposals(integer)','EXECUTE')
    or has_function_privilege('anon','public.dashpie_decide_task_proposal(uuid,text,text)','EXECUTE')
    or not has_function_privilege('authenticated','public.dashpie_list_task_proposals(integer)','EXECUTE')
    or not has_function_privilege('authenticated','public.dashpie_decide_task_proposal(uuid,text,text)','EXECUTE') then
    raise exception 'public proposal RPC wrappers must be authenticated-only';
  end if;
end;
$$;

rollback;
