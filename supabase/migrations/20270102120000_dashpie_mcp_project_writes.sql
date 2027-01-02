-- MCP project create/update with the same owner-bound OAuth grant and canonical sync path as task writes.
create table private.dashpie_mcp_project_writes (
  id uuid primary key default extensions.gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  oauth_client_id text not null,
  request_key text not null check (length(request_key) between 8 and 128),
  operation text not null check (operation in ('project.create','project.update')),
  entity_id text not null,
  payload_hash text not null check (payload_hash ~ '^[0-9a-f]{64}$'),
  status text not null default 'processing' check (status in ('processing','applied','conflict','failed')),
  result_json jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  completed_at timestamptz,
  unique (user_id, oauth_client_id, request_key)
);
alter table private.dashpie_mcp_project_writes enable row level security;
alter table private.dashpie_mcp_project_writes force row level security;
revoke all on table private.dashpie_mcp_project_writes from public, anon, authenticated;

create table private.dashpie_project_proposals (
  id uuid primary key default extensions.gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  oauth_client_id text not null,
  request_key text not null check (length(request_key) between 8 and 128),
  operation text not null check (operation in ('project.create','project.update')),
  entity_id text,
  base_version integer not null default 0 check (base_version >= 0),
  payload_json jsonb not null check (jsonb_typeof(payload_json) = 'object'),
  payload_hash text not null check (payload_hash ~ '^[0-9a-f]{64}$'),
  status text not null default 'pending' check (status in ('pending','applied','rejected','expired','conflict','failed')),
  expires_at timestamptz not null default (now() + interval '10 minutes'),
  created_at timestamptz not null default now(),
  decided_at timestamptz,
  applied_at timestamptz,
  result_entity_id text,
  unique (user_id, oauth_client_id, request_key),
  check ((operation='project.create' and entity_id is null and base_version=0)
      or (operation='project.update' and entity_id is not null and base_version>0))
);
alter table private.dashpie_project_proposals enable row level security;
alter table private.dashpie_project_proposals force row level security;
revoke all on table private.dashpie_project_proposals from public, anon, authenticated;
create index dashpie_project_proposals_owner_idx on private.dashpie_project_proposals(user_id,created_at desc);
comment on table private.dashpie_project_proposals is 'Owner-bound immutable MCP project proposals. No direct API access.';

create or replace function private.dashpie_mcp_write_project(
  p_operation text,p_entity_id text,p_base_version integer,p_payload jsonb,p_request_key text,p_device_id text
) returns jsonb language plpgsql security definer set search_path='' as $$
declare
  v_user_id uuid:=auth.uid();
  v_client_id text:=auth.jwt()->>'client_id';
  v_existing private.dashpie_mcp_project_writes%rowtype;
  v_write_id uuid;
  v_target_id text;
  v_hash text;
  v_sync jsonb;
  v_item jsonb;
  v_status text;
  v_error text;
  v_result jsonb;
