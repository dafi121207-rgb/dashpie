-- Dashpie Phase 2.1: authenticated server-side sync RPCs.
-- Writes to the mutation ledger and revision feed are intentionally RPC-only.
-- All RPCs are owner-scoped, use a fixed search_path, and run as the migration owner.

alter table public.sync_mutations
  add column if not exists server_revision bigint;

-- Revision events are written by trusted row triggers, never directly by clients.
create or replace function public.capture_sync_event()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  row_data jsonb;
begin
  if tg_op = 'DELETE' then
    row_data := to_jsonb(old);
  else
    row_data := to_jsonb(new);
  end if;

  insert into public.sync_events (
    user_id, entity_type, entity_id, operation, entity_version, payload_json
  )
  values (
    (row_data ->> 'user_id')::uuid,
    tg_argv[0],
    row_data ->> 'id',
    lower(tg_op),
    coalesce((row_data ->> 'version')::integer, 0),
    row_data
  );

  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$$;

revoke all on function public.capture_sync_event() from public, anon, authenticated;

drop policy if exists "owner inserts own sync mutations" on public.sync_mutations;
drop policy if exists "single owner inserts own sync mutations" on public.sync_mutations;
drop policy if exists "owner inserts own sync events" on public.sync_events;
drop policy if exists "single owner inserts own sync events" on public.sync_events;

revoke insert, update, delete on public.sync_mutations from anon, authenticated;
revoke insert, update, delete on public.sync_events from anon, authenticated;
grant select on public.sync_mutations, public.sync_events to authenticated;

