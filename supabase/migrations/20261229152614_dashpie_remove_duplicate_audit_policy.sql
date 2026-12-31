-- Recovered from Supabase production migration history (20261229152614).
-- Review notes and local-only owner provisioning: docs/PHASE-5.2F-SUPABASE-BASELINE.md.

drop policy if exists "owner inserts own audit events" on public.audit_events;
