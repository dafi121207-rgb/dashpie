-- Phase 5.9D authorization, revocation, conflict and audit-redaction acceptance.
-- Runs after a clean migration replay. Fixtures are rolled back.
begin;

do $$
declare
  owner_id uuid := 'e7c6a8d4-2131-4ab7-9e9d-202701010101';
  other_id uuid := 'e7c6a8d4-2131-4ab7-9e9d-202701010102';
  p_tampered jsonb := '{"title":"TAMPERED_AUDIT_REDACTION_SENTINEL"}';
  p_revoked jsonb := '{"title":"REVOKED_DEVICE_MUST_NOT_WRITE_SENTINEL"}';
  p_project jsonb := '{"title":"MISSING_PROJECT_MUST_NOT_WRITE_SENTINEL","projectId":"phase59d-missing-project"}';
begin
  insert into auth.users (id,aud,role,email,encrypted_password,email_confirmed_at,created_at,updated_at,is_sso_user,is_anonymous)
  values
    (owner_id,'authenticated','authenticated','dashpie-phase-5-9d-owner@example.invalid','',now(),now(),now(),false,false),
    (other_id,'authenticated','authenticated','dashpie-phase-5-9d-other@example.invalid','',now(),now(),now(),false,false);

  insert into private.dashpie_owner_config(singleton,owner_user_id)
  values(true,owner_id);

  insert into private.dashpie_task_proposals(
    id,user_id,oauth_client_id,request_key,operation,entity_id,base_version,payload_json,payload_hash
  ) values
  (
    'e7c6a8d4-2131-4ab7-9e9d-202701010111',owner_id,'phase59d-test-client','phase59d-tamper-0001',
    'task.create',null,0,p_tampered,
    encode(extensions.digest(convert_to('task.create::0:'||p_tampered::text,'UTF8'),'sha256'),'hex')
  ),
  (
    'e7c6a8d4-2131-4ab7-9e9d-202701010112',owner_id,'phase59d-test-client','phase59d-revoked-0002',
    'task.create',null,0,p_revoked,
    encode(extensions.digest(convert_to('task.create::0:'||p_revoked::text,'UTF8'),'sha256'),'hex')
  ),
  (
    'e7c6a8d4-2131-4ab7-9e9d-202701010113',owner_id,'phase59d-test-client','phase59d-project-0003',
    'task.create',null,0,p_project,
    encode(extensions.digest(convert_to('task.create::0:'||p_project::text,'UTF8'),'sha256'),'hex')
  );

  -- Simulate a privileged/out-of-band payload alteration without changing its digest.
  update private.dashpie_task_proposals
  set payload_json = jsonb_set(payload_json,'{title}',to_jsonb('TAMPERED_AUDIT_REDACTION_SENTINEL_CHANGED'::text))
  where id='e7c6a8d4-2131-4ab7-9e9d-202701010111';
end;
$$;

set local role authenticated;
set local request.jwt.claims='{"sub":"e7c6a8d4-2131-4ab7-9e9d-202701010102","role":"authenticated"}';
set local request.jwt.claim.sub='e7c6a8d4-2131-4ab7-9e9d-202701010102';

do $$
declare
  denied boolean := false;
begin
  begin
    perform public.dashpie_list_task_proposals(50);
  exception when insufficient_privilege then
    denied := true;
  end;
  if not denied then raise exception 'non-owner unexpectedly listed owner proposals'; end if;

  denied := false;
  begin
    perform public.dashpie_decide_task_proposal(
      'e7c6a8d4-2131-4ab7-9e9d-202701010111','approve','phase59d-revoked-device'
    );
  exception when insufficient_privilege then
    denied := true;
  end;
  if not denied then raise exception 'non-owner unexpectedly decided an owner proposal'; end if;
end;
$$;

set local request.jwt.claims='{"sub":"e7c6a8d4-2131-4ab7-9e9d-202701010101","role":"authenticated"}';
set local request.jwt.claim.sub='e7c6a8d4-2131-4ab7-9e9d-202701010101';

do $$
declare
  device_result jsonb;
  revoke_result jsonb;
  tamper_result jsonb;
  revoked_result jsonb;
  project_result jsonb;
