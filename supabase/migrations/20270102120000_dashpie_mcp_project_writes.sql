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
  if p_operation is null or p_operation not in ('project.create','project.update') or jsonb_typeof(p_payload) is distinct from 'object'
     or octet_length(p_payload::text)>8192 then
    raise exception using errcode='22023',message='Invalid project-write payload';
  end if;
  if exists(select 1 from jsonb_object_keys(p_payload) as supplied(key) where supplied.key <> all(array['name','description','status','priority','startDate','dueDate','archived'])) then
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
  if p_payload ? 'status' and (jsonb_typeof(p_payload->'status') is distinct from 'string' or p_payload->>'status' not in ('Planning','Active','On Hold','Completed')) then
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
  if p_payload ? 'startDate' and p_payload->>'startDate'<>'' then
    begin
      perform (p_payload->>'startDate')::date;
    exception when invalid_datetime_format or datetime_field_overflow then
      raise exception using errcode='22023',message='Invalid project start date';
    end;
  end if;
  if p_payload ? 'dueDate' and p_payload->>'dueDate'<>'' then
    begin
      perform (p_payload->>'dueDate')::date;
    exception when invalid_datetime_format or datetime_field_overflow then
      raise exception using errcode='22023',message='Invalid project due date';
    end;
  end if;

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
  begin
    v_sync:=private.dashpie_push_mutations(p_device_id,jsonb_build_array(jsonb_build_object(
      'clientMutationId','mcp-project-'||replace(v_write_id::text,'-',''),
      'entityType','project','entityId',v_target_id,
      'operation',case when p_operation='project.create' then 'create' else 'update' end,
      'baseVersion',p_base_version,'payload',p_payload
    )));
    v_item:=v_sync->'results'->0;
    v_status:=v_item->>'status';
    v_error:=v_item->>'errorCode';
  exception
    when others then
      v_status:='failed';
      v_error:=sqlstate;
      v_item:='{}'::jsonb;
  end;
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
declare
 v_user uuid:=auth.uid();
 v_client text:=auth.jwt()->>'client_id';
 v_hash text;
 v_id uuid;
 v_existing private.dashpie_project_proposals%rowtype;
