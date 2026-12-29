# Phase 2 — Cloud foundation status

**Target release:** v0.3.0  
**Branch:** `phase-2/offline-cloud-sync`  
**Supabase project:** `dbqobifiivrnumycfgqo` (region: `ap-northeast-1`)

## Completed in this foundation pass

- Provisioned no new project; connected the existing Supabase project.
- Applied owner-scoped PostgreSQL schema for profiles, dashboards, widget instances, projects, tasks, notes, sync mutations, server revision events, device sessions, and audit events.
- Enabled RLS on all ten public tables and added authenticated-owner policies.
- Added indexes for sync queries and composite foreign keys.
- Restricted the pre-existing `public.rls_auto_enable()` event-trigger function from direct execution by API roles; its DDL event-trigger registration remains intact.
- Verified all ten tables exist with RLS enabled.
- Re-ran Supabase issue checks: no warning-or-higher findings remain.

## Not complete yet

- Supabase Auth UI/session wiring in the React app.
- Owner account provisioning and sign-in verification.
- Sync RPC/application endpoint for atomic idempotent push with optimistic concurrency.
- Pull cursor implementation and local Dexie reconciliation.
- Conflict retention/resolution UI (especially simultaneous Notes edits).
- Device registration/revocation UI and multi-device integration tests.
- Supabase client dependency and lockfile update, followed by CI.

## Owner setup required

1. In Supabase Dashboard → Authentication → Users, create the single owner account manually. Public sign-up is not part of Dashpie.
2. Keep email/password private. Do not paste credentials into chat or commit them.
3. Add the project URL and publishable key as local environment variables using `.env.example` as a template.
4. Configure the app's allowed redirect URLs for local and production origins before enabling email confirmation links.
5. Never add a database password, secret key, or service-role key to any `VITE_*` variable.

## Security model

- Every workspace row carries `user_id` and is protected by RLS using `auth.uid()`.
- The browser must use only the publishable key plus the signed-in user's JWT.
- No service-role key is needed in the browser.
- The local Dexie database remains the read/write path for UI operations. Cloud sync must remain asynchronous.
- Device timestamps are metadata only; server revisions/cursors define pull ordering.
- A repeated `client_mutation_id` must never apply twice.
- Version mismatch must produce a conflict result; never silently overwrite Notes content.

## Verification evidence

- Supabase project status: `ACTIVE_HEALTHY`.
- Tables: 10 present, all with RLS enabled.
- Migrations applied: `dashpie_phase_2_owner_sync_schema`, `dashpie_phase_2_security_and_fk_indexes`.
- Security/performance/health checks: complete; no warning-or-higher issues after hardening.

This document records the cloud schema foundation only. It does **not** claim that the app is already authenticated or synchronizing across devices.
