-- Phase 5.9B: isolated, disabled-by-default MCP task proposal backend.
-- Proposal creation never mutates public.tasks. Owner approval is implemented separately.
create table private.dashpie_oauth_write_clients (
  client_id text primary key check (length(btrim(client_id)) between 1 and 255),
  enabled boolean not null default false,
  created_at timestamptz not null default now()
);
alter table private.dashpie_oauth_write_clients enable row level security;
alter table private.dashpie_oauth_write_clients force row level security;
revoke all on table private.dashpie_oauth_write_clients from public, anon, authenticated;
comment on table private.dashpie_oauth_write_clients is
  'Separate server-managed MCP proposal grant. Empty and disabled by default; never grants workspace writes.';

create table private.dashpie_task_proposals (
  id uuid primary key default extensions.gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  oauth_client_id text not null check (length(btrim(oauth_client_id)) between 1 and 255),
  request_key text not null check (length(request_key) between 8 and 128),
  operation text not null check (operation in ('task.create', 'task.update')),
  entity_id text,
  base_version integer not null default 0 check (base_version >= 0),
  payload_json jsonb not null check (jsonb_typeof(payload_json) = 'object'),
  payload_hash text not null check (payload_hash ~ '^[0-9a-f]{64}$'),
  status text not null default 'pending'
    check (status in ('pending', 'applied', 'rejected', 'expired', 'conflict', 'failed')),
  expires_at timestamptz not null default (now() + interval '10 minutes'),
  created_at timestamptz not null default now(),
  decided_at timestamptz,
  applied_at timestamptz,
  unique (user_id, oauth_client_id, request_key),
  check (
    (operation = 'task.create' and entity_id is null and base_version = 0)
    or (operation = 'task.update' and entity_id is not null and base_version > 0)
  )
);
create index dashpie_task_proposals_owner_created_idx
  on private.dashpie_task_proposals (user_id, created_at desc);
create index dashpie_task_proposals_expiry_idx
  on private.dashpie_task_proposals (expires_at) where status = 'pending';
alter table private.dashpie_task_proposals enable row level security;
alter table private.dashpie_task_proposals force row level security;
revoke all on table private.dashpie_task_proposals from public, anon, authenticated;
comment on table private.dashpie_task_proposals is
  'Immutable owner-bound MCP task proposals awaiting in-app owner review. No direct API access.';

create or replace function private.is_dashpie_write_oauth_client()
returns boolean language sql stable security definer set search_path = ''
as $$
  select (select auth.uid()) is not null
    and nullif((select auth.jwt() ->> 'client_id'), '') is not null
    and exists (
      select 1 from private.dashpie_owner_config owner_config
      join private.dashpie_oauth_write_clients approved_client
        on approved_client.client_id = (select auth.jwt() ->> 'client_id')
       and approved_client.enabled
      where owner_config.singleton = true
        and owner_config.owner_user_id = (select auth.uid())
    );
$$;
revoke all on function private.is_dashpie_write_oauth_client() from public, anon;
grant usage on schema private to authenticated;
grant execute on function private.is_dashpie_write_oauth_client() to authenticated;
comment on function private.is_dashpie_write_oauth_client() is
  'True only for the bound owner using a separately enabled MCP write client_id. Proposal creation only.';

create or replace function private.dashpie_create_task_proposal(
  p_operation text, p_entity_id text, p_base_version integer, p_payload jsonb, p_request_key text
)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_client_id text := auth.jwt() ->> 'client_id';
  v_request_key text := coalesce(nullif(p_request_key, ''), extensions.gen_random_uuid()::text);
  v_existing private.dashpie_task_proposals%rowtype;
  v_proposal_id uuid;
  v_hash text;
  v_project_id text;
  v_task_version integer;
  v_expires_at timestamptz;