begin
 if v_user is null or not private.is_dashpie_write_oauth_client() then
  raise exception using errcode='42501',message='MCP project proposal access is not enabled';
 end if;
 if v_client is null or p_request_key is null or length(p_request_key) not between 8 and 128 then
  raise exception using errcode='22023',message='Invalid project proposal identity';
 end if;
 if p_operation is null or p_operation not in ('project.create','project.update')
    or jsonb_typeof(p_payload) is distinct from 'object'
    or octet_length(p_payload::text)>8192 then
  raise exception using errcode='22023',message='Invalid project proposal';
 end if;
 if exists(
  select 1 from jsonb_object_keys(p_payload) as supplied(key)
  where supplied.key <> all(array['name','description','status','priority','startDate','dueDate','archived'])
 ) then
  raise exception using errcode='22023',message='Unsupported project proposal field';
 end if;

 if p_operation='project.create' then
  if p_entity_id is not null or coalesce(p_base_version,-1)<>0
     or jsonb_typeof(p_payload->'name') is distinct from 'string'
     or nullif(btrim(p_payload->>'name'),'') is null
     or length(p_payload->>'name')>200 then
   raise exception using errcode='22023',message='Invalid project create proposal';
  end if;
 else
  if p_entity_id is null or length(p_entity_id) not between 1 and 128
     or p_base_version is null or p_base_version<1 or p_payload='{}'::jsonb then
   raise exception using errcode='22023',message='Invalid project update proposal';
  end if;
  if not exists(
   select 1 from public.projects
   where user_id=v_user and id=p_entity_id and deleted_at is null and version=p_base_version
  ) then
   raise exception using errcode='40001',message='Project version changed or project not found';
  end if;
 end if;

 if p_payload ? 'name' and (
  jsonb_typeof(p_payload->'name') is distinct from 'string'
  or length(btrim(p_payload->>'name'))<1
  or length(p_payload->>'name')>200
 ) then raise exception using errcode='22023',message='Invalid project name'; end if;
 if p_payload ? 'description' and (
  jsonb_typeof(p_payload->'description') is distinct from 'string'
  or length(p_payload->>'description')>4000
 ) then raise exception using errcode='22023',message='Invalid project description'; end if;
 if p_payload ? 'status' and (
  jsonb_typeof(p_payload->'status') is distinct from 'string'
  or p_payload->>'status' not in ('Planning','Active','On Hold','Completed')
 ) then raise exception using errcode='22023',message='Invalid project status'; end if;
 if p_payload ? 'priority' and (
  jsonb_typeof(p_payload->'priority') is distinct from 'string'
  or p_payload->>'priority' not in ('Low','Medium','High')
 ) then raise exception using errcode='22023',message='Invalid project priority'; end if;
 if p_payload ? 'archived' and jsonb_typeof(p_payload->'archived') is distinct from 'boolean' then
  raise exception using errcode='22023',message='Invalid archived flag';
 end if;

 if p_payload ? 'startDate' then
  if jsonb_typeof(p_payload->'startDate') is distinct from 'string'
     or (p_payload->>'startDate')<>'' and (p_payload->>'startDate') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then
   raise exception using errcode='22023',message='Invalid project start date';
  end if;
  if (p_payload->>'startDate')<>'' then
   begin
    perform (p_payload->>'startDate')::date;
   exception when invalid_datetime_format or datetime_field_overflow then
    raise exception using errcode='22023',message='Invalid project start date';
   end;
  end if;
 end if;
 if p_payload ? 'dueDate' then
  if jsonb_typeof(p_payload->'dueDate') is distinct from 'string'
     or (p_payload->>'dueDate')<>'' and (p_payload->>'dueDate') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then
   raise exception using errcode='22023',message='Invalid project due date';
  end if;
  if (p_payload->>'dueDate')<>'' then
   begin
    perform (p_payload->>'dueDate')::date;
   exception when invalid_datetime_format or datetime_field_overflow then
    raise exception using errcode='22023',message='Invalid project due date';
   end;
  end if;
 end if;

 v_hash:=encode(extensions.digest(convert_to(
  p_operation||':'||coalesce(p_entity_id,'')||':'||coalesce(p_base_version,0)::text||':'||p_payload::text,'UTF8'
 ),'sha256'),'hex');
 insert into private.dashpie_project_proposals(
  user_id,oauth_client_id,request_key,operation,entity_id,base_version,payload_json,payload_hash
 ) values (
  v_user,v_client,p_request_key,p_operation,p_entity_id,p_base_version,p_payload,v_hash
 )
 on conflict(user_id,oauth_client_id,request_key) do nothing
 returning id into v_id;

 if v_id is null then
  select * into v_existing
  from private.dashpie_project_proposals
  where user_id=v_user and oauth_client_id=v_client and request_key=p_request_key
  for update;
  if v_existing.payload_hash<>v_hash then
   raise exception using errcode='22023',message='Request key was already used for a different project proposal';
  end if;
  return jsonb_build_object(
   'proposal_id',v_existing.id,
   'operation',v_existing.operation,
   'status',v_existing.status,
   'expires_at',v_existing.expires_at,
   'duplicate',true
  );
 end if;

 return jsonb_build_object(
  'proposal_id',v_id,
  'operation',p_operation,
  'status','pending',
  'expires_at',now()+interval '10 minutes',
  'duplicate',false
 );
end; $$;
revoke all on function private.dashpie_create_project_proposal(text,text,integer,jsonb,text) from public,anon;
grant execute on function private.dashpie_create_project_proposal(text,text,integer,jsonb,text) to authenticated;
create or replace function public.dashpie_create_project_proposal(p_operation text,p_entity_id text,p_base_version integer,p_payload jsonb,p_request_key text)
returns jsonb language sql security invoker set search_path='' as $$
 select private.dashpie_create_project_proposal(p_operation,p_entity_id,p_base_version,p_payload,p_request_key);
