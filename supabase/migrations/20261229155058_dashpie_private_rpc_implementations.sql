-- Recovered from Supabase production migration history (20261229155058).
-- Review notes and local-only owner provisioning: docs/PHASE-5.2F-SUPABASE-BASELINE.md.

-- Keep the exposed REST RPCs invoker-only. Their implementations live in
-- the non-exposed private schema and perform the owner check internally.
alter function public.dashpie_push_mutations(text, jsonb) set schema private;
alter function public.dashpie_pull_events(bigint, integer) set schema private;

create or replace function public.dashpie_push_mutations(
  p_device_id text,
  p_mutations jsonb
)
returns jsonb
language sql
security invoker
set search_path = ''
as $$
  select private.dashpie_push_mutations(p_device_id, p_mutations);
$$;

create or replace function public.dashpie_pull_events(
  p_after_revision bigint default 0,
  p_limit integer default 100
)
returns jsonb
language sql
security invoker
set search_path = ''
as $$
  select private.dashpie_pull_events(p_after_revision, p_limit);
$$;

revoke all on function public.dashpie_push_mutations(text, jsonb) from public, anon;
revoke all on function public.dashpie_pull_events(bigint, integer) from public, anon;
grant execute on function public.dashpie_push_mutations(text, jsonb) to authenticated;
grant execute on function public.dashpie_pull_events(bigint, integer) to authenticated;