begin
  -- Register the device through the canonical sync RPC, then revoke it.
  device_result := public.dashpie_push_mutations('phase59d-revoked-device','[]'::jsonb);
  if jsonb_typeof(device_result->'results') is distinct from 'array' then
    raise exception 'could not register the revocation-test device';
  end if;

  revoke_result := public.dashpie_revoke_device('phase59d-revoked-device');
  if revoke_result->>'success' is distinct from 'true' then
    raise exception 'could not revoke the test device';
  end if;

  tamper_result := public.dashpie_decide_task_proposal(
    'e7c6a8d4-2131-4ab7-9e9d-202701010111','approve','phase59d-active-device'
  );
  if tamper_result->>'status' is distinct from 'failed'
     or tamper_result->>'error_code' is distinct from 'payload_integrity' then
    raise exception 'tampered proposal did not fail closed: %',tamper_result;
  end if;

  revoked_result := public.dashpie_decide_task_proposal(
    'e7c6a8d4-2131-4ab7-9e9d-202701010112','approve','phase59d-revoked-device'
  );
  if revoked_result->>'status' is distinct from 'failed' then
    raise exception 'revoked device unexpectedly applied a proposal: %',revoked_result;
  end if;

  project_result := public.dashpie_decide_task_proposal(
    'e7c6a8d4-2131-4ab7-9e9d-202701010113','approve','phase59d-active-device'
  );
  if project_result->>'status' is distinct from 'conflict'
     or project_result->>'error_code' is distinct from 'project_unavailable' then
    raise exception 'missing project association did not become a conflict: %',project_result;
  end if;
end;
$$;

reset role;

do $$
declare
  owner_id uuid := 'e7c6a8d4-2131-4ab7-9e9d-202701010101';
  audit_text text;
  n integer;
begin
  if (select status from private.dashpie_task_proposals where id='e7c6a8d4-2131-4ab7-9e9d-202701010111') <> 'failed'
     or (select status from private.dashpie_task_proposals where id='e7c6a8d4-2131-4ab7-9e9d-202701010112') <> 'failed'
     or (select status from private.dashpie_task_proposals where id='e7c6a8d4-2131-4ab7-9e9d-202701010113') <> 'conflict' then
    raise exception 'unexpected terminal lifecycle state after security acceptance';
  end if;

  if exists (
    select 1 from public.tasks
    where user_id=owner_id
      and title in (
        'TAMPERED_AUDIT_REDACTION_SENTINEL_CHANGED',
        'REVOKED_DEVICE_MUST_NOT_WRITE_SENTINEL',
        'MISSING_PROJECT_MUST_NOT_WRITE_SENTINEL'
      )
  ) then
    raise exception 'a rejected security scenario unexpectedly created a task';
  end if;

  select count(*) into n
  from public.device_sessions
  where user_id=owner_id and device_id='phase59d-revoked-device' and revoked_at is not null;
  if n <> 1 then raise exception 'revoked device was silently re-registered'; end if;

  select coalesce(string_agg(metadata_json::text, E'\n'),'')
  into audit_text
  from public.audit_events
  where user_id=owner_id and entity_type='task_proposal'
    and entity_id in (
      'e7c6a8d4-2131-4ab7-9e9d-202701010111',
      'e7c6a8d4-2131-4ab7-9e9d-202701010112',
      'e7c6a8d4-2131-4ab7-9e9d-202701010113'
    );

  if audit_text = '' then raise exception 'security outcomes were not audited'; end if;
  if audit_text ~* '(access_token|refresh_token|payload_json|tampered_audit_redaction_sentinel|revoked_device_must_not_write_sentinel|missing_project_must_not_write_sentinel)' then
    raise exception 'proposal audit metadata contains a credential or raw proposal payload';
  end if;

  if has_table_privilege('anon','private.dashpie_task_proposals','SELECT')
     or has_table_privilege('authenticated','private.dashpie_task_proposals','SELECT')
     or has_table_privilege('anon','private.dashpie_oauth_write_clients','SELECT')
     or has_table_privilege('authenticated','private.dashpie_oauth_write_clients','SELECT') then
    raise exception 'private proposal/grant tables exposed direct API SELECT';
  end if;

  if has_function_privilege('anon','public.dashpie_list_task_proposals(integer)','EXECUTE')
     or has_function_privilege('anon','public.dashpie_decide_task_proposal(uuid,text,text)','EXECUTE')
     or not has_function_privilege('authenticated','public.dashpie_list_task_proposals(integer)','EXECUTE')
     or not has_function_privilege('authenticated','public.dashpie_decide_task_proposal(uuid,text,text)','EXECUTE') then
    raise exception 'proposal wrappers must remain authenticated-only';
  end if;
end;
$$;

rollback;
