-- Phase 5.2G: harden the private owner binding table.
-- The table remains readable only by trusted database code (the postgres-owned
-- SECURITY DEFINER owner-check function). No client role receives table grants.

alter table private.dashpie_owner_config enable row level security;
alter table private.dashpie_owner_config force row level security;

revoke all on table private.dashpie_owner_config from public, anon, authenticated;

-- Intentionally create no client-facing policy. RLS is default-deny for every
-- non-bypass role; private.is_dashpie_owner() remains the sole controlled reader.
