-- Dashpie v0.3.0: direct, owner-scoped MCP task writes.
-- Ordinary task create/update operations may apply immediately after the owner
-- enables write access for a specific OAuth client in Dashpie.
-- Deletes and broad/destructive operations are intentionally not exposed here.

create table if not exists private.dashpie_mcp_task_writes (
  id uuid primary key default extensions.gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  oauth_client_id text not null check (length(btrim(oauth_client_id)) between 1 and 255),
  request_key text not null check (length(request_key) between 8 and 128),
  operation text not null check (operation in ('task.create', 'task.update')),
  entity_id text not null check (length(entity_id) between 1 and 128),
  payload_hash text not null check (payload_hash ~ '^[0-9a-f]{64}$'),
  status text not null default 'processing'
    check (status in ('processing', 'applied', 'conflict', 'failed')),
  result_json jsonb not null default '{}'::jsonb
    check (jsonb_typeof(result_json) = 'object'),
  created_at timestamptz not null default now(),
  completed_at timestamptz,
  unique (user_id, oauth_client_id, request_key)
);
create index if not exists dashpie_mcp_task_writes_owner_created_idx
  on private.dashpie_mcp_task_writes (user_id, created_at desc);

alter table private.dashpie_mcp_task_writes enable row level security;
alter table private.dashpie_mcp_task_writes force row level security;
revoke all on table private.dashpie_mcp_task_writes from public, anon, authenticated;

comment on table private.dashpie_mcp_task_writes is
  'Idempotency and outcome ledger for direct MCP task create/update calls. No client table access.';

-- Bind allowlist entries to the exact consent generation. Re-authorizing an
-- OAuth client after revocation must not silently restore its former MCP access.
alter table private.dashpie_oauth_readonly_clients
  add column if not exists consent_granted_at timestamptz;
alter table private.dashpie_oauth_write_clients
  add column if not exists consent_granted_at timestamptz;

-- Re-check the live OAuth consent on every request. Revoking an OAuth grant
-- therefore disables access immediately, even before an issued access token expires.
create or replace function private.is_dashpie_readonly_oauth_client()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select (select auth.uid()) is not null
    and coalesce((select auth.jwt() ->> 'client_id'), '') ~*
      '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
    and exists (
      select 1
      from private.dashpie_owner_config owner_config
      join private.dashpie_oauth_readonly_clients approved_client
        on approved_client.client_id = (select auth.jwt() ->> 'client_id')
       and approved_client.enabled
      join auth.oauth_consents consent
        on consent.client_id = ((select auth.jwt() ->> 'client_id')::uuid)
       and consent.user_id = (select auth.uid())
       and consent.revoked_at is null
       and approved_client.consent_granted_at = consent.granted_at
      where owner_config.singleton = true
        and owner_config.owner_user_id = (select auth.uid())
    );
$$;
revoke all on function private.is_dashpie_readonly_oauth_client() from public, anon;
grant execute on function private.is_dashpie_readonly_oauth_client() to authenticated;

create or replace function private.is_dashpie_write_oauth_client()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select (select auth.uid()) is not null
    and coalesce((select auth.jwt() ->> 'client_id'), '') ~*
      '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
    and exists (
      select 1
      from private.dashpie_owner_config owner_config
      join private.dashpie_oauth_write_clients approved_client
        on approved_client.client_id = (select auth.jwt() ->> 'client_id')
       and approved_client.enabled
      join auth.oauth_consents consent
        on consent.client_id = ((select auth.jwt() ->> 'client_id')::uuid)
       and consent.user_id = (select auth.uid())
       and consent.revoked_at is null
       and approved_client.consent_granted_at = consent.granted_at
      where owner_config.singleton = true
        and owner_config.owner_user_id = (select auth.uid())
    );
$$;
revoke all on function private.is_dashpie_write_oauth_client() from public, anon;
grant execute on function private.is_dashpie_write_oauth_client() to authenticated;

-- Reuse the canonical offline sync RPC, but permit only the one task mutation
-- whose immutable idempotency-ledger row was created by dashpie_mcp_write_task.
-- A caller cannot forge this capability: API roles cannot read or insert into
-- the private ledger, and both the generated mutation id and payload hash must match.
do $migration$
declare
  v_definition text;
  v_owner_guard text := 'if v_user_id is null or not private.is_dashpie_owner() then';
  v_owner_guard_replacement text := 'if v_user_id is null or not (private.is_dashpie_owner() or private.is_dashpie_write_oauth_client()) then';
  v_mutation_guard text := 'or (v_operation = ''create'' and v_base_version <> 0) then';
  v_mutation_guard_replacement text := $patch$