$$;
revoke all on function public.dashpie_create_project_proposal(text,text,integer,jsonb,text) from public,anon;
grant execute on function public.dashpie_create_project_proposal(text,text,integer,jsonb,text) to authenticated;


-- Owner-only project proposal review. MCP may submit a proposal but cannot list,
-- approve, reject, or materialize it.
create or replace function private.dashpie_list_project_proposals(p_limit integer default 50)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_limit integer := greatest(1, least(coalesce(p_limit, 50), 50));
begin
  if v_user_id is null
     or not private.is_dashpie_owner()
     or (auth.jwt() ->> 'client_id') is not null then
    raise exception using errcode = '42501', message = 'Direct Dashpie owner session required';
  end if;

  with expired as (
    update private.dashpie_project_proposals
    set status = 'expired', decided_at = now()
    where user_id = v_user_id
      and status = 'pending'
      and expires_at <= now()
    returning id, operation, oauth_client_id
  )
  insert into public.audit_events (
    user_id, actor, action, entity_type, entity_id, metadata_json
  )
  select v_user_id, 'owner', 'mcp.project_proposal.expired', 'project_proposal', id::text,
    jsonb_build_object(
      'operation', operation,
      'oauth_client_id', oauth_client_id,
      'outcome', 'expired'
    )
  from expired;

  return (
    select jsonb_build_object(
      'proposals',
      coalesce(
        jsonb_agg(
          jsonb_build_object(
            'id', proposal.id,
            'operation', proposal.operation,
            'entity_id', proposal.entity_id,
            'result_entity_id', proposal.result_entity_id,
            'base_version', proposal.base_version,
            'payload_json', proposal.payload_json,
            'oauth_client_id', proposal.oauth_client_id,
            'status', proposal.status,
            'expires_at', proposal.expires_at,
            'created_at', proposal.created_at,
            'decided_at', proposal.decided_at,
            'applied_at', proposal.applied_at
          ) order by proposal.created_at desc
        ),
        '[]'::jsonb
      )
    )
    from (
      select *
      from private.dashpie_project_proposals
      where user_id = v_user_id
      order by created_at desc
      limit v_limit
    ) proposal
  );
end;
$$;

revoke all on function private.dashpie_list_project_proposals(integer) from public, anon;
grant execute on function private.dashpie_list_project_proposals(integer) to authenticated;