create or replace function public.dashpie_push_mutations(
  p_device_id text,
  p_mutations jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_item jsonb;
  v_payload jsonb;
  v_entity_type text;
  v_operation text;
  v_entity_id text;
  v_client_mutation_id text;
  v_base_version integer;
  v_ledger_id uuid;
  v_existing_status text;
  v_existing_revision bigint;
  v_current_version integer;
  v_current_record jsonb;
  v_revision bigint;
  v_row_count integer;
  v_result jsonb;
  v_results jsonb := '[]'::jsonb;
  v_error_code text;
begin
  if v_user_id is null or not private.is_dashpie_owner() then
    raise exception using errcode = '42501', message = 'Dashpie owner authentication required';
  end if;

  if p_device_id is null or length(trim(p_device_id)) < 8 or length(p_device_id) > 128 then
    raise exception using errcode = '22023', message = 'Invalid device id';
  end if;

  if jsonb_typeof(p_mutations) is distinct from 'array' then
    raise exception using errcode = '22023', message = 'Mutations must be a JSON array';
  end if;

  if jsonb_array_length(p_mutations) > 50 then
    raise exception using errcode = '22023', message = 'A sync batch may contain at most 50 mutations';
  end if;

  -- Register the device on first sync; a revoked device cannot silently re-register.
  insert into public.device_sessions (
    user_id, device_id, label, platform, app_version, last_seen_at, revoked_at
  )
  values (v_user_id, p_device_id, 'Dashpie Web', 'web', '0.2.0', now(), null)
  on conflict (user_id, device_id) do update
    set last_seen_at = now()
    where public.device_sessions.revoked_at is null;

  get diagnostics v_row_count = row_count;
  if v_row_count = 0 then
    raise exception using errcode = '42501', message = 'This device has been revoked';
  end if;

  for v_item in
    select value
    from jsonb_array_elements(p_mutations) with ordinality as items(value, ord)
    order by ord
  loop
    v_payload := coalesce(v_item -> 'payload', '{}'::jsonb);
    v_entity_type := v_item ->> 'entityType';
    v_operation := v_item ->> 'operation';
    v_entity_id := coalesce(v_item ->> 'entityId', v_payload ->> 'id');
    v_client_mutation_id := v_item ->> 'clientMutationId';
    v_base_version := case when coalesce(v_item ->> 'baseVersion', '0') ~ '^[0-9]{1,9}$' then coalesce((v_item ->> 'baseVersion')::integer, 0) else -1 end;
    v_ledger_id := null;
    v_current_version := null;
    v_current_record := null;
    v_revision := null;

    if v_client_mutation_id is null or length(v_client_mutation_id) < 8
       or length(v_client_mutation_id) > 128
       or v_entity_id is null or length(v_entity_id) = 0 or length(v_entity_id) > 128
       or jsonb_typeof(v_payload) is distinct from 'object'
       or v_base_version < 0
       or coalesce(v_entity_type, '') not in ('dashboard', 'widget', 'project', 'task', 'note')
       or coalesce(v_operation, '') not in ('create', 'update', 'soft_delete', 'restore')
       or (v_operation = 'create' and v_base_version <> 0) then
      v_results := v_results || jsonb_build_array(jsonb_build_object(
        'clientMutationId', v_client_mutation_id,
        'status', 'error',
        'errorCode', 'invalid_mutation'
      ));
      continue;
    end if;

    insert into public.sync_mutations (
      user_id, client_mutation_id, entity_type, entity_id, operation,
      base_version, payload_json, status, created_at
    )
    values (
      v_user_id, v_client_mutation_id, v_entity_type, v_entity_id, v_operation,
      v_base_version, v_payload, 'pending', now()
    )
    on conflict (user_id, client_mutation_id) do nothing
    returning id into v_ledger_id;

    if v_ledger_id is null then
      select id, status, server_revision
        into v_ledger_id, v_existing_status, v_existing_revision
      from public.sync_mutations
      where user_id = v_user_id and client_mutation_id = v_client_mutation_id
      for update;

      if v_existing_status = 'error' then
        -- A retry with the same idempotency key may re-attempt a previously failed
        -- transaction. The entity version check still prevents duplicate writes.
        update public.sync_mutations
        set status = 'pending', error_code = null, applied_at = null, server_revision = null
        where id = v_ledger_id;
      else
        v_results := v_results || jsonb_build_array(jsonb_build_object(
          'clientMutationId', v_client_mutation_id,
          'status', v_existing_status,
          'serverRevision', v_existing_revision,
          'duplicate', true
        ));
        continue;
      end if;
    end if;

    begin
      if v_operation = 'create' then
        case v_entity_type
          when 'dashboard' then
            select version, to_jsonb(t) into v_current_version, v_current_record
            from public.dashboards t
            where t.user_id = v_user_id and t.id = v_entity_id
            for update;
          when 'widget' then
            select version, to_jsonb(t) into v_current_version, v_current_record
            from public.widget_instances t
            where t.user_id = v_user_id and t.id = v_entity_id
            for update;
          when 'project' then
            select version, to_jsonb(t) into v_current_version, v_current_record
            from public.projects t
            where t.user_id = v_user_id and t.id = v_entity_id
            for update;
          when 'task' then
            select version, to_jsonb(t) into v_current_version, v_current_record
            from public.tasks t
            where t.user_id = v_user_id and t.id = v_entity_id
            for update;
          when 'note' then
            select version, to_jsonb(t) into v_current_version, v_current_record
            from public.notes t
            where t.user_id = v_user_id and t.id = v_entity_id
            for update;
        end case;

        if v_current_version is not null then
          update public.sync_mutations
          set status = 'conflict', error_code = 'entity_already_exists'
          where id = v_ledger_id;
          v_results := v_results || jsonb_build_array(jsonb_build_object(
            'clientMutationId', v_client_mutation_id,
            'status', 'conflict',
            'errorCode', 'entity_already_exists',
            'serverRecord', v_current_record
          ));
          continue;
        end if;

        case v_entity_type
          when 'dashboard' then
            insert into public.dashboards (
              id, user_id, name, is_default, version, created_at, updated_at, deleted_at
            ) values (
              v_entity_id, v_user_id, coalesce(v_payload ->> 'name', 'Overview'),
              coalesce((v_payload ->> 'isDefault')::boolean, false),
              1, now(), now(), nullif(v_payload ->> 'deletedAt', '')::timestamptz
            );
          when 'widget' then
            insert into public.widget_instances (
              id, user_id, dashboard_id, widget_type, title, layout_json, config_json,
              sort_order, is_visible, version, created_at, updated_at, deleted_at
            ) values (
              v_entity_id, v_user_id, v_payload ->> 'dashboardId',
              v_payload ->> 'type', coalesce(v_payload ->> 'title', 'Widget'),
              jsonb_build_object('colSpan', coalesce((v_payload ->> 'colSpan')::integer, 4)),
              coalesce(v_payload -> 'config', '{}'::jsonb),
              coalesce((v_payload ->> 'order')::integer, 0),
              coalesce((v_payload ->> 'visible')::boolean, true),
              1, now(), now(), null
            );
          when 'project' then
            insert into public.projects (
              id, user_id, name, description, status, priority, start_date, due_date,
              archived, version, created_at, updated_at, deleted_at
            ) values (
              v_entity_id, v_user_id, coalesce(v_payload ->> 'name', ''),
              coalesce(v_payload ->> 'description', ''),
              coalesce(v_payload ->> 'status', 'Planning'),
              coalesce(v_payload ->> 'priority', 'Medium'),
              coalesce(v_payload ->> 'startDate', ''),
              coalesce(v_payload ->> 'dueDate', ''),
              coalesce((v_payload ->> 'archived')::boolean, false),
              1, now(), now(), null
            );
          when 'task' then
            insert into public.tasks (
              id, user_id, project_id, title, description, status, priority, due_date,
              version, created_at, updated_at, deleted_at
            ) values (
              v_entity_id, v_user_id, nullif(v_payload ->> 'projectId', ''),
              coalesce(v_payload ->> 'title', ''),
              coalesce(v_payload ->> 'description', ''),
              coalesce(v_payload ->> 'status', 'Todo'),
              coalesce(v_payload ->> 'priority', 'Medium'),
              coalesce(v_payload ->> 'dueDate', ''),
              1, now(), now(), null
            );
          when 'note' then
            insert into public.notes (
              id, user_id, project_id, title, content_md, version,
              created_at, updated_at, deleted_at
            ) values (
              v_entity_id, v_user_id, nullif(v_payload ->> 'projectId', ''),
              coalesce(v_payload ->> 'title', ''),
              coalesce(v_payload ->> 'body', ''),
              1, now(), now(), null
            );
        end case;
      else
        -- Lock and inspect the current server version before applying an update.
        case v_entity_type
          when 'dashboard' then
            select version, to_jsonb(t) into v_current_version, v_current_record
            from public.dashboards t where t.user_id = v_user_id and t.id = v_entity_id for update;
          when 'widget' then
            select version, to_jsonb(t) into v_current_version, v_current_record
            from public.widget_instances t where t.user_id = v_user_id and t.id = v_entity_id for update;
          when 'project' then
            select version, to_jsonb(t) into v_current_version, v_current_record
            from public.projects t where t.user_id = v_user_id and t.id = v_entity_id for update;
          when 'task' then
            select version, to_jsonb(t) into v_current_version, v_current_record
            from public.tasks t where t.user_id = v_user_id and t.id = v_entity_id for update;
          when 'note' then
            select version, to_jsonb(t) into v_current_version, v_current_record
            from public.notes t where t.user_id = v_user_id and t.id = v_entity_id for update;
        end case;

        if v_current_version is null then
          update public.sync_mutations
          set status = 'error', error_code = 'entity_not_found'
          where id = v_ledger_id;
          v_results := v_results || jsonb_build_array(jsonb_build_object(
            'clientMutationId', v_client_mutation_id,
            'status', 'error',
            'errorCode', 'entity_not_found'
          ));
          continue;
        end if;

        if v_current_version <> v_base_version then
          update public.sync_mutations
          set status = 'conflict', error_code = 'version_conflict'
          where id = v_ledger_id;
          v_results := v_results || jsonb_build_array(jsonb_build_object(
            'clientMutationId', v_client_mutation_id,
            'status', 'conflict',
            'errorCode', 'version_conflict',
            'serverRecord', v_current_record
          ));
          continue;
        end if;

        case v_entity_type
          when 'dashboard' then
            update public.dashboards t set
              name = case when v_payload ? 'name' then v_payload ->> 'name' else t.name end,
              is_default = case when v_payload ? 'isDefault' then (v_payload ->> 'isDefault')::boolean else t.is_default end,
              version = v_current_version + 1,
              updated_at = now(),
              deleted_at = case
                when v_operation = 'soft_delete' then now()
                when v_operation = 'restore' then null
                when v_payload ? 'deletedAt' then nullif(v_payload ->> 'deletedAt', '')::timestamptz
                else t.deleted_at
              end
            where t.user_id = v_user_id and t.id = v_entity_id;
          when 'widget' then
            update public.widget_instances t set
              dashboard_id = case when v_payload ? 'dashboardId' then v_payload ->> 'dashboardId' else t.dashboard_id end,
              widget_type = case when v_payload ? 'type' then v_payload ->> 'type' else t.widget_type end,
              title = case when v_payload ? 'title' then v_payload ->> 'title' else t.title end,
              layout_json = case when v_payload ? 'colSpan'
                then jsonb_build_object('colSpan', (v_payload ->> 'colSpan')::integer) else t.layout_json end,
              config_json = case when v_payload ? 'config' then v_payload -> 'config' else t.config_json end,
              sort_order = case when v_payload ? 'order' then (v_payload ->> 'order')::integer else t.sort_order end,
              is_visible = case when v_payload ? 'visible' then (v_payload ->> 'visible')::boolean else t.is_visible end,
              version = v_current_version + 1,
              updated_at = now(),
              deleted_at = case
                when v_operation = 'soft_delete' then now()
                when v_operation = 'restore' then null
                when v_payload ? 'deletedAt' then nullif(v_payload ->> 'deletedAt', '')::timestamptz
                else t.deleted_at
              end
            where t.user_id = v_user_id and t.id = v_entity_id;
          when 'project' then
            update public.projects t set
              name = case when v_payload ? 'name' then v_payload ->> 'name' else t.name end,
              description = case when v_payload ? 'description' then v_payload ->> 'description' else t.description end,
              status = case when v_payload ? 'status' then v_payload ->> 'status' else t.status end,
              priority = case when v_payload ? 'priority' then v_payload ->> 'priority' else t.priority end,
              start_date = case when v_payload ? 'startDate' then v_payload ->> 'startDate' else t.start_date end,
              due_date = case when v_payload ? 'dueDate' then v_payload ->> 'dueDate' else t.due_date end,
              archived = case when v_payload ? 'archived' then (v_payload ->> 'archived')::boolean else t.archived end,
              version = v_current_version + 1,
              updated_at = now(),
              deleted_at = case
                when v_operation = 'soft_delete' then now()
                when v_operation = 'restore' then null
                when v_payload ? 'deletedAt' then nullif(v_payload ->> 'deletedAt', '')::timestamptz
                else t.deleted_at
              end
            where t.user_id = v_user_id and t.id = v_entity_id;
          when 'task' then
            update public.tasks t set
              project_id = case when v_payload ? 'projectId' then nullif(v_payload ->> 'projectId', '') else t.project_id end,
              title = case when v_payload ? 'title' then v_payload ->> 'title' else t.title end,
              description = case when v_payload ? 'description' then v_payload ->> 'description' else t.description end,
              status = case when v_payload ? 'status' then v_payload ->> 'status' else t.status end,
              priority = case when v_payload ? 'priority' then v_payload ->> 'priority' else t.priority end,
              due_date = case when v_payload ? 'dueDate' then v_payload ->> 'dueDate' else t.due_date end,
              version = v_current_version + 1,
              updated_at = now(),
              deleted_at = case
                when v_operation = 'soft_delete' then now()
                when v_operation = 'restore' then null
                when v_payload ? 'deletedAt' then nullif(v_payload ->> 'deletedAt', '')::timestamptz
                else t.deleted_at
              end
            where t.user_id = v_user_id and t.id = v_entity_id;
          when 'note' then
            update public.notes t set
              project_id = case when v_payload ? 'projectId' then nullif(v_payload ->> 'projectId', '') else t.project_id end,
              title = case when v_payload ? 'title' then v_payload ->> 'title' else t.title end,
              content_md = case when v_payload ? 'body' then v_payload ->> 'body' else t.content_md end,
              version = v_current_version + 1,
              updated_at = now(),
              deleted_at = case
                when v_operation = 'soft_delete' then now()
                when v_operation = 'restore' then null
                when v_payload ? 'deletedAt' then nullif(v_payload ->> 'deletedAt', '')::timestamptz
                else t.deleted_at
              end
            where t.user_id = v_user_id and t.id = v_entity_id;
        end case;
      end if;

      select max(e.revision) into v_revision
      from public.sync_events e
      where e.user_id = v_user_id;

      update public.sync_mutations
      set status = 'applied', applied_at = now(), server_revision = v_revision, error_code = null
      where id = v_ledger_id;

      v_results := v_results || jsonb_build_array(jsonb_build_object(
        'clientMutationId', v_client_mutation_id,
        'status', 'applied',
        'serverRevision', v_revision,
        'entityVersion', case when v_operation = 'create' then 1 else v_current_version + 1 end
      ));
    exception
      when others then
        v_error_code := sqlstate;
        update public.sync_mutations
        set status = 'error', error_code = v_error_code
        where id = v_ledger_id;
        v_results := v_results || jsonb_build_array(jsonb_build_object(
          'clientMutationId', v_client_mutation_id,
          'status', 'error',
          'errorCode', v_error_code
        ));
    end;
  end loop;

  select coalesce(max(e.revision), 0) into v_revision
  from public.sync_events e
  where e.user_id = v_user_id;

  return jsonb_build_object(
    'results', v_results,
    'nextCursor', v_revision::text
  );
end;
$$;

revoke all on function public.dashpie_push_mutations(text, jsonb) from public, anon;
grant execute on function public.dashpie_push_mutations(text, jsonb) to authenticated;

create or replace function public.dashpie_pull_events(
  p_after_revision bigint default 0,
  p_limit integer default 100
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_limit integer := greatest(1, least(coalesce(p_limit, 100), 250));
  v_events jsonb;
  v_cursor bigint;
begin
  if v_user_id is null or not private.is_dashpie_owner() then
    raise exception using errcode = '42501', message = 'Dashpie owner authentication required';
  end if;

  select
    coalesce(
      jsonb_agg(
        jsonb_build_object(
          'revision', event_rows.revision::text,
          'entityType', event_rows.entity_type,
          'entityId', event_rows.entity_id,
          'operation', event_rows.operation,
          'entityVersion', event_rows.entity_version,
          'payload', event_rows.payload_json,
          'createdAt', event_rows.created_at
        ) order by event_rows.revision
      ),
      '[]'::jsonb
    ),
    coalesce(max(event_rows.revision), coalesce(p_after_revision, 0))
  into v_events, v_cursor
  from (
    select e.revision, e.entity_type, e.entity_id, e.operation,
           e.entity_version, e.payload_json, e.created_at
    from public.sync_events e
    where e.user_id = v_user_id
      and e.revision > coalesce(p_after_revision, 0)
    order by e.revision
    limit v_limit
  ) as event_rows;

  return jsonb_build_object(
    'events', v_events,
    'nextCursor', v_cursor::text
  );
end;
$$;

revoke all on function public.dashpie_pull_events(bigint, integer) from public, anon;
grant execute on function public.dashpie_pull_events(bigint, integer) to authenticated;
 then coalesce((v_item ->> 'baseVersion')::integer, 0) else -1 end;
    v_ledger_id := null;
    v_current_version := null;
    v_current_record := null;
    v_revision := null;

    if v_client_mutation_id is null or length(v_client_mutation_id) < 8
       or length(v_client_mutation_id) > 128
       or v_entity_id is null or length(v_entity_id) = 0 or length(v_entity_id) > 128
       or v_entity_type not in ('dashboard', 'widget', 'project', 'task', 'note')
       or v_operation not in ('create', 'update', 'soft_delete', 'restore') then
      v_results := v_results || jsonb_build_array(jsonb_build_object(
        'clientMutationId', v_client_mutation_id,
        'status', 'error',
        'errorCode', 'invalid_mutation'
      ));
      continue;
    end if;

    insert into public.sync_mutations (
      user_id, client_mutation_id, entity_type, entity_id, operation,
      base_version, payload_json, status, created_at
    )
    values (
      v_user_id, v_client_mutation_id, v_entity_type, v_entity_id, v_operation,
      v_base_version, v_payload, 'pending', now()
    )
    on conflict (user_id, client_mutation_id) do nothing
    returning id into v_ledger_id;

    if v_ledger_id is null then
      select id, status, server_revision
        into v_ledger_id, v_existing_status, v_existing_revision
      from public.sync_mutations
      where user_id = v_user_id and client_mutation_id = v_client_mutation_id
      for update;

      if v_existing_status = 'error' then
        -- A retry with the same idempotency key may re-attempt a previously failed
        -- transaction. The entity version check still prevents duplicate writes.
        update public.sync_mutations
        set status = 'pending', error_code = null, applied_at = null, server_revision = null
        where id = v_ledger_id;
      else
        v_results := v_results || jsonb_build_array(jsonb_build_object(
          'clientMutationId', v_client_mutation_id,
          'status', v_existing_status,
          'serverRevision', v_existing_revision,
          'duplicate', true
        ));
        continue;
      end if;
    end if;

    begin
      if v_operation = 'create' then
        case v_entity_type
          when 'dashboard' then
            select version, to_jsonb(t) into v_current_version, v_current_record
            from public.dashboards t
            where t.user_id = v_user_id and t.id = v_entity_id
            for update;
          when 'widget' then
            select version, to_jsonb(t) into v_current_version, v_current_record
            from public.widget_instances t
            where t.user_id = v_user_id and t.id = v_entity_id
            for update;
          when 'project' then
            select version, to_jsonb(t) into v_current_version, v_current_record
            from public.projects t
            where t.user_id = v_user_id and t.id = v_entity_id
            for update;
          when 'task' then
            select version, to_jsonb(t) into v_current_version, v_current_record
            from public.tasks t
            where t.user_id = v_user_id and t.id = v_entity_id
            for update;
          when 'note' then
            select version, to_jsonb(t) into v_current_version, v_current_record
            from public.notes t
            where t.user_id = v_user_id and t.id = v_entity_id
            for update;
        end case;

        if v_current_version is not null then
          update public.sync_mutations
          set status = 'conflict', error_code = 'entity_already_exists'
          where id = v_ledger_id;
          v_results := v_results || jsonb_build_array(jsonb_build_object(
            'clientMutationId', v_client_mutation_id,
            'status', 'conflict',
            'errorCode', 'entity_already_exists',
            'serverRecord', v_current_record
          ));
          continue;
        end if;

        case v_entity_type
          when 'dashboard' then
            insert into public.dashboards (
              id, user_id, name, is_default, version, created_at, updated_at, deleted_at
            ) values (
              v_entity_id, v_user_id, coalesce(v_payload ->> 'name', 'Overview'),
              coalesce((v_payload ->> 'isDefault')::boolean, false),
              1, now(), now(), nullif(v_payload ->> 'deletedAt', '')::timestamptz
            );
          when 'widget' then
            insert into public.widget_instances (
              id, user_id, dashboard_id, widget_type, title, layout_json, config_json,
              sort_order, is_visible, version, created_at, updated_at, deleted_at
            ) values (
              v_entity_id, v_user_id, v_payload ->> 'dashboardId',
              v_payload ->> 'type', coalesce(v_payload ->> 'title', 'Widget'),
              jsonb_build_object('colSpan', coalesce((v_payload ->> 'colSpan')::integer, 4)),
              coalesce(v_payload -> 'config', '{}'::jsonb),
              coalesce((v_payload ->> 'order')::integer, 0),
              coalesce((v_payload ->> 'visible')::boolean, true),
              1, now(), now(), null
            );
          when 'project' then
            insert into public.projects (
              id, user_id, name, description, status, priority, start_date, due_date,
              archived, version, created_at, updated_at, deleted_at
            ) values (
              v_entity_id, v_user_id, coalesce(v_payload ->> 'name', ''),
              coalesce(v_payload ->> 'description', ''),
              coalesce(v_payload ->> 'status', 'Planning'),
              coalesce(v_payload ->> 'priority', 'Medium'),
              coalesce(v_payload ->> 'startDate', ''),
              coalesce(v_payload ->> 'dueDate', ''),
              coalesce((v_payload ->> 'archived')::boolean, false),
              1, now(), now(), null
            );
          when 'task' then
            insert into public.tasks (
              id, user_id, project_id, title, description, status, priority, due_date,
              version, created_at, updated_at, deleted_at
            ) values (
              v_entity_id, v_user_id, nullif(v_payload ->> 'projectId', ''),
              coalesce(v_payload ->> 'title', ''),
              coalesce(v_payload ->> 'description', ''),
              coalesce(v_payload ->> 'status', 'Todo'),
              coalesce(v_payload ->> 'priority', 'Medium'),
              coalesce(v_payload ->> 'dueDate', ''),
              1, now(), now(), null
            );
          when 'note' then
            insert into public.notes (
              id, user_id, project_id, title, content_md, version,
              created_at, updated_at, deleted_at
            ) values (
              v_entity_id, v_user_id, nullif(v_payload ->> 'projectId', ''),
              coalesce(v_payload ->> 'title', ''),
              coalesce(v_payload ->> 'body', ''),
              1, now(), now(), null
            );
        end case;
      else
        -- Lock and inspect the current server version before applying an update.
        case v_entity_type
          when 'dashboard' then
            select version, to_jsonb(t) into v_current_version, v_current_record
            from public.dashboards t where t.user_id = v_user_id and t.id = v_entity_id for update;
          when 'widget' then
            select version, to_jsonb(t) into v_current_version, v_current_record
            from public.widget_instances t where t.user_id = v_user_id and t.id = v_entity_id for update;
          when 'project' then
            select version, to_jsonb(t) into v_current_version, v_current_record
            from public.projects t where t.user_id = v_user_id and t.id = v_entity_id for update;
          when 'task' then
            select version, to_jsonb(t) into v_current_version, v_current_record
            from public.tasks t where t.user_id = v_user_id and t.id = v_entity_id for update;
          when 'note' then
            select version, to_jsonb(t) into v_current_version, v_current_record
            from public.notes t where t.user_id = v_user_id and t.id = v_entity_id for update;
        end case;

        if v_current_version is null then
          update public.sync_mutations
          set status = 'error', error_code = 'entity_not_found'
          where id = v_ledger_id;
          v_results := v_results || jsonb_build_array(jsonb_build_object(
            'clientMutationId', v_client_mutation_id,
            'status', 'error',
            'errorCode', 'entity_not_found'
          ));
          continue;
        end if;

        if v_current_version <> v_base_version then
          update public.sync_mutations
          set status = 'conflict', error_code = 'version_conflict'
          where id = v_ledger_id;
          v_results := v_results || jsonb_build_array(jsonb_build_object(
            'clientMutationId', v_client_mutation_id,
            'status', 'conflict',
            'errorCode', 'version_conflict',
            'serverRecord', v_current_record
          ));
          continue;
        end if;

        case v_entity_type
          when 'dashboard' then
            update public.dashboards t set
              name = case when v_payload ? 'name' then v_payload ->> 'name' else t.name end,
              is_default = case when v_payload ? 'isDefault' then (v_payload ->> 'isDefault')::boolean else t.is_default end,
              version = v_current_version + 1,
              updated_at = now(),
              deleted_at = case
                when v_operation = 'soft_delete' then now()
                when v_operation = 'restore' then null
                when v_payload ? 'deletedAt' then nullif(v_payload ->> 'deletedAt', '')::timestamptz
                else t.deleted_at
              end
            where t.user_id = v_user_id and t.id = v_entity_id;
          when 'widget' then
            update public.widget_instances t set
              dashboard_id = case when v_payload ? 'dashboardId' then v_payload ->> 'dashboardId' else t.dashboard_id end,
              widget_type = case when v_payload ? 'type' then v_payload ->> 'type' else t.widget_type end,
              title = case when v_payload ? 'title' then v_payload ->> 'title' else t.title end,
              layout_json = case when v_payload ? 'colSpan'
                then jsonb_build_object('colSpan', (v_payload ->> 'colSpan')::integer) else t.layout_json end,
              config_json = case when v_payload ? 'config' then v_payload -> 'config' else t.config_json end,
              sort_order = case when v_payload ? 'order' then (v_payload ->> 'order')::integer else t.sort_order end,
              is_visible = case when v_payload ? 'visible' then (v_payload ->> 'visible')::boolean else t.is_visible end,
              version = v_current_version + 1,
              updated_at = now(),
              deleted_at = case
                when v_operation = 'soft_delete' then now()
                when v_operation = 'restore' then null
                when v_payload ? 'deletedAt' then nullif(v_payload ->> 'deletedAt', '')::timestamptz
                else t.deleted_at
              end
            where t.user_id = v_user_id and t.id = v_entity_id;
          when 'project' then
            update public.projects t set
              name = case when v_payload ? 'name' then v_payload ->> 'name' else t.name end,
              description = case when v_payload ? 'description' then v_payload ->> 'description' else t.description end,
              status = case when v_payload ? 'status' then v_payload ->> 'status' else t.status end,
              priority = case when v_payload ? 'priority' then v_payload ->> 'priority' else t.priority end,
              start_date = case when v_payload ? 'startDate' then v_payload ->> 'startDate' else t.start_date end,
              due_date = case when v_payload ? 'dueDate' then v_payload ->> 'dueDate' else t.due_date end,
              archived = case when v_payload ? 'archived' then (v_payload ->> 'archived')::boolean else t.archived end,
              version = v_current_version + 1,
              updated_at = now(),
              deleted_at = case
                when v_operation = 'soft_delete' then now()
                when v_operation = 'restore' then null
                when v_payload ? 'deletedAt' then nullif(v_payload ->> 'deletedAt', '')::timestamptz
                else t.deleted_at
              end
            where t.user_id = v_user_id and t.id = v_entity_id;
          when 'task' then
            update public.tasks t set
              project_id = case when v_payload ? 'projectId' then nullif(v_payload ->> 'projectId', '') else t.project_id end,
              title = case when v_payload ? 'title' then v_payload ->> 'title' else t.title end,
              description = case when v_payload ? 'description' then v_payload ->> 'description' else t.description end,
              status = case when v_payload ? 'status' then v_payload ->> 'status' else t.status end,
              priority = case when v_payload ? 'priority' then v_payload ->> 'priority' else t.priority end,
              due_date = case when v_payload ? 'dueDate' then v_payload ->> 'dueDate' else t.due_date end,
              version = v_current_version + 1,
              updated_at = now(),
              deleted_at = case
                when v_operation = 'soft_delete' then now()
                when v_operation = 'restore' then null
                when v_payload ? 'deletedAt' then nullif(v_payload ->> 'deletedAt', '')::timestamptz
                else t.deleted_at
              end
            where t.user_id = v_user_id and t.id = v_entity_id;
          when 'note' then
            update public.notes t set
              project_id = case when v_payload ? 'projectId' then nullif(v_payload ->> 'projectId', '') else t.project_id end,
              title = case when v_payload ? 'title' then v_payload ->> 'title' else t.title end,
              content_md = case when v_payload ? 'body' then v_payload ->> 'body' else t.content_md end,
              version = v_current_version + 1,
              updated_at = now(),
              deleted_at = case
                when v_operation = 'soft_delete' then now()
                when v_operation = 'restore' then null
                when v_payload ? 'deletedAt' then nullif(v_payload ->> 'deletedAt', '')::timestamptz
                else t.deleted_at
              end
            where t.user_id = v_user_id and t.id = v_entity_id;
        end case;
      end if;

      select max(e.revision) into v_revision
      from public.sync_events e
      where e.user_id = v_user_id;

      update public.sync_mutations
      set status = 'applied', applied_at = now(), server_revision = v_revision, error_code = null
      where id = v_ledger_id;

      v_results := v_results || jsonb_build_array(jsonb_build_object(
        'clientMutationId', v_client_mutation_id,
        'status', 'applied',
        'serverRevision', v_revision,
        'entityVersion', case when v_operation = 'create' then 1 else v_current_version + 1 end
      ));
    exception
      when others then
        v_error_code := sqlstate;
        update public.sync_mutations
        set status = 'error', error_code = v_error_code
        where id = v_ledger_id;
        v_results := v_results || jsonb_build_array(jsonb_build_object(
          'clientMutationId', v_client_mutation_id,
          'status', 'error',
          'errorCode', v_error_code
        ));
    end;
  end loop;

  select coalesce(max(e.revision), 0) into v_revision
  from public.sync_events e
  where e.user_id = v_user_id;

  return jsonb_build_object(
    'results', v_results,
    'nextCursor', v_revision::text
  );
end;
$$;

revoke all on function public.dashpie_push_mutations(text, jsonb) from public, anon;
grant execute on function public.dashpie_push_mutations(text, jsonb) to authenticated;

create or replace function public.dashpie_pull_events(
  p_after_revision bigint default 0,
  p_limit integer default 100
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_limit integer := greatest(1, least(coalesce(p_limit, 100), 250));
  v_events jsonb;
  v_cursor bigint;
begin
  if v_user_id is null or not private.is_dashpie_owner() then
    raise exception using errcode = '42501', message = 'Dashpie owner authentication required';
  end if;

  select
    coalesce(
      jsonb_agg(
        jsonb_build_object(
          'revision', event_rows.revision::text,
          'entityType', event_rows.entity_type,
          'entityId', event_rows.entity_id,
          'operation', event_rows.operation,
          'entityVersion', event_rows.entity_version,
          'payload', event_rows.payload_json,
          'createdAt', event_rows.created_at
        ) order by event_rows.revision
      ),
      '[]'::jsonb
    ),
    coalesce(max(event_rows.revision), coalesce(p_after_revision, 0))
  into v_events, v_cursor
  from (
    select e.revision, e.entity_type, e.entity_id, e.operation,
           e.entity_version, e.payload_json, e.created_at
    from public.sync_events e
    where e.user_id = v_user_id
      and e.revision > coalesce(p_after_revision, 0)
    order by e.revision
    limit v_limit
  ) as event_rows;

  return jsonb_build_object(
    'events', v_events,
    'nextCursor', v_cursor::text
  );
end;
$$;

revoke all on function public.dashpie_pull_events(bigint, integer) from public, anon;
grant execute on function public.dashpie_pull_events(bigint, integer) to authenticated;