or (v_operation = 'create' and v_base_version <> 0)
       or (
         (select auth.jwt() ->> 'client_id') is not null
         and (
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
         )
       ) then
$patch$;
begin
  v_definition := pg_get_functiondef('private.dashpie_push_mutations(text,jsonb)'::regprocedure);

  if strpos(v_definition, v_owner_guard) = 0
     or strpos(v_definition, v_mutation_guard) = 0 then
    raise exception 'Dashpie sync RPC definition changed; refusing to patch MCP task-write boundary';
  end if;

  v_definition := replace(v_definition, v_owner_guard, v_owner_guard_replacement);
  v_definition := replace(v_definition, v_mutation_guard, v_mutation_guard_replacement);
  execute v_definition;
end;
$migration$;

-- Proposal fallback tools also require an OAuth write client, not the direct
-- owner-session predicate which deliberately rejects OAuth client tokens.
do $migration$
declare
  v_definition text;
  v_owner_guard text := 'if v_user_id is null or not private.is_dashpie_owner() then';
  v_owner_guard_replacement text := 'if v_user_id is null or not private.is_dashpie_write_oauth_client() then';
begin
  v_definition := pg_get_functiondef(
    'private.dashpie_create_task_proposal(text,text,integer,jsonb,text)'::regprocedure
  );
  if strpos(v_definition, v_owner_guard) = 0 then
    raise exception 'Dashpie task proposal RPC definition changed; refusing to patch OAuth owner boundary';
  end if;
  v_definition := replace(v_definition, v_owner_guard, v_owner_guard_replacement);
  execute v_definition;
end;
$migration$;

