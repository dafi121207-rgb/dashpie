-- Phase 5.2H: deny OAuth client tokens at the central owner boundary.
-- Direct Dashpie sessions have no OAuth client_id claim and retain their access.
-- This protects every owner-gated RLS policy and the private SECURITY DEFINER RPCs.

create or replace function private.is_dashpie_owner()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select
    (select auth.jwt() ->> 'client_id') is null
    and exists (
      select 1
      from private.dashpie_owner_config c
      where c.singleton = true
        and c.owner_user_id = (select auth.uid())
    );
$$;

-- Preserve the existing API contract: only authenticated owner sessions may
-- evaluate the helper. OAuth tokens can call it but receive FALSE by default.
revoke all on function private.is_dashpie_owner() from public, anon;
grant usage on schema private to authenticated;
grant execute on function private.is_dashpie_owner() to authenticated;
