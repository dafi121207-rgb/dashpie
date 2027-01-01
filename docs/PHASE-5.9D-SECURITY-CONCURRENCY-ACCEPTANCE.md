# Phase 5.9D — Security and concurrency acceptance

**Status:** acceptance checks passed on PR #41 (CI, Supabase Database Baseline, Android Build, and Windows Desktop Build). Tests ran against a fresh local CI database only; no production migration or deployment.

## Scope

- Confirm proposal list/decision RPCs deny a different authenticated subject.
- Confirm tampered proposal payloads fail closed before a task mutation.
- Confirm a revoked device cannot be silently re-registered or used to apply a proposal.
- Confirm an unavailable project association becomes a terminal conflict.
- Confirm audit metadata records outcomes without access/refresh tokens or raw proposal payloads.
- Confirm proposal/grant tables remain private and RPC wrappers stay authenticated-only.
- Race two independent owner sessions against the same proposal while a third session holds the proposal row lock. Exactly one canonical task mutation, sync event, and approval audit event must exist; the other decision must be an idempotent duplicate.
- Retain existing OAuth-client default-deny/read-only, expiry, payload-hash, stale-version, PWA, Android, and Windows regression workflows.

## Test entry points

- `supabase/tests/task_proposal_security_acceptance_test.sql`: transactional owner-isolation, revoked-device, payload-integrity, project-conflict, privilege, and audit-redaction checks.
- `supabase/tests/task_proposal_concurrency_test.sh`: three-connection row-lock race test using the local Supabase Postgres URL.

## Safety boundary

All fixtures are disposable local-CI data and are cleaned up after the concurrency test. No hosted database is referenced by the workflow. The write-client grant remains empty/disabled. PR #40 (Phase 5.9C) has been squash-merged into `main`; this PR is rebased directly onto `main`. Phase 5.9D merge and any production rollout remain separate approval gates.