begin
  if v_user_id is null or not private.is_dashpie_write_oauth_client() then
    raise exception using errcode='42501',message='Dashpie MCP project-write access is not enabled for this OAuth client';
  end if;
  if v_client_id is null or p_request_key is null or length(p_request_key) not between 8 and 128
     or p_device_id is null or length(btrim(p_device_id)) not between 8 and 128 then
    raise exception using errcode='22023',message='Invalid MCP project-write identity';
  end if;
  if p_operation not in ('project.create','project.update') or jsonb_typeof(p_payload) is distinct from 'object'
     or octet_length(p_payload::text)>8192 then
    raise exception using errcode='22023',message='Invalid project-write payload';
  end if;
  if exists(select 1 from jsonb_object_keys(p_payload) k where k <> all(array['name','description','status','priority','startDate','dueDate','archived'])) then
    raise exception using errcode='22023',message='Unsupported project field';
  end if;
  if p_operation='project.create' then
    if p_entity_id is not null or coalesce(p_base_version,-1)<>0
       or nullif(btrim(p_payload->>'name'),'') is null or length(p_payload->>'name')>200 then
      raise exception using errcode='22023',message='Invalid project create request';
    end if;
    v_target_id:=extensions.gen_random_uuid()::text;
  else
    if p_entity_id is null or length(p_entity_id) not between 1 and 128 or p_base_version is null or p_base_version<1 or p_payload='{}'::jsonb then
      raise exception using errcode='22023',message='Invalid project update request';
    end if;
    v_target_id:=p_entity_id;
    if not exists(select 1 from public.projects where user_id=v_user_id and id=v_target_id and deleted_at is null) then
      raise exception using errcode='P0002',message='Project not found';
    end if;
  end if;
  if p_payload ? 'name' and (jsonb_typeof(p_payload->'name') is distinct from 'string' or length(btrim(p_payload->>'name'))<1 or length(p_payload->>'name')>200) then
    raise exception using errcode='22023',message='Invalid project name';
  end if;
  if p_payload ? 'description' and (jsonb_typeof(p_payload->'description') is distinct from 'string' or length(p_payload->>'description')>4000) then
    raise exception using errcode='22023',message='Invalid project description';
  end if;
  if p_payload ? 'status' and (jsonb_typeof(p_payload->'status') is distinct from 'string' or p_payload->>'status' not in ('Planning','In Progress','On Hold','Completed')) then
    raise exception using errcode='22023',message='Invalid project status';
  end if;
  if p_payload ? 'priority' and (jsonb_typeof(p_payload->'priority') is distinct from 'string' or p_payload->>'priority' not in ('Low','Medium','High')) then
    raise exception using errcode='22023',message='Invalid project priority';
  end if;
  if p_payload ? 'archived' and jsonb_typeof(p_payload->'archived') is distinct from 'boolean' then
    raise exception using errcode='22023',message='Invalid archived flag';
  end if;
  if p_payload ? 'startDate' and (jsonb_typeof(p_payload->'startDate') is distinct from 'string' or (p_payload->>'startDate')<>'' and (p_payload->>'startDate') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$') then
    raise exception using errcode='22023',message='Invalid project start date';
  end if;
  if p_payload ? 'dueDate' and (jsonb_typeof(p_payload->'dueDate') is distinct from 'string' or (p_payload->>'dueDate')<>'' and (p_payload->>'dueDate') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$') then
    raise exception using errcode='22023',message='Invalid project due date';
  end if;
  if p_payload ? 'startDate' and p_payload->>'startDate'<>'' then perform (p_payload->>'startDate')::date; end if;
  if p_payload ? 'dueDate' and p_payload->>'dueDate'<>'' then perform (p_payload->>'dueDate')::date; end if;

  v_hash:=encode(extensions.digest(convert_to(p_operation||':'||coalesce(p_entity_id,'')||':'||coalesce(p_base_version,0)::text||':'||p_payload::text,'UTF8'),'sha256'),'hex');
  insert into private.dashpie_mcp_project_writes(user_id,oauth_client_id,request_key,operation,entity_id,payload_hash)
  values(v_user_id,v_client_id,p_request_key,p_operation,v_target_id,v_hash)
  on conflict(user_id,oauth_client_id,request_key) do nothing returning id into v_write_id;
  if v_write_id is null then
    select * into v_existing from private.dashpie_mcp_project_writes
    where user_id=v_user_id and oauth_client_id=v_client_id and request_key=p_request_key for update;
    if v_existing.payload_hash<>v_hash then raise exception using errcode='22023',message='Request key was already used for a different project mutation'; end if;
    return v_existing.result_json||jsonb_build_object('duplicate',true);
  end if;
  v_sync:=private.dashpie_push_mutations(p_device_id,jsonb_build_array(jsonb_build_object(
    'clientMutationId','mcp-project-'||replace(v_write_id::text,'-',''),
    'entityType','project','entityId',v_target_id,
    'operation',case when p_operation='project.create' then 'create' else 'update' end,
    'baseVersion',p_base_version,'payload',p_payload
  )));
  v_item:=v_sync->'results'->0;
  v_status:=v_item->>'status';
  v_error:=v_item->>'errorCode';
  v_result:=jsonb_build_object('operation',p_operation,
    'status',case when v_status='applied' then 'applied' when v_status='conflict' then 'conflict' else 'failed' end,
    'project_id',case when v_status='applied' then v_target_id else null end,
    'entity_version',v_item->'entityVersion','server_revision',v_item->'serverRevision',
    'error_code',case when v_status='applied' then null else v_error end,'duplicate',false);
  update private.dashpie_mcp_project_writes set status=v_result->>'status',result_json=v_result,completed_at=now() where id=v_write_id;
  insert into public.audit_events(user_id,actor,action,entity_type,entity_id,metadata_json)
  values(v_user_id,'mcp',case when p_operation='project.create' then 'mcp.project.created' else 'mcp.project.updated' end,
    'project',v_target_id,jsonb_build_object('oauth_client_id',v_client_id,'request_key',p_request_key,'outcome',v_result->>'status','error_code',v_error));
  return v_result;
end; $$;
revoke all on function private.dashpie_mcp_write_project(text,text,integer,jsonb,text,text) from public,anon;
grant execute on function private.dashpie_mcp_write_project(text,text,integer,jsonb,text,text) to authenticated;
create or replace function public.dashpie_mcp_write_project(p_operation text,p_entity_id text,p_base_version integer,p_payload jsonb,p_request_key text,p_device_id text)
returns jsonb language sql security invoker set search_path='' as $$
select private.dashpie_mcp_write_project(p_operation,p_entity_id,p_base_version,p_payload,p_request_key,p_device_id); $$;
revoke all on function public.dashpie_mcp_write_project(text,text,integer,jsonb,text,text) from public,anon;
grant execute on function public.dashpie_mcp_write_project(text,text,integer,jsonb,text,text) to authenticated;

-- Project proposal creation uses the same OAuth write grant; only the owner app can decide.
create or replace function private.dashpie_create_project_proposal(
 p_operation text,p_entity_id text,p_base_version integer,p_payload jsonb,p_request_key text
) returns jsonb language plpgsql security definer set search_path='' as $$
declare v_user uuid:=auth.uid(); v_client text:=auth.jwt()->>'client_id'; v_hash text; v_id uuid; v_existing private.dashpie_project_proposals%rowtype;
begin
 if v_user is null or not private.is_dashpie_write_oauth_client() then raise exception using errcode='42501',message='MCP project proposal access is not enabled'; end if;
 if p_operation not in ('project.create','project.update') or jsonb_typeof(p_payload) is distinct from 'object' or octet_length(p_payload::text)>8192 then raise exception using errcode='22023',message='Invalid project proposal'; end if;
 if exists(select 1 from jsonb_object_keys(p_payload) k where k <> all(array['name','description','status','priority','startDate','dueDate','archived'])) then raise exception using errcode='22023',message='Unsupported project proposal field'; end if;
 if p_operation='project.create' then
  if p_entity_id is not null or coalesce(p_base_version,-1)<>0 or nullif(btrim(p_payload->>'name'),'') is null then raise exception using errcode='22023',message='Invalid project create proposal'; end if;
 else
  if p_entity_id is null or p_base_version is null or p_base_version<1 or p_payload='{}'::jsonb then raise exception using errcode='22023',message='Invalid project update proposal'; end if;
  if not exists(select 1 from public.projects where user_id=v_user and id=p_entity_id and deleted_at is null and version=p_base_version) then raise exception using errcode='40001',message='Project version changed or project not found'; end if;
 end if;
 v_hash:=encode(extensions.digest(convert_to(p_operation||':'||coalesce(p_entity_id,'')||':'||coalesce(p_base_version,0)::text||':'||p_payload::text,'UTF8'),'sha256'),'hex');
 insert into private.dashpie_project_proposals(user_id,oauth_client_id,request_key,operation,entity_id,base_version,payload_json,payload_hash)
 values(v_user,v_client,p_request_key,p_operation,p_entity_id,p_base_version,p_payload,v_hash)
 on conflict(user_id,oauth_client_id,request_key) do nothing returning id into v_id;
 if v_id is null then
  select * into v_existing from private.dashpie_project_proposals where user_id=v_user and oauth_client_id=v_client and request_key=p_request_key;
  if v_existing.payload_hash<>v_hash then raise exception using errcode='22023',message='Request key was already used for a different project proposal'; end if;
  return jsonb_build_object('proposal_id',v_existing.id,'operation',v_existing.operation,'status',v_existing.status,'expires_at',v_existing.expires_at,'duplicate',true);
 end if;
 return jsonb_build_object('proposal_id',v_id,'operation',p_operation,'status','pending','expires_at',now()+interval '10 minutes','duplicate',false);
end; $$;
revoke all on function private.dashpie_create_project_proposal(text,text,integer,jsonb,text) from public,anon;
grant execute on function private.dashpie_create_project_proposal(text,text,integer,jsonb,text) to authenticated;
create or replace function public.dashpie_create_project_proposal(p_operation text,p_entity_id text,p_base_version integer,p_payload jsonb,p_request_key text)
returns jsonb language sql security invoker set search_path='' as $$ select private.dashpie_create_project_proposal(p_operation,p_entity_id,p_base_version,p_payload,p_request_key); $$;
revoke all on function public.dashpie_create_project_proposal(text,text,integer,jsonb,text) from public,anon;
grant execute on function public.dashpie_create_project_proposal(text,text,integer,jsonb,text) to authenticated;

-- Permit only a matching project-write ledger capability through the canonical sync RPC.
do $migration$
declare v_def text; v_guard text := 'or (v_operation = ''create'' and v_base_version <> 0) then';
 v_patch text := $patch$
or (v_operation = 'create' and v_base_version <> 0)
       or (
         (select auth.jwt() ->> 'client_id') is not null
         and (
           v_entity_type <> 'project'
           or v_operation not in ('create','update')
           or not exists (
             select 1 from private.dashpie_mcp_project_writes w
             where w.user_id=v_user_id
               and w.oauth_client_id=(select auth.jwt()->>'client_id')
               and w.entity_id=v_entity_id
               and w.operation=case when v_operation='create' then 'project.create' else 'project.update' end
               and w.status='processing'
               and v_client_mutation_id='mcp-project-'||replace(w.id::text,'-','')
               and w.payload_hash=encode(extensions.digest(convert_to(
                 case when v_operation='create' then 'project.create::' else 'project.update:'||v_entity_id||':' end
                 ||v_base_version::text||':'||v_payload::text,'UTF8'),'sha256'),'hex')
           )
         )
       ) then
$patch$;
begin
 v_def:=pg_get_functiondef('private.dashpie_push_mutations(text,jsonb)'::regprocedure);
 if strpos(v_def,v_guard)=0 then raise exception 'Dashpie sync RPC definition changed; refusing project write patch'; end if;
 v_def:=replace(v_def,v_guard,v_patch); execute v_def;
end; $migration$;


create or replace function private.dashpie_list_project_proposals(p_limit integer default 50)
returns jsonb language plpgsql security definer set search_path='' as $$
declare v_user uuid:=auth.uid(); v_limit integer:=greatest(1,least(coalesce(p_limit,50),50));
begin
 if v_user is null or not private.is_dashpie_owner() or (auth.jwt()->>'client_id') is not null then
  raise exception using errcode='42501',message='Direct Dashpie owner session required';
 end if;
 with expired as (
  update private.dashpie_project_proposals set status='expired',decided_at=now()
  where user_id=v_user and status='pending' and expires_at<=now()
  returning id,operation,oauth_client_id
 )
 insert into public.audit_events(user_id,actor,action,entity_type,entity_id,metadata_json)
 select v_user,'owner','mcp.project_proposal.expired','project_proposal',id::text,
  jsonb_build_object('operation',operation,'oauth_client_id',oauth_client_id,'outcome','expired') from expired;
 return (select jsonb_build_object('proposals',coalesce(jsonb_agg(jsonb_build_object(
  'id',p.id,'operation',p.operation,'entity_id',p.entity_id,'result_entity_id',p.result_entity_id,
  'base_version',p.base_version,'payload_json',p.payload_json,'oauth_client_id',p.oauth_client_id,
  'status',p.status,'expires_at',p.expires_at,'created_at',p.created_at,'decided_at',p.decided_at,'applied_at',p.applied_at
 ) order by p.created_at desc),'[]'::jsonb)) from (
  select * from private.dashpie_project_proposals where user_id=v_user order by created_at desc limit v_limit
 ) p);
end; $$;
revoke all on function private.dashpie_list_project_proposals(integer) from public,anon;
grant execute on function private.dashpie_list_project_proposals(integer) to authenticated;
create or replace function public.dashpie_list_project_proposals(p_limit integer default 50)
returns jsonb language sql security invoker set search_path='' as $$ select private.dashpie_list_project_proposals(p_limit); $$;
revoke all on function public.dashpie_list_project_proposals(integer) from public,anon;
grant execute on function public.dashpie_list_project_proposals(integer) to authenticated;

create or replace function private.dashpie_decide_project_proposal(p_proposal_id uuid,p_decision text,p_device_id text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 v_user uuid:=auth.uid(); v_p private.dashpie_project_proposals%rowtype;
 v_id text; v_hash text; v_sync jsonb; v_item jsonb; v_status text; v_error text;
begin
 if v_user is null or not private.is_dashpie_owner() or (auth.jwt()->>'client_id') is not null then
  raise exception using errcode='42501',message='Direct Dashpie owner session required';
 end if;
 if p_decision not in ('approve','reject') or p_device_id is null or length(btrim(p_device_id)) not between 8 and 128 then
  raise exception using errcode='22023',message='Invalid project proposal decision';
 end if;
 select * into v_p from private.dashpie_project_proposals where id=p_proposal_id and user_id=v_user for update;
 if not found then raise exception using errcode='P0002',message='Project proposal not found'; end if;
 if v_p.status<>'pending' then return jsonb_build_object('proposal_id',v_p.id,'status',v_p.status,'duplicate',true,'operation',v_p.operation); end if;
 if v_p.expires_at<=now() then
  update private.dashpie_project_proposals set status='expired',decided_at=now() where id=v_p.id;
  return jsonb_build_object('proposal_id',v_p.id,'status','expired','duplicate',false);
 end if;
 if p_decision='reject' then
  update private.dashpie_project_proposals set status='rejected',decided_at=now() where id=v_p.id;
  insert into public.audit_events(user_id,actor,action,entity_type,entity_id,metadata_json)
  values(v_user,'owner','mcp.project_proposal.rejected','project_proposal',v_p.id::text,jsonb_build_object('operation',v_p.operation,'oauth_client_id',v_p.oauth_client_id));
  return jsonb_build_object('proposal_id',v_p.id,'status','rejected','duplicate',false);
 end if;
 v_hash:=encode(extensions.digest(convert_to(v_p.operation||':'||coalesce(v_p.entity_id,'')||':'||v_p.base_version::text||':'||v_p.payload_json::text,'UTF8'),'sha256'),'hex');
 if v_hash<>v_p.payload_hash then
  update private.dashpie_project_proposals set status='failed',decided_at=now() where id=v_p.id;
  return jsonb_build_object('proposal_id',v_p.id,'status','failed','error_code','payload_integrity','duplicate',false);
 end if;
 if v_p.operation='project.update' and not exists(
  select 1 from public.projects where user_id=v_user and id=v_p.entity_id and deleted_at is null and version=v_p.base_version for update
 ) then
  update private.dashpie_project_proposals set status='conflict',decided_at=now() where id=v_p.id;
  return jsonb_build_object('proposal_id',v_p.id,'status','conflict','error_code','version_conflict','duplicate',false);
 end if;
 v_id:=coalesce(v_p.entity_id,extensions.gen_random_uuid()::text);
 v_sync:=private.dashpie_push_mutations(p_device_id,jsonb_build_array(jsonb_build_object(
  'clientMutationId','owner-project-proposal-'||replace(v_p.id::text,'-',''),
  'entityType','project','entityId',v_id,
  'operation',case when v_p.operation='project.create' then 'create' else 'update' end,
  'baseVersion',v_p.base_version,'payload',v_p.payload_json
 )));
 v_item:=v_sync->'results'->0; v_status:=v_item->>'status'; v_error:=v_item->>'errorCode';
 update private.dashpie_project_proposals set status=case when v_status='applied' then 'applied' when v_status='conflict' then 'conflict' else 'failed' end,
  decided_at=now(),applied_at=case when v_status='applied' then now() else null end,
  result_entity_id=case when v_status='applied' then v_id else null end where id=v_p.id;
 insert into public.audit_events(user_id,actor,action,entity_type,entity_id,metadata_json)
 values(v_user,'owner','mcp.project_proposal.'||case when v_status='applied' then 'approved' else 'decision_failed' end,
  'project_proposal',v_p.id::text,jsonb_build_object('operation',v_p.operation,'oauth_client_id',v_p.oauth_client_id,'outcome',v_status,'error_code',v_error));
 return jsonb_build_object('proposal_id',v_p.id,'status',case when v_status='applied' then 'applied' when v_status='conflict' then 'conflict' else 'failed' end,
  'entity_id',case when v_status='applied' then v_id else null end,'error_code',v_error,'duplicate',false);
end; $$;
revoke all on function private.dashpie_decide_project_proposal(uuid,text,text) from public,anon;
grant execute on function private.dashpie_decide_project_proposal(uuid,text,text) to authenticated;
create or replace function public.dashpie_decide_project_proposal(p_proposal_id uuid,p_decision text,p_device_id text)
returns jsonb language sql security invoker set search_path='' as $$ select private.dashpie_decide_project_proposal(p_proposal_id,p_decision,p_device_id); $$;
revoke all on function public.dashpie_decide_project_proposal(uuid,text,text) from public,anon;
grant execute on function public.dashpie_decide_project_proposal(uuid,text,text) to authenticated;
