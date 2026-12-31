-- Phase 5.2G catalog-level regression assertions.
-- Run after a clean migration replay with psql -v ON_ERROR_STOP=1.
do $$
declare
  v_rls boolean;
  v_force boolean;
  v_owner text;
  v_security_definer boolean;
  v_search_path text[];
begin
  select c.relrowsecurity, c.relforcerowsecurity, pg_get_userbyid(c.relowner)
    into v_rls, v_force, v_owner
  from pg_class c
  join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'private' and c.relname = 'dashpie_owner_config';

  if v_rls is distinct from true or v_force is distinct from true then
    raise exception 'owner config must have RLS and FORCE RLS enabled';
  end if;
  if v_owner is distinct from 'postgres' then
    raise exception 'owner config must remain owned by postgres';
  end if;

  if has_table_privilege('anon', 'private.dashpie_owner_config', 'select')
     or has_table_privilege('authenticated', 'private.dashpie_owner_config', 'select')
     or exists (\n       select 1\n       from pg_class c\n       join pg_namespace n on n.oid = c.relnamespace\n       cross join lateral aclexplode(coalesce(c.relacl, acldefault('r', c.relowner))) a\n       where n.nspname = 'private' and c.relname = 'dashpie_owner_config'\n         and a.grantee = 0 and a.privilege_type = 'SELECT'\n     ) then
    raise exception 'client roles must not read owner config directly';
  end if;

  if exists (
    select 1 from pg_policies
    where schemaname = 'private' and tablename = 'dashpie_owner_config'
  ) then
    raise exception 'owner config must not have client-facing RLS policies';
  end if;

  select p.prosecdef, p.proconfig
    into v_security_definer, v_search_path
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'private' and p.proname = 'is_dashpie_owner'
    and pg_get_function_identity_arguments(p.oid) = '';

  if v_security_definer is distinct from true then
    raise exception 'owner check must remain SECURITY DEFINER';
  end if;
  if not ('search_path=""' = any(coalesce(v_search_path, array[]::text[]))) then
    raise exception 'owner check must retain an empty search_path';
  end if;
end;
$$;