begin
  if v_user_id is null or not private.is_dashpie_owner() then
    raise exception using errcode = '42501', message = 'Dashpie owner authentication required';
  end if;
  if not private.is_dashpie_write_oauth_client() then
    raise exception using errcode = '42501', message = 'MCP write proposal access is not enabled for this client';
  end if;
  if v_client_id is null or length(v_client_id) > 255
     or length(v_request_key) < 8 or length(v_request_key) > 128 then
    raise exception using errcode = '22023', message = 'Invalid proposal identity';
  end if;
  if p_operation is null or p_operation not in ('task.create', 'task.update')
     or jsonb_typeof(p_payload) is distinct from 'object'
     or octet_length(p_payload::text) > 8192 then
    raise exception using errcode = '22023', message = 'Invalid task proposal';
  end if;
  if exists (
    select 1 from jsonb_object_keys(p_payload) as keys(key)
    where key <> all (array['title','description','status','priority','projectId','dueDate'])
  ) then
    raise exception using errcode = '22023', message = 'Unsupported task proposal field';
  end if;
  if p_operation = 'task.create' then
    if p_entity_id is not null or coalesce(p_base_version, -1) <> 0
       or nullif(btrim(p_payload ->> 'title'), '') is null
       or length(p_payload ->> 'title') > 200 then
      raise exception using errcode = '22023', message = 'Invalid task create proposal';
    end if;
  else
    if p_entity_id is null or length(p_entity_id) < 1 or length(p_entity_id) > 128
       or p_base_version is null or p_base_version < 1 or p_payload = '{}'::jsonb then
      raise exception using errcode = '22023', message = 'Invalid task update proposal';
    end if;
    select version into v_task_version from public.tasks
      where user_id = v_user_id and id = p_entity_id and deleted_at is null;
    if v_task_version is null then
      raise exception using errcode = 'P0002', message = 'Task not found';
    end if;
    if v_task_version <> p_base_version then
      raise exception using errcode = '40001', message = 'Task version changed; refresh and create a new proposal';
    end if;
  end if;
  if p_payload ? 'title' and (
    jsonb_typeof(p_payload -> 'title') is distinct from 'string'
    or length(btrim(p_payload ->> 'title')) < 1
    or length(p_payload ->> 'title') > 200
  ) then raise exception using errcode = '22023', message = 'Invalid task title'; end if;
  if p_payload ? 'description' and (
    jsonb_typeof(p_payload -> 'description') is distinct from 'string'
    or length(p_payload ->> 'description') > 4000
  ) then raise exception using errcode = '22023', message = 'Invalid task description'; end if;
  if p_payload ? 'status' and (
    jsonb_typeof(p_payload -> 'status') is distinct from 'string'
    or p_payload ->> 'status' not in ('Todo', 'Doing', 'Done')
  ) then raise exception using errcode = '22023', message = 'Invalid task status'; end if;
  if p_payload ? 'priority' and (
    jsonb_typeof(p_payload -> 'priority') is distinct from 'string'
    or p_payload ->> 'priority' not in ('Low', 'Medium', 'High')
  ) then raise exception using errcode = '22023', message = 'Invalid task priority'; end if;
  if p_payload ? 'dueDate' then
    if jsonb_typeof(p_payload -> 'dueDate') is distinct from 'string' then
      raise exception using errcode = '22023', message = 'Invalid task due date';
    end if;

    if (p_payload ->> 'dueDate') <> '' then
      if (p_payload ->> 'dueDate') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then
        raise exception using errcode = '22023', message = 'Invalid task due date';
      end if;

      begin
        perform (p_payload ->> 'dueDate')::date;
      exception
        when invalid_datetime_format or datetime_field_overflow then
          raise exception using errcode = '22023', message = 'Invalid task due date';
      end;
    end if;
  end if;
  if p_payload ? 'projectId' then
    if jsonb_typeof(p_payload -> 'projectId') not in ('string', 'null') then
      raise exception using errcode = '22023', message = 'Invalid project association';
    end if;
    v_project_id := nullif(p_payload ->> 'projectId', '');
    if v_project_id is not null and not exists (
      select 1 from public.projects where user_id = v_user_id and id = v_project_id
        and deleted_at is null and archived = false
    ) then raise exception using errcode = '22023', message = 'Project is unavailable'; end if;
  end if;
  v_hash := encode(extensions.digest(convert_to(
    p_operation || ':' || coalesce(p_entity_id, '') || ':' ||
    coalesce(p_base_version, 0)::text || ':' || p_payload::text, 'UTF8'
  ), 'sha256'), 'hex');
  insert into private.dashpie_task_proposals (
    user_id, oauth_client_id, request_key, operation, entity_id, base_version, payload_json, payload_hash
  ) values (
    v_user_id, v_client_id, v_request_key, p_operation, p_entity_id, p_base_version, p_payload, v_hash
  ) on conflict (user_id, oauth_client_id, request_key) do nothing
  returning id, expires_at into v_proposal_id, v_expires_at;
  if v_proposal_id is null then
    select * into v_existing from private.dashpie_task_proposals
    where user_id = v_user_id and oauth_client_id = v_client_id and request_key = v_request_key;
    if v_existing.payload_hash <> v_hash then
      raise exception using errcode = '22023', message = 'Request key was already used for a different proposal';
    end if;
    return jsonb_build_object('proposal_id', v_existing.id, 'operation', v_existing.operation,
      'status', v_existing.status, 'expires_at', v_existing.expires_at, 'duplicate', true);
  end if;
  return jsonb_build_object('proposal_id', v_proposal_id, 'operation', p_operation,
    'status', 'pending', 'expires_at', v_expires_at, 'duplicate', false);