create or replace function private.dashpie_decide_project_proposal(
  p_proposal_id uuid,
  p_decision text,
  p_device_id text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_proposal private.dashpie_project_proposals%rowtype;
  v_entity_id text;
  v_project_version integer;
  v_project_deleted_at timestamptz;
  v_hash text;
  v_sync_result jsonb;
  v_mutation_result jsonb;
  v_mutation_id text;
  v_mutation_status text;
  v_error_code text;
  v_outcome text;
begin
  if v_user_id is null
     or not private.is_dashpie_owner()
     or (auth.jwt() ->> 'client_id') is not null then
    raise exception using errcode = '42501', message = 'Direct Dashpie owner session required';
  end if;

  if p_proposal_id is null or p_decision is null or p_decision not in ('approve', 'reject') then
    raise exception using errcode = '22023', message = 'Invalid project proposal decision';
  end if;

  if p_device_id is null or length(btrim(p_device_id)) < 8 or length(btrim(p_device_id)) > 128 then
    raise exception using errcode = '22023', message = 'Valid active Dashpie device id required';
  end if;

  select *
  into v_proposal
  from private.dashpie_project_proposals
  where id = p_proposal_id
    and user_id = v_user_id
  for update;

  if not found then
    raise exception using errcode = 'P0002', message = 'Project proposal not found';
  end if;

  if v_proposal.status <> 'pending' then
    return jsonb_build_object(
      'proposal_id', v_proposal.id,
      'status', v_proposal.status,
      'entity_id', v_proposal.result_entity_id,
      'duplicate', true,
      'operation', v_proposal.operation
    );
  end if;

  if v_proposal.expires_at <= now() then
    update private.dashpie_project_proposals
    set status = 'expired', decided_at = now()
    where id = v_proposal.id and user_id = v_user_id;

    insert into public.audit_events (
      user_id, actor, action, entity_type, entity_id, metadata_json
    ) values (
      v_user_id, 'owner', 'mcp.project_proposal.expired', 'project_proposal', v_proposal.id::text,
      jsonb_build_object(
        'operation', v_proposal.operation,
        'oauth_client_id', v_proposal.oauth_client_id,
        'outcome', 'expired'
      )
    );

    return jsonb_build_object('proposal_id', v_proposal.id, 'status', 'expired', 'duplicate', false);
  end if;

  if p_decision = 'reject' then
    update private.dashpie_project_proposals
    set status = 'rejected', decided_at = now()
    where id = v_proposal.id and user_id = v_user_id;

    insert into public.audit_events (
      user_id, actor, action, entity_type, entity_id, metadata_json
    ) values (
      v_user_id, 'owner', 'mcp.project_proposal.rejected', 'project_proposal', v_proposal.id::text,
      jsonb_build_object(
        'operation', v_proposal.operation,
        'oauth_client_id', v_proposal.oauth_client_id,
        'outcome', 'rejected'
      )
    );

    return jsonb_build_object('proposal_id', v_proposal.id, 'status', 'rejected', 'duplicate', false);
  end if;

  -- The proposal payload and target are immutable from the API perspective.
  -- Recompute the digest before applying to detect privileged/out-of-band edits.
  v_hash := encode(extensions.digest(convert_to(
    v_proposal.operation || ':' || coalesce(v_proposal.entity_id, '') || ':' ||
    v_proposal.base_version::text || ':' || v_proposal.payload_json::text,
    'UTF8'
  ), 'sha256'), 'hex');

  if v_hash <> v_proposal.payload_hash then
    update private.dashpie_project_proposals
    set status = 'failed', decided_at = now()
    where id = v_proposal.id and user_id = v_user_id;

    insert into public.audit_events (
      user_id, actor, action, entity_type, entity_id, metadata_json
    ) values (
      v_user_id, 'owner', 'mcp.project_proposal.integrity_failed', 'project_proposal', v_proposal.id::text,
      jsonb_build_object(
        'operation', v_proposal.operation,
        'oauth_client_id', v_proposal.oauth_client_id,
        'outcome', 'failed',
        'reason', 'payload_hash_mismatch'
      )
    );

    return jsonb_build_object(
      'proposal_id', v_proposal.id,
      'status', 'failed',
      'error_code', 'payload_integrity',
      'duplicate', false
    );
  end if;

  if v_proposal.operation = 'project.update' then
    select version, deleted_at
    into v_project_version, v_project_deleted_at
    from public.projects
    where user_id = v_user_id
      and id = v_proposal.entity_id
    for update;

    if not found or v_project_deleted_at is not null
       or v_project_version is distinct from v_proposal.base_version then
      update private.dashpie_project_proposals
      set status = 'conflict', decided_at = now()
      where id = v_proposal.id and user_id = v_user_id;

      insert into public.audit_events (
        user_id, actor, action, entity_type, entity_id, metadata_json
      ) values (
        v_user_id, 'owner', 'mcp.project_proposal.conflict', 'project_proposal', v_proposal.id::text,
        jsonb_build_object(
          'operation', v_proposal.operation,
          'oauth_client_id', v_proposal.oauth_client_id,
          'outcome', 'conflict',
          'reason', case
            when v_project_version is null then 'project_unavailable'
            when v_project_deleted_at is not null then 'project_deleted'
            else 'project_version_changed'
          end
        )
      );

      return jsonb_build_object(
        'proposal_id', v_proposal.id,
        'status', 'conflict',
        'error_code', 'project_version_changed',
        'duplicate', false
      );
    end if;

    v_entity_id := v_proposal.entity_id;
  else
    v_entity_id := extensions.gen_random_uuid()::text;
  end if;

  v_mutation_id := 'mcp-project-proposal-' || replace(v_proposal.id::text, '-', '');

  begin
    v_sync_result := private.dashpie_push_mutations(
      btrim(p_device_id),
      jsonb_build_array(jsonb_build_object(
        'clientMutationId', v_mutation_id,
        'entityType', 'project',
        'entityId', v_entity_id,
        'operation', case when v_proposal.operation = 'project.create' then 'create' else 'update' end,
        'baseVersion', v_proposal.base_version,
        'payload', v_proposal.payload_json
      ))
    );

    v_mutation_result := v_sync_result -> 'results' -> 0;
    v_mutation_status := v_mutation_result ->> 'status';
    v_error_code := v_mutation_result ->> 'errorCode';
  exception
    when others then
      v_error_code := sqlstate;
      v_mutation_status := 'error';
  end;

  if v_mutation_status = 'applied' then
    update private.dashpie_project_proposals
    set status = 'applied',
        result_entity_id = v_entity_id,
        decided_at = now(),
        applied_at = now()
    where id = v_proposal.id and user_id = v_user_id;
    v_outcome := 'applied';
  elsif v_mutation_status = 'conflict' then
    update private.dashpie_project_proposals
    set status = 'conflict', decided_at = now()
    where id = v_proposal.id and user_id = v_user_id;
    v_outcome := 'conflict';
  else
    update private.dashpie_project_proposals
    set status = 'failed', decided_at = now()
    where id = v_proposal.id and user_id = v_user_id;
    v_outcome := 'failed';
  end if;

  insert into public.audit_events (
    user_id, actor, action, entity_type, entity_id, metadata_json
  ) values (
    v_user_id,
    'owner',
    case when v_outcome = 'applied'
      then 'mcp.project_proposal.approved'
      else 'mcp.project_proposal.approval_failed'
    end,
    'project_proposal',
    v_proposal.id::text,
    jsonb_build_object(
      'operation', v_proposal.operation,
      'oauth_client_id', v_proposal.oauth_client_id,
      'outcome', v_outcome,
      'error_code', case when v_outcome = 'applied' then null else v_error_code end,
      'entity_id', case when v_outcome = 'applied' then v_entity_id else null end
    )
  );

  return jsonb_build_object(
    'proposal_id', v_proposal.id,
    'status', v_outcome,
    'entity_id', case when v_outcome = 'applied' then v_entity_id else null end,
    'error_code', case when v_outcome = 'applied' then null else v_error_code end,
    'duplicate', false
  );
end;
$$;

revoke all on function private.dashpie_decide_project_proposal(uuid, text, text) from public, anon;
grant execute on function private.dashpie_decide_project_proposal(uuid, text, text) to authenticated;

create or replace function public.dashpie_list_project_proposals(p_limit integer default 50)
returns jsonb
language sql
security invoker
set search_path = ''
as $$
  select private.dashpie_list_project_proposals(p_limit);
$$;

create or replace function public.dashpie_decide_project_proposal(
  p_proposal_id uuid,
  p_decision text,
  p_device_id text
)
returns jsonb
language sql
security invoker
set search_path = ''
as $$
  select private.dashpie_decide_project_proposal(p_proposal_id, p_decision, p_device_id);
$$;

revoke all on function public.dashpie_list_project_proposals(integer) from public, anon;
revoke all on function public.dashpie_decide_project_proposal(uuid, text, text) from public, anon;
grant execute on function public.dashpie_list_project_proposals(integer) to authenticated;
grant execute on function public.dashpie_decide_project_proposal(uuid, text, text) to authenticated;

-- Extend the canonical sync RPC's OAuth capability guard to accept only a matching
-- task-write OR project-write ledger row. No generic OAuth mutation is permitted.
do $migration$
declare
 v_def text;
 v_old text := $old$
v_entity_type <> 'task'
           or v_operation not in ('create', 'update')
           or not exists (
             select 1
             from private.dashpie_mcp_task_writes write_row
             where write_row.user_id = v_user_id
               and write_row.oauth_client_id = (select auth.jwt() ->> 'client_id')
               and write_row.entity_id = v_entity_id
               and write_row.operation = case
                 when v_operation = 'create' then 'task.create'
                 else 'task.update'
               end
               and write_row.status = 'processing'
               and v_client_mutation_id = 'mcp-task-' || replace(write_row.id::text, '-', '')
               and write_row.payload_hash = encode(extensions.digest(convert_to(
                 case
                   when v_operation = 'create' then 'task.create::'
                   else 'task.update:' || v_entity_id || ':'
                 end || v_base_version::text || ':' || v_payload::text,
                 'UTF8'
               ), 'sha256'), 'hex')
           )
$old$;
 v_new text := $new$
v_entity_type not in ('task','project')
           or v_operation not in ('create', 'update')
           or not (
             (v_entity_type = 'task' and exists (
               select 1 from private.dashpie_mcp_task_writes write_row
               where write_row.user_id = v_user_id
                 and write_row.oauth_client_id = (select auth.jwt() ->> 'client_id')
                 and write_row.entity_id = v_entity_id
                 and write_row.operation = case when v_operation = 'create' then 'task.create' else 'task.update' end
                 and write_row.status = 'processing'
                 and v_client_mutation_id = 'mcp-task-' || replace(write_row.id::text, '-', '')
                 and write_row.payload_hash = encode(extensions.digest(convert_to(
                   case when v_operation = 'create' then 'task.create::' else 'task.update:' || v_entity_id || ':' end
                   || v_base_version::text || ':' || v_payload::text, 'UTF8'), 'sha256'), 'hex')
             ))
             or
             (v_entity_type = 'project' and exists (
               select 1 from private.dashpie_mcp_project_writes project_write
               where project_write.user_id = v_user_id
                 and project_write.oauth_client_id = (select auth.jwt() ->> 'client_id')
                 and project_write.entity_id = v_entity_id
                 and project_write.operation = case when v_operation = 'create' then 'project.create' else 'project.update' end
                 and project_write.status = 'processing'
                 and v_client_mutation_id = 'mcp-project-' || replace(project_write.id::text, '-', '')
                 and project_write.payload_hash = encode(extensions.digest(convert_to(
                   case when v_operation = 'create' then 'project.create::' else 'project.update:' || v_entity_id || ':' end
                   || v_base_version::text || ':' || v_payload::text, 'UTF8'), 'sha256'), 'hex')
             ))
           )
$new$;
begin
 -- pg_get_functiondef may normalize horizontal indentation across PostgreSQL
 -- versions. Collapse spaces/tabs only; preserve line breaks so SQL line comments
 -- cannot swallow the remainder of this security-definer function.
 -- PostgreSQL may indent function body lines differently between versions.
 -- Strip only indentation at line starts, then collapse horizontal whitespace.
 -- Newlines are deliberately preserved so line comments cannot swallow SQL.
 v_def := trim(regexp_replace(
   regexp_replace(pg_get_functiondef('private.dashpie_push_mutations(text,jsonb)'::regprocedure), chr(10) || '[[:blank:]]+', chr(10), 'g'),
   '[[:blank:]]+', ' ', 'g'
 ));
 v_old := trim(regexp_replace(
   regexp_replace(v_old, chr(10) || '[[:blank:]]+', chr(10), 'g'),
   '[[:blank:]]+', ' ', 'g'
 ));
 v_new := trim(regexp_replace(
   regexp_replace(v_new, chr(10) || '[[:blank:]]+', chr(10), 'g'),
   '[[:blank:]]+', ' ', 'g'
 ));
 if strpos(v_def,v_old)=0 then
  raise exception 'Dashpie MCP sync capability guard changed; refusing to extend project write access';
 end if;
 v_def := replace(v_def,v_old,v_new);
 execute v_def;
end; $migration$;
