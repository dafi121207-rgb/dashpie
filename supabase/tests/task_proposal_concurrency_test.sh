#!/usr/bin/env bash
set -euo pipefail

DATABASE_URL="${SUPABASE_DB_URL:-postgresql://postgres:postgres@127.0.0.1:54322/postgres}"
OWNER_ID="e7c6a8d4-2131-4ab7-9e9d-202701010201"
PROPOSAL_ID="e7c6a8d4-2131-4ab7-9e9d-202701010211"
DEVICE_ID="phase59d-concurrency-device"
MUTATION_ID="mcp-proposal-e7c6a8d421314ab79e9d202701010211"
TITLE="Phase 5.9D concurrent proposal test"
TMP_DIR="$(mktemp -d)"
LOCK_PID=""

cleanup() {
  if [[ -n "${LOCK_PID}" ]]; then
    kill "${LOCK_PID}" 2>/dev/null || true
    wait "${LOCK_PID}" 2>/dev/null || true
  fi

  psql "${DATABASE_URL}" -X -q -v ON_ERROR_STOP=1 >/dev/null <<SQL || true
begin;
delete from public.sync_events where user_id='${OWNER_ID}';
delete from public.sync_mutations where user_id='${OWNER_ID}';
delete from public.audit_events where user_id='${OWNER_ID}' and entity_type='task_proposal';
delete from public.tasks where user_id='${OWNER_ID}' and title='${TITLE}';
delete from public.device_sessions where user_id='${OWNER_ID}' and device_id='${DEVICE_ID}';
delete from private.dashpie_task_proposals where id='${PROPOSAL_ID}';
delete from private.dashpie_owner_config where singleton=true and owner_user_id='${OWNER_ID}';
delete from auth.users where id='${OWNER_ID}';
commit;
SQL
  rm -rf "${TMP_DIR}"
}
trap cleanup EXIT

# A committed fixture is required so two independent database sessions can race.
psql "${DATABASE_URL}" -X -v ON_ERROR_STOP=1 <<SQL
begin;
insert into auth.users (id,aud,role,email,encrypted_password,email_confirmed_at,created_at,updated_at,is_sso_user,is_anonymous)
values ('${OWNER_ID}','authenticated','authenticated','dashpie-phase-5-9d-concurrency@example.invalid','',now(),now(),now(),false,false);
insert into private.dashpie_owner_config(singleton,owner_user_id)
values(true,'${OWNER_ID}');
insert into private.dashpie_task_proposals(
  id,user_id,oauth_client_id,request_key,operation,entity_id,base_version,payload_json,payload_hash
) values (
  '${PROPOSAL_ID}','${OWNER_ID}','phase59d-concurrency-client','phase59d-concurrency-0001',
  'task.create',null,0,
  jsonb_build_object('title','${TITLE}','description','Concurrent approval acceptance','status','Todo','priority','Medium'),
  encode(extensions.digest(convert_to(
    'task.create::0:'||jsonb_build_object('title','${TITLE}','description','Concurrent approval acceptance','status','Todo','priority','Medium')::text,
    'UTF8'
  ),'sha256'),'hex')
);
set local role authenticated;
set local request.jwt.claims = '{"sub":"${OWNER_ID}","role":"authenticated"}';
set local request.jwt.claim.sub = '${OWNER_ID}';
select public.dashpie_push_mutations('${DEVICE_ID}','[]'::jsonb);
reset role;
commit;
SQL

# Hold the proposal row lock while two owner sessions submit the same approval.
psql "${DATABASE_URL}" -X -q -v ON_ERROR_STOP=1 >/dev/null <<SQL &
begin;
select id from private.dashpie_task_proposals where id='${PROPOSAL_ID}' for update;
select pg_sleep(2);
commit;
SQL
LOCK_PID=$!
sleep 0.25

for slot in a b; do
  psql "${DATABASE_URL}" -X -qAt -v ON_ERROR_STOP=1 >"${TMP_DIR}/${slot}.out" <<SQL &
begin;
set local role authenticated;
set local request.jwt.claims = '{"sub":"${OWNER_ID}","role":"authenticated"}';
set local request.jwt.claim.sub = '${OWNER_ID}';
select public.dashpie_decide_task_proposal('${PROPOSAL_ID}','approve','${DEVICE_ID}');
commit;
SQL
  if [[ "${slot}" == "a" ]]; then
    PID_A=$!
  else
    PID_B=$!
  fi
done

wait "${PID_A}"
wait "${PID_B}"
wait "${LOCK_PID}"
LOCK_PID=""

cat "${TMP_DIR}/a.out" "${TMP_DIR}/b.out"

for output in "${TMP_DIR}/a.out" "${TMP_DIR}/b.out"; do
  grep -Eq '"status"[[:space:]]*:[[:space:]]*"applied"' "${output}"
done

grep -Eq '"duplicate"[[:space:]]*:[[:space:]]*false' "${TMP_DIR}/a.out" "${TMP_DIR}/b.out"
grep -Eq '"duplicate"[[:space:]]*:[[:space:]]*true' "${TMP_DIR}/a.out" "${TMP_DIR}/b.out"

psql "${DATABASE_URL}" -X -v ON_ERROR_STOP=1 <<SQL
do \$\$
declare
  n integer;
begin
  if (select status from private.dashpie_task_proposals where id='${PROPOSAL_ID}') <> 'applied' then
    raise exception 'concurrent decision did not leave one applied terminal proposal';
  end if;

  select count(*) into n from public.tasks
  where user_id='${OWNER_ID}' and title='${TITLE}';
  if n <> 1 then raise exception 'concurrent approvals created % tasks, expected exactly one',n; end if;

  select count(*) into n from public.sync_mutations
  where user_id='${OWNER_ID}' and client_mutation_id='${MUTATION_ID}' and status='applied';
  if n <> 1 then raise exception 'concurrent approvals wrote % canonical mutations, expected one',n; end if;

  select count(*) into n from public.sync_events
  where user_id='${OWNER_ID}' and entity_type='task'
    and entity_id=(select result_entity_id from private.dashpie_task_proposals where id='${PROPOSAL_ID}')
    and operation='insert';
  if n <> 1 then raise exception 'concurrent approvals emitted % task insert events, expected one',n; end if;

  select count(*) into n from public.audit_events
  where user_id='${OWNER_ID}' and entity_type='task_proposal'
    and entity_id='${PROPOSAL_ID}' and action='mcp.task_proposal.approved';
  if n <> 1 then raise exception 'concurrent approvals wrote % approval audit events, expected one',n; end if;
end;
\$\$;
SQL

echo "Phase 5.9D concurrent proposal approval test passed."
