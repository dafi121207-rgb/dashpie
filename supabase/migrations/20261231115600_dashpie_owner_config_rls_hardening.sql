-- Phase 5.2G: protect the owner binding as a private, RLS-guarded control table.
-- The owner-check SECURITY DEFINER function remains the only application path
-- that can read this table. It is owned by postgres and has a fixed empty search_path.

alter table private.dashpie_owner_config enable row level security;

-- No policies are intentionally created: authenticated/anon/PUBLIC must not
-- read or mutate owner binding rows directly. The trusted owner-check function
-- executes as its postgres owner and remains able to perform its lookup.
revoke all on table private.dashpie_owner_config from public, anon, authenticated;
revoke all on schema private from public, anon;
grant usage on schema private to authenticated;

comment on table private.dashpie_owner_config is
  'Private Dashpie owner binding. RLS is enabled with no client policies; access is through the trusted owner-check function only.';

-- Fail the migration if the intended boundary is not in place.
do $$
declare
  v_rls_enabled boolean;
  v_policy_count integer;
begin
  select c.relrowsecurity
    into v_rls_enabled
  from pg_class c
  join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'private'
    and c.relname = 'dashpie_owner_config'
    and c.relkind = 'r';

  if v_rls_enabled is distinct from true then
    raise exception 'Phase 5.2G: owner config RLS is not enabled';
  end if;

  select count(*)
    into v_policy_count
  from pg_policies
  where schemaname = 'private'
    and tablename = 'dashpie_owner_config';

  if v_policy_count <> 0 then
    raise exception 'Phase 5.2G: owner config must not have client-facing RLS policies';
  end if;

  if has_table_privilege('anon', 'private.dashpie_owner_config', 'SELECT')
     or has_table_privilege('anon', 'private.dashpie_owner_config', 'INSERT')
     or has_table_privilege('anon', 'private.dashpie_owner_config', 'UPDATE')
     or has_table_privilege('anon', 'private.dashpie_owner_config', 'DELETE')
     or has_table_privilege('authenticated', 'private.dashpie_owner_config', 'SELECT')
     or has_table_privilege('authenticated', 'private.dashpie_owner_config', 'INSERT')
     or has_table_privilege('authenticated', 'private.dashpie_owner_config', 'UPDATE')
     or has_table_privilege('authenticated', 'private.dashpie_owner_config', 'DELETE') then
    raise exception 'Phase 5.2G: anon/authenticated still has direct owner-config table privileges';
  end if;

  if not has_schema_privilege('authenticated', 'private', 'USAGE')
     or not has_function_privilege('authenticated', 'private.is_dashpie_owner()', 'EXECUTE') then
    raise exception 'Phase 5.2G: authenticated owner-check function access was unintentionally removed';
  end if;
end;
$$;