-- The owner manages per-client permissions from Dashpie's Authorized Applications
-- screen. Enable turns on both existing read tools and direct task write tools.
create or replace function private.dashpie_set_mcp_client_access(
  p_client_id text,
  p_enabled boolean
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_client_uuid uuid;
  v_consent_granted_at timestamptz;
begin
  if v_user_id is null
     or not private.is_dashpie_owner()
     or nullif((select auth.jwt() ->> 'client_id'), '') is not null then
    raise exception using errcode = '42501', message = 'Direct Dashpie owner session required';
  end if;

  if p_client_id is null or p_client_id !~*
    '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
     or p_enabled is null then
    raise exception using errcode = '22023', message = 'Invalid OAuth client access setting';
  end if;
  v_client_uuid := p_client_id::uuid;

  if p_enabled then
    select consent.granted_at into v_consent_granted_at
    from auth.oauth_consents consent
    join auth.oauth_clients client on client.id = consent.client_id
    where consent.user_id = v_user_id
      and consent.client_id = v_client_uuid
      and consent.revoked_at is null
      and client.deleted_at is null;

    if not found then
      raise exception using errcode = '42501', message = 'An active OAuth consent is required before enabling MCP access';
    end if;
  end if;

  insert into private.dashpie_oauth_readonly_clients (client_id, enabled, consent_granted_at)
  values (p_client_id, p_enabled, case when p_enabled then v_consent_granted_at else null end)
  on conflict (client_id) do update
    set enabled = excluded.enabled, consent_granted_at = excluded.consent_granted_at;

  insert into private.dashpie_oauth_write_clients (client_id, enabled, consent_granted_at)
  values (p_client_id, p_enabled, case when p_enabled then v_consent_granted_at else null end)
  on conflict (client_id) do update
    set enabled = excluded.enabled, consent_granted_at = excluded.consent_granted_at;

  insert into public.audit_events (
    user_id, actor, action, entity_type, entity_id, metadata_json
  ) values (
    v_user_id,
    'owner',
    case when p_enabled then 'mcp.client.access_enabled' else 'mcp.client.access_disabled' end,
    'oauth_client',
    p_client_id,
    jsonb_build_object('read_enabled', p_enabled, 'task_write_enabled', p_enabled)
  );

  return jsonb_build_object(
    'client_id', p_client_id,
    'read_enabled', p_enabled,
    'task_write_enabled', p_enabled
  );
end;
$$;
revoke all on function private.dashpie_set_mcp_client_access(text, boolean) from public, anon;
grant execute on function private.dashpie_set_mcp_client_access(text, boolean) to authenticated;

create or replace function public.dashpie_set_mcp_client_access(
  p_client_id text,
  p_enabled boolean
)
returns jsonb
language sql
security invoker
set search_path = ''
as $$
  select private.dashpie_set_mcp_client_access(p_client_id, p_enabled);
$$;
revoke all on function public.dashpie_set_mcp_client_access(text, boolean) from public, anon;
grant execute on function public.dashpie_set_mcp_client_access(text, boolean) to authenticated;

create or replace function private.dashpie_list_mcp_client_access()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
begin
  if v_user_id is null
     or not private.is_dashpie_owner()
     or nullif((select auth.jwt() ->> 'client_id'), '') is not null then
    raise exception using errcode = '42501', message = 'Direct Dashpie owner session required';
  end if;

  return (
    select coalesce(jsonb_agg(jsonb_build_object(
      'client_id', consent.client_id::text,
      'name', coalesce(client.client_name, 'OAuth application'),
      'scopes', consent.scopes,
      'granted_at', consent.granted_at,
      'read_enabled', coalesce(read_client.enabled and read_client.consent_granted_at = consent.granted_at, false),
      'write_enabled', coalesce(write_client.enabled and write_client.consent_granted_at = consent.granted_at, false)
    ) order by consent.granted_at desc), '[]'::jsonb)
    from auth.oauth_consents consent
    join auth.oauth_clients client on client.id = consent.client_id
    left join private.dashpie_oauth_readonly_clients read_client
      on read_client.client_id = consent.client_id::text
    left join private.dashpie_oauth_write_clients write_client
      on write_client.client_id = consent.client_id::text
    where consent.user_id = v_user_id
      and consent.revoked_at is null
      and client.deleted_at is null
  );
end;
$$;
revoke all on function private.dashpie_list_mcp_client_access() from public, anon;
grant execute on function private.dashpie_list_mcp_client_access() to authenticated;

create or replace function public.dashpie_list_mcp_client_access()
returns jsonb
language sql
security invoker
set search_path = ''
as $$
  select private.dashpie_list_mcp_client_access();
$$;
revoke all on function public.dashpie_list_mcp_client_access() from public, anon;
grant execute on function public.dashpie_list_mcp_client_access() to authenticated;

-- Direct task writes still use Dashpie's canonical offline-sync mutation RPC,
-- so versions, conflict detection, revisions, and cross-device sync stay unified.
create or replace function private.dashpie_mcp_write_task(
  p_operation text,
  p_entity_id text,
  p_base_version integer,
  p_payload jsonb,
  p_request_key text,
  p_device_id text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_client_id text := auth.jwt() ->> 'client_id';
  v_existing private.dashpie_mcp_task_writes%rowtype;
  v_write_id uuid;
  v_entity_id text;
  v_project_id text;
  v_hash text;
  v_sync_result jsonb;
  v_mutation_result jsonb;
  v_mutation_status text;
  v_error_code text;
  v_result jsonb;
begin
  if v_user_id is null or not private.is_dashpie_write_oauth_client() then
    raise exception using errcode = '42501', message = 'Dashpie MCP task-write access is not enabled for this OAuth client';
  end if;

  if v_client_id is null or length(v_client_id) > 255
     or p_request_key is null or length(p_request_key) < 8 or length(p_request_key) > 128
     or p_device_id is null or length(btrim(p_device_id)) < 8 or length(btrim(p_device_id)) > 128 then
    raise exception using errcode = '22023', message = 'Invalid MCP task-write identity';
  end if;

  if p_operation is null or p_operation not in ('task.create', 'task.update')
     or jsonb_typeof(p_payload) is distinct from 'object'
     or octet_length(p_payload::text) > 8192 then
    raise exception using errcode = '22023', message = 'Invalid MCP task-write payload';
  end if;
  if exists (
    select 1 from jsonb_object_keys(p_payload) as keys(key)
    where key <> all (array['title','description','status','priority','projectId','dueDate'])
  ) then
    raise exception using errcode = '22023', message = 'Unsupported task field';
  end if;

  if p_operation = 'task.create' then
    if p_entity_id is not null or coalesce(p_base_version, -1) <> 0
       or nullif(btrim(p_payload ->> 'title'), '') is null
       or length(p_payload ->> 'title') > 200 then
      raise exception using errcode = '22023', message = 'Invalid task create request';
    end if;
    v_entity_id := extensions.gen_random_uuid()::text;
  else
    if p_entity_id is null or length(p_entity_id) < 1 or length(p_entity_id) > 128
       or p_base_version is null or p_base_version < 1 or p_payload = '{}'::jsonb then
      raise exception using errcode = '22023', message = 'Invalid task update request';
    end if;
    v_entity_id := p_entity_id;
    select project_id into v_project_id
    from public.tasks
    where user_id = v_user_id and id = v_entity_id and deleted_at is null;
    if not found then
      raise exception using errcode = 'P0002', message = 'Task not found';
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
  end if;

  if v_project_id is not null and not exists (
    select 1 from public.projects
    where user_id = v_user_id and id = v_project_id
      and deleted_at is null and archived = false
  ) then
    raise exception using errcode = '22023', message = 'Project is unavailable';
  end if;

  v_hash := encode(extensions.digest(convert_to(
    p_operation || ':' || coalesce(p_entity_id, '') || ':' ||
    coalesce(p_base_version, 0)::text || ':' || p_payload::text, 'UTF8'
  ), 'sha256'), 'hex');

  insert into private.dashpie_mcp_task_writes (
    user_id, oauth_client_id, request_key, operation, entity_id, payload_hash
  ) values (
    v_user_id, v_client_id, p_request_key, p_operation, v_entity_id, v_hash
  )
  on conflict (user_id, oauth_client_id, request_key) do nothing
  returning id into v_write_id;

  if v_write_id is null then
    select * into v_existing
    from private.dashpie_mcp_task_writes
    where user_id = v_user_id and oauth_client_id = v_client_id
      and request_key = p_request_key
    for update;
    if v_existing.payload_hash <> v_hash then
      raise exception using errcode = '22023', message = 'Request key was already used for a different task mutation';
    end if;
    return v_existing.result_json || jsonb_build_object('duplicate', true);
  end if;

  begin
    v_sync_result := private.dashpie_push_mutations(
      p_device_id,
      jsonb_build_array(jsonb_build_object(
        'clientMutationId', 'mcp-task-' || replace(v_write_id::text, '-', ''),
        'entityType', 'task',
        'entityId', v_entity_id,
        'operation', case when p_operation = 'task.create' then 'create' else 'update' end,
        'baseVersion', p_base_version,
        'payload', p_payload
      ))
    );
    v_mutation_result := v_sync_result -> 'results' -> 0;
    v_mutation_status := v_mutation_result ->> 'status';
    v_error_code := v_mutation_result ->> 'errorCode';
  exception
    when others then
      v_mutation_status := 'failed';
      v_error_code := sqlstate;
  end;

  v_result := jsonb_build_object(
    'operation', p_operation,
    'status', case when v_mutation_status = 'applied' then 'applied'
                   when v_mutation_status = 'conflict' then 'conflict' else 'failed' end,
    'task_id', case when v_mutation_status = 'applied' then v_entity_id else null end,
    'entity_version', v_mutation_result -> 'entityVersion',
    'server_revision', v_mutation_result -> 'serverRevision',
    'error_code', case when v_mutation_status = 'applied' then null else v_error_code end,
    'duplicate', false
  );

  update private.dashpie_mcp_task_writes
  set status = v_result ->> 'status',
      result_json = v_result,
      completed_at = now()
  where id = v_write_id;

  insert into public.audit_events (
    user_id, actor, action, entity_type, entity_id, metadata_json
  ) values (
    v_user_id,
    'mcp',
    case when p_operation = 'task.create' then 'mcp.task.created' else 'mcp.task.updated' end,
    'task',
    v_entity_id,
    jsonb_build_object(
      'oauth_client_id', v_client_id,
      'request_key', p_request_key,
      'outcome', v_result ->> 'status',
      'error_code', v_error_code
    )
  );

  return v_result;
end;
$$;
revoke all on function private.dashpie_mcp_write_task(text, text, integer, jsonb, text, text) from public, anon;
grant execute on function private.dashpie_mcp_write_task(text, text, integer, jsonb, text, text) to authenticated;

create or replace function public.dashpie_mcp_write_task(
  p_operation text,
  p_entity_id text,
  p_base_version integer,
  p_payload jsonb,
  p_request_key text,
  p_device_id text
)
returns jsonb
language sql
security invoker
set search_path = ''
as $$
  select private.dashpie_mcp_write_task(
    p_operation, p_entity_id, p_base_version, p_payload, p_request_key, p_device_id
  );
$$;
revoke all on function public.dashpie_mcp_write_task(text, text, integer, jsonb, text, text) from public, anon;
grant execute on function public.dashpie_mcp_write_task(text, text, integer, jsonb, text, text) to authenticated;