end;
$$;
revoke all on function private.dashpie_create_task_proposal(text, text, integer, jsonb, text) from public, anon;
grant execute on function private.dashpie_create_task_proposal(text, text, integer, jsonb, text) to authenticated;

create or replace function public.dashpie_create_task_proposal(
  p_operation text, p_entity_id text, p_base_version integer, p_payload jsonb, p_request_key text
)
returns jsonb language sql security invoker set search_path = ''
as $$ select private.dashpie_create_task_proposal(p_operation, p_entity_id, p_base_version, p_payload, p_request_key); $$;
revoke all on function public.dashpie_create_task_proposal(text, text, integer, jsonb, text) from public, anon;
grant execute on function public.dashpie_create_task_proposal(text, text, integer, jsonb, text) to authenticated;
 then
        raise exception using errcode = '22023', message = 'Invalid task due date';
      end if;

      begin
        perform (p_payload ->> 'dueDate')::date;
      exception
        when invalid_datetime_format or datetime_field_overflow then
          raise exception using errcode = '22023', message = 'Invalid task due date';
      end;
    end if;
  end if;
  if p_payload ? 'projectId' then
    if jsonb_typeof(p_payload -> 'projectId') not in ('string', 'null') then
      raise exception using errcode = '22023', message = 'Invalid project association';
    end if;
    v_project_id := nullif(p_payload ->> 'projectId', '');
    if v_project_id is not null and not exists (
      select 1 from public.projects where user_id = v_user_id and id = v_project_id
        and deleted_at is null and archived = false
    ) then raise exception using errcode = '22023', message = 'Project is unavailable'; end if;
  end if;
  v_hash := encode(extensions.digest(convert_to(
    p_operation || ':' || coalesce(p_entity_id, '') || ':' ||
    coalesce(p_base_version, 0)::text || ':' || p_payload::text, 'UTF8'
  ), 'sha256'), 'hex');
  insert into private.dashpie_task_proposals (
    user_id, oauth_client_id, request_key, operation, entity_id, base_version, payload_json, payload_hash
  ) values (
    v_user_id, v_client_id, v_request_key, p_operation, p_entity_id, p_base_version, p_payload, v_hash
  ) on conflict (user_id, oauth_client_id, request_key) do nothing
  returning id, expires_at into v_proposal_id, v_expires_at;
  if v_proposal_id is null then
    select * into v_existing from private.dashpie_task_proposals
    where user_id = v_user_id and oauth_client_id = v_client_id and request_key = v_request_key;
    if v_existing.payload_hash <> v_hash then
      raise exception using errcode = '22023', message = 'Request key was already used for a different proposal';
    end if;
    return jsonb_build_object('proposal_id', v_existing.id, 'operation', v_existing.operation,
      'status', v_existing.status, 'expires_at', v_existing.expires_at, 'duplicate', true);
  end if;
  return jsonb_build_object('proposal_id', v_proposal_id, 'operation', p_operation,
    'status', 'pending', 'expires_at', v_expires_at, 'duplicate', false);
end;
$$;
revoke all on function private.dashpie_create_task_proposal(text, text, integer, jsonb, text) from public, anon;
grant execute on function private.dashpie_create_task_proposal(text, text, integer, jsonb, text) to authenticated;

create or replace function public.dashpie_create_task_proposal(
  p_operation text, p_entity_id text, p_base_version integer, p_payload jsonb, p_request_key text
)
returns jsonb language sql security invoker set search_path = ''
as $$ select private.dashpie_create_task_proposal(p_operation, p_entity_id, p_base_version, p_payload, p_request_key); $$;
revoke all on function public.dashpie_create_task_proposal(text, text, integer, jsonb, text) from public, anon;
grant execute on function public.dashpie_create_task_proposal(text, text, integer, jsonb, text) to authenticated;
