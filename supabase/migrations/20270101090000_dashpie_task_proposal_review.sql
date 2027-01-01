-- Phase 5.9C: owner-session proposal review and atomic task application.
-- All approval decisions are made by the signed-in Dashpie owner, never by MCP.
-- The approved task mutation is routed through the canonical sync mutation RPC.

alter table private.dashpie_task_proposals
  add column if not exists result_entity_id text;

comment on column private.dashpie_task_proposals.result_entity_id is
  'Task ID produced/confirmed by an applied proposal; entity_id remains the original update target or null for create proposals.';

create or replace function private.dashpie_list_task_proposals(p_limit integer default 50)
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

  -- Expire stale pending proposals once and record a metadata-only audit event.
  with expired as (
    update private.dashpie_task_proposals
    set status = 'expired', decided_at = now()
    where user_id = v_user_id
      and status = 'pending'
      and expires_at <= now()
    returning id, operation, oauth_client_id
  )
  insert into public.audit_events (
    user_id, actor, action, entity_type, entity_id, metadata_json
  )
  select v_user_id, 'owner', 'mcp.task_proposal.expired', 'task_proposal', id::text,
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
      from private.dashpie_task_proposals
      where user_id = v_user_id
      order by created_at desc
      limit v_limit
    ) proposal
  );
end;
$$;

revoke all on function private.dashpie_list_task_proposals(integer) from public, anon;
grant execute on function private.dashpie_list_task_proposals(integer) to authenticated;

create or replace function private.dashpie_decide_task_proposal(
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
  v_proposal private.dashpie_task_proposals%rowtype;
  v_entity_id text;
  v_project_id text;
  v_task_project_id text;
  v_task_version integer;
  v_task_deleted_at timestamptz;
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
    raise exception using errcode = '22023', message = 'Invalid proposal decision';
  end if;

  if p_device_id is null or length(btrim(p_device_id)) < 8 or length(btrim(p_device_id)) > 128 then
    raise exception using errcode = '22023', message = 'Valid active Dashpie device id required';
  end if;

  select *
  into v_proposal
  from private.dashpie_task_proposals
  where id = p_proposal_id
    and user_id = v_user_id
  for update;

  if not found then
    raise exception using errcode = 'P0002', message = 'Task proposal not found';
  end if;

  -- The row lock makes approval/rejection one-time under concurrent requests.
  if v_proposal.status <> 'pending' then
    return jsonb_build_object(
      'proposal_id', v_proposal.id,
      'status', v_proposal.status,
      'duplicate', true,
      'operation', v_proposal.operation
    );
  end if;

  if v_proposal.expires_at <= now() then
    update private.dashpie_task_proposals
    set status = 'expired', decided_at = now()
    where id = v_proposal.id and user_id = v_user_id;

    insert into public.audit_events (
      user_id, actor, action, entity_type, entity_id, metadata_json
    ) values (
      v_user_id, 'owner', 'mcp.task_proposal.expired', 'task_proposal', v_proposal.id::text,
      jsonb_build_object(
        'operation', v_proposal.operation,
        'oauth_client_id', v_proposal.oauth_client_id,
        'outcome', 'expired'
      )
    );

    return jsonb_build_object('proposal_id', v_proposal.id, 'status', 'expired', 'duplicate', false);
  end if;

  if p_decision = 'reject' then
    update private.dashpie_task_proposals
    set status = 'rejected', decided_at = now()
    where id = v_proposal.id and user_id = v_user_id;

    insert into public.audit_events (
      user_id, actor, action, entity_type, entity_id, metadata_json
    ) values (
      v_user_id, 'owner', 'mcp.task_proposal.rejected', 'task_proposal', v_proposal.id::text,
      jsonb_build_object(
        'operation', v_proposal.operation,
        'oauth_client_id', v_proposal.oauth_client_id,
        'outcome', 'rejected'
      )
    );

    return jsonb_build_object('proposal_id', v_proposal.id, 'status', 'rejected', 'duplicate', false);
  end if;

  -- Detect any privileged/out-of-band modification of the immutable proposal snapshot.
  v_hash := encode(extensions.digest(convert_to(
    v_proposal.operation || ':' || coalesce(v_proposal.entity_id, '') || ':' ||
    v_proposal.base_version::text || ':' || v_proposal.payload_json::text,
    'UTF8'
  ), 'sha256'), 'hex');

  if v_hash <> v_proposal.payload_hash then
    update private.dashpie_task_proposals
    set status = 'failed', decided_at = now()
    where id = v_proposal.id and user_id = v_user_id;

    insert into public.audit_events (
      user_id, actor, action, entity_type, entity_id, metadata_json
    ) values (
      v_user_id, 'owner', 'mcp.task_proposal.integrity_failed', 'task_proposal', v_proposal.id::text,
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

  -- Lock the update target first and inspect its current project when the proposal
  -- does not explicitly change projectId. This catches archived/deleted associations.
  if v_proposal.operation = 'task.update' then
    select version, deleted_at, project_id
    into v_task_version, v_task_deleted_at, v_task_project_id
    from public.tasks
    where user_id = v_user_id
      and id = v_proposal.entity_id
    for update;

    if v_proposal.payload_json ? 'projectId' then
      v_project_id := nullif(v_proposal.payload_json ->> 'projectId', '');
    else
      v_project_id := v_task_project_id;
    end if;
  else
    v_project_id := nullif(v_proposal.payload_json ->> 'projectId', '');
  end if;

  -- FOR SHARE prevents a concurrent archive/delete from racing the task write.
  if v_project_id is not null then
    perform 1
    from public.projects
    where user_id = v_user_id
      and id = v_project_id
      and deleted_at is null
      and archived = false
    for share;

    if not found then
      update private.dashpie_task_proposals
      set status = 'conflict', decided_at = now()
      where id = v_proposal.id and user_id = v_user_id;

      insert into public.audit_events (
        user_id, actor, action, entity_type, entity_id, metadata_json
      ) values (
        v_user_id, 'owner', 'mcp.task_proposal.conflict', 'task_proposal', v_proposal.id::text,
        jsonb_build_object(
          'operation', v_proposal.operation,
          'oauth_client_id', v_proposal.oauth_client_id,
          'outcome', 'conflict',
          'reason', 'project_unavailable'
        )
      );

      return jsonb_build_object(
        'proposal_id', v_proposal.id,
        'status', 'conflict',
        'error_code', 'project_unavailable',
        'duplicate', false
      );
    end if;
  end if;

  if v_proposal.operation = 'task.update' then
    select version, deleted_at
    into v_task_version, v_task_deleted_at
    from public.tasks
    where user_id = v_user_id
      and id = v_proposal.entity_id
    for update;

    if not found or v_task_deleted_at is not null
       or v_task_version is distinct from v_proposal.base_version then
      update private.dashpie_task_proposals
      set status = 'conflict', decided_at = now()
      where id = v_proposal.id and user_id = v_user_id;

      insert into public.audit_events (
        user_id, actor, action, entity_type, entity_id, metadata_json
      ) values (
        v_user_id, 'owner', 'mcp.task_proposal.conflict', 'task_proposal', v_proposal.id::text,
        jsonb_build_object(
          'operation', v_proposal.operation,
          'oauth_client_id', v_proposal.oauth_client_id,
          'outcome', 'conflict',
          'reason', case
            when v_task_version is null then 'task_unavailable'
            when v_task_deleted_at is not null then 'task_deleted'
            else 'task_version_changed'
          end
        )
      );

      return jsonb_build_object(
        'proposal_id', v_proposal.id,
        'status', 'conflict',
        'error_code', 'task_version_changed',
        'duplicate', false
      );
    end if;

    v_entity_id := v_proposal.entity_id;
  else
    v_entity_id := extensions.gen_random_uuid()::text;
  end if;

  -- Run the same canonical owner sync mutation path used by PWA/Windows/Android.
  -- A stable mutation id makes a replay idempotent; the proposal row lock prevents
  -- another decision from consuming the same proposal concurrently.
  v_mutation_id := 'mcp-proposal-' || replace(v_proposal.id::text, '-', '');

  begin
    v_sync_result := private.dashpie_push_mutations(
      btrim(p_device_id),
      jsonb_build_array(jsonb_build_object(
        'clientMutationId', v_mutation_id,
        'entityType', 'task',
        'entityId', v_entity_id,
        'operation', case when v_proposal.operation = 'task.create' then 'create' else 'update' end,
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
    update private.dashpie_task_proposals
    set status = 'applied',
        result_entity_id = v_entity_id,
        decided_at = now(),
        applied_at = now()
    where id = v_proposal.id and user_id = v_user_id;


    v_outcome := 'applied';
  elsif v_mutation_status = 'conflict' then
    update private.dashpie_task_proposals
    set status = 'conflict', decided_at = now()
    where id = v_proposal.id and user_id = v_user_id;
    v_outcome := 'conflict';
  else
    update private.dashpie_task_proposals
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
      then 'mcp.task_proposal.approved'
      else 'mcp.task_proposal.approval_failed'
    end,
    'task_proposal',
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

revoke all on function private.dashpie_decide_task_proposal(uuid, text, text) from public, anon;
grant execute on function private.dashpie_decide_task_proposal(uuid, text, text) to authenticated;

create or replace function public.dashpie_list_task_proposals(p_limit integer default 50)
returns jsonb
language sql
security invoker
set search_path = ''
as $$
  select private.dashpie_list_task_proposals(p_limit);
$$;

create or replace function public.dashpie_decide_task_proposal(
  p_proposal_id uuid,
  p_decision text,
  p_device_id text
)
returns jsonb
language sql
security invoker
set search_path = ''
as $$
  select private.dashpie_decide_task_proposal(p_proposal_id, p_decision, p_device_id);
$$;

revoke all on function public.dashpie_list_task_proposals(integer) from public, anon;
revoke all on function public.dashpie_decide_task_proposal(uuid, text, text) from public, anon;
grant execute on function public.dashpie_list_task_proposals(integer) to authenticated;
grant execute on function public.dashpie_decide_task_proposal(uuid, text, text) to authenticated;
