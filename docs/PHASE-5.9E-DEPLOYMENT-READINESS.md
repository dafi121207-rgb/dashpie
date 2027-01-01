# Phase 5.9E — Deployment readiness and live-acceptance preflight

**Status:** preparation-only. This document and its review PR do not deploy code, apply hosted migrations, change OAuth settings, create/enable a write grant, or mutate production data.  
**Snapshot date:** 2027-01-01 (Asia/Jakarta). Recheck every live/control-plane item immediately before a separately authorized rollout.

## 1. Verified repository and CI state

The release work is stacked and must be accepted in dependency order:

| PR | Phase | Current state | Head commit | CI result |
| --- | --- | --- | --- | --- |
| [#39](https://github.com/dafi121207-rgb/dashpie/pull/39) | 5.9B — pending task proposals | Merged into `main` | `88b5f26aea55` | 5/5 workflows successful |
| [#40](https://github.com/dafi121207-rgb/dashpie/pull/40) | 5.9C — in-app owner review | Merged into `main` | `8c3c7a154c46` | 4/4 workflows successful |
| [#41](https://github.com/dafi121207-rgb/dashpie/pull/41) | 5.9D — security/concurrency acceptance | Open, ready for review; based on `main` | `da1b82a8c6fc` | 4/4 workflows successful |
The successful workflow sets cover the PWA typecheck/tests/build, fresh local Supabase migration replay and SQL acceptance, Android debug APK build, and Windows installer build/smoke workflow. On the current PR #41 head, the database job ran the security acceptance SQL and three-session concurrency test successfully; the race returned one applied decision and one idempotent duplicate, with exactly one task, sync event, and approval audit event. PR #39 also ran the MCP Edge Function checks.

These are CI results for the listed commits, not proof of a current production deployment or physical-device live acceptance. Re-fetch PR heads and workflow conclusions before any merge; a newer commit invalidates this snapshot.

Dependency order is **#39 → #40 → #41 → #42**. PR #39 and #40 are already merged into `main`; PR #41 is ready for review and remains unmerged; PR #42 remains a separate draft documentation PR based on PR #41. Do not merge PR #42 before PR #41 is accepted and its base is refreshed. CI success is not production/live-device acceptance.

## 2. Deployment surfaces and automatic behavior

### GitHub Pages (PWA)

`.github/workflows/pages.yml` is triggered by **every push to `main`** and contains both a build job and a GitHub Pages deployment job. Therefore each merge to `main` can trigger a live PWA deployment; this is not a preview-only workflow despite its workflow name.

The deployment job uses the GitHub environment named `github-pages`. Environment protection rules and required reviewers are configured outside this repository YAML and were not verified in this preflight. Before merging any PR that can change the PWA:

- [ ] Inspect GitHub repository Settings → Environments → `github-pages`.
- [ ] Confirm a required-reviewer / deployment approval gate exists, or establish an equally reliable release sequence before merging.
- [ ] Confirm the deployment artifact is not released until its required database and Edge Function dependencies are ready.

**Important ordering risk:** PR #40 introduces the PWA proposal-review UI and the Phase 5.9C RPC migration. If the Pages deployment can proceed immediately on merge, deploying the UI before its database migration is applied can produce a partially deployed feature. Do not rely on the YAML alone to assume a manual approval exists.

### Supabase database and Edge Function

- `.github/workflows/supabase-db.yml` rebuilds a disposable local Supabase/Postgres database, replays migrations, and runs SQL acceptance tests. It does not apply migrations to the hosted project.
- `.github/workflows/supabase-mcp.yml` runs the credential-free production endpoint preflight plus Deno format/guard/type checks. It does not deploy the Edge Function.
- No automatic hosted database migration or Edge Function deployment is declared in these workflows. Those actions must remain deliberate, separately reviewed operations.

Do not treat a green workflow as a production deployment.

## 3. Last documented production state — recheck required

The most recent repository production addendum in `docs/PHASE-5.8-MCP-INSPECTOR.md` (2026-12-31) records:

- Supabase Edge Function `dashpie-mcp` was ACTIVE v2 and exposed six existing tools.
- Supabase OAuth Server was enabled; Dynamic Client Registration (DCR) remained OFF.
- The temporary read-only test client had been disabled; the repository documents a successful negative read check after disabling it.
- The Phase 5.9B/5.9C proposal migrations and proposal tools were not part of that recorded live deployment.

This is a dated repository record, **not a live query performed on 2027-01-01**. Before rollout, verify the current Edge Function version, OAuth Server/DCR state, current read-only client status, remote migration ledger, table/catalog state, and outstanding Auth sessions. Do not assume the production state is unchanged.

The separate 5.9B write-grant table and proposal ledger are introduced by the migration below. Do not describe them as already present in production until the live catalog proves it.

## 4. Exact database changes in the release candidate

Apply only the reviewed migration files from the accepted commit, in timestamp order:

1. `20261231120000_dashpie_mcp_task_proposals.sql` — Phase 5.9B.
2. `20270101090000_dashpie_task_proposal_review.sql` — Phase 5.9C.

Phase 5.9B adds private tables `private.dashpie_oauth_write_clients` and `private.dashpie_task_proposals`, a narrow proposal-creation RPC, and a separate server-managed grant check. The grant table is intended to be empty by default; its `enabled` column defaults to false. Its RLS is enabled and forced, with no direct API-role table privileges. Proposal creation records a request only; it does not mutate `public.tasks`.

Phase 5.9C adds the proposal result-task reference and owner-session-only list/decision RPCs. Approval requires the configured owner session without an OAuth `client_id`, an active registered Dashpie device, an unexpired intact proposal, a current task version, and a still-valid project association. The canonical sync mutation path is used for the approved task change.

Before applying either migration to a hosted database:

- [ ] Confirm the exact files and SHA/version from the reviewed, merged source; do not apply hand-edited SQL.
- [ ] Run `supabase migration list --remote` and inspect the actual remote ledger. Resolve any missing, duplicate, or divergent migration history before proceeding.
- [ ] Confirm neither migration is already applied.
- [ ] Rehearse both migrations from a fresh local database and run the complete SQL acceptance suite.
- [ ] Review the resulting schema, function ownership/search paths, grants, RLS/FORCE RLS, and data impact.
- [ ] Obtain explicit production-apply authorization.

No hosted migration was run by this preflight.

## 5. Backup and recovery gate

The Phase 5.6 record documents a PostgreSQL 17.12 logical dump and a successful isolated PostgreSQL restore rehearsal. It explicitly excludes the unavailable Supabase Vault extension and does not establish restoration of Storage object bytes, every Auth/Storage customization, project Auth settings, Edge Function settings, or secrets. That rehearsal is useful evidence, but it is **not** a full-project Supabase recovery proof.

The Phase 5.5 record also identifies the project's Free Plan backup limitation. Recheck the current plan and backup capabilities; do not assume scheduled daily backups or an automatic point-in-time restore.

Before production DDL:

- [ ] Create a fresh encrypted, off-repository PostgreSQL backup (roles, schema, data, and migration history separately where required).
- [ ] Record the timestamp, tool versions, file inventory, SHA-256 hashes, and off-site location without putting backup contents or credentials in GitHub.
- [ ] Inventory and separately protect the recovery material not covered by the SQL dump: Vault secrets, Storage object bytes and metadata, Auth configuration/provider settings, Edge Function configuration/secrets, and any relevant project-level settings. Store secret values only in the approved secret manager; never paste them into this document, chat, PRs, or logs.
- [ ] Perform a restore rehearsal against an isolated compatible Supabase/Postgres environment and document which services were actually restored and tested.
- [ ] Obtain explicit acceptance of any remaining recovery gaps before the migration authorization gate is considered satisfied.

A successful `pg_restore` alone is not sufficient to close this gate.

## 6. Controlled release sequence

Use this order only after the dependency PRs have been reviewed and the owner explicitly authorizes the applicable production steps:

1. Revalidate current PR head SHAs, successful checks, review threads, and mergeability.
2. PR #39 and #40 are already merged. Review PR #41 against its current head and merge it only after separate owner approval and confirmation that the GitHub Pages environment cannot release a partially deployed UI. After #41 is merged, rebase/retarget PR #42 onto the new `main`, reduce its diff to the Phase 5.9E documentation only, and rerun validation. Never merge a stacked child against a stale parent SHA.
3. Respect the GitHub Pages deployment gate described in Section 2. A merge to `main` can trigger the PWA deployment immediately.
4. Complete the fresh backup and restore gate before any hosted DDL.
5. Apply the exact 5.9B and 5.9C migrations in order through the approved Supabase release procedure. Verify the remote migration ledger and inspect the live catalog after each migration.
6. Verify that `private.dashpie_oauth_write_clients` contains **zero enabled clients**. Keep the separate MCP write grant disabled. Do not add or enable a client as part of deployment.
7. Deploy the reviewed `dashpie-mcp` Edge Function source only after its database dependencies are present. Verify the deployed version and tool list; preserve the existing OAuth Server state and keep DCR OFF. Do not rotate JWT keys or change unrelated Auth settings.
8. Release the PWA proposal-review UI only after its RPC migration is verified and the Pages deployment gate is satisfied.
9. Run the negative-by-default live acceptance in Section 7. A positive write test with a temporary enabled client is a separate, explicit authorization and is not included in this preflight.

If the repository's Pages environment has no reviewer protection, stop before merging the UI PR until a safe sequence is agreed. Do not let an automatic push deploy a frontend that depends on unapplied hosted migrations.

## 7. Live acceptance matrix

Use synthetic, disposable records only. Do not use real notes or sensitive workspace content as test fixtures.

| Area | Acceptance evidence required |
| --- | --- |
| MCP anonymous boundary | Metadata/challenge behaves as documented; anonymous `initialize` and `tools/list` remain unauthorized. |
| Existing read-only client | Existing read-only scope remains read-only; no implicit write permission is inherited. |
| Write-grant default deny | With no enabled write-grant row, proposal creation fails closed and creates no proposal or task. |
| Owner review boundary | An OAuth/MCP token cannot list or decide proposals; a direct owner session can review only the owner's proposals. |
| Proposal lifecycle | Synthetic create/update proposals display exact operation and values; rejection, expiry, version conflict, unavailable project, replay, and payload-integrity behavior match the SQL tests. |
| Approval path | Only after separate live-test authorization: owner explicitly approves a synthetic proposal from an active device; exactly one task mutation, sync event, and audit outcome appear. |
| Device and sync behavior | Revoked devices cannot approve; PWA, Windows, and Android retain normal login, offline CRUD, reconnect, and cross-device convergence. |
| Privacy | Audit metadata contains no access/refresh tokens, JWTs, or raw proposal payloads. |
| Revocation / kill switch | Disable the exact write-client grant, verify new proposal creation is denied, and reject any remaining pending proposals from that client in the owner UI. Verify the audit trail. |
| Regression | Existing read-only MCP and owner app workflows continue to pass after deployment. |

### Important kill-switch semantics

The Phase 5.9C decision function checks the direct owner session and proposal integrity/state; it does **not** re-check whether the originating OAuth write-client grant is still enabled. Therefore disabling a grant prevents new proposals, but does not by itself invalidate proposals already pending.

During emergency disablement, immediately disable the exact client grant and reject that client's outstanding pending proposals in the owner UI. Do not assume the grant toggle alone cancels pending approvals. Keep the grant disabled afterward. A future change to make revocation expire outstanding proposals atomically would require its own reviewed implementation and tests.

A positive production write test and enabling a real client grant are separate production authorization decisions. They are not authorized by this preparation document.

## 8. Rollback and incident handling

- Stop new proposal creation by disabling the exact write-client grant; verify new calls fail closed.
- Reject outstanding pending proposals from that client through the owner UI so none can later be approved accidentally.
- Keep the grant disabled and preserve audit events for investigation.
- If the PWA review screen fails, use the Pages environment/release controls to stop or revert the frontend deployment; do not delete task or sync data to repair a UI issue.
- If a database verification fails, stop subsequent deployment steps. Compare migration history and catalog state before deciding on a rollback.
- Prefer a narrow, reviewed rollback of only the new 5.9B/5.9C objects when safe and when no proposal data must be retained. Do not use `CASCADE`, edit migration history blindly, or restore an older full database as the first response.
- If proposals or audit records have been created, preserve the evidence and decide explicitly whether to retain/export it before removing the private proposal objects.
- A full restore is disaster recovery, not the routine rollback for an additive migration; it can discard legitimate writes after the recovery point.

No rollback SQL is pre-approved by this document. Review the exact dependency order and current catalog before any rollback operation.

## 9. Exit criteria

Phase 5.9E preparation is ready for review when this document is reviewed alongside PRs #39–#41. The phase is **not** complete for production until all of these are recorded:

- [ ] Parent PRs are merged in order and each downstream branch has been refreshed and revalidated.
- [ ] GitHub Pages deployment protection/order is verified.
- [ ] Current Supabase configuration and remote migration ledger are captured.
- [ ] Fresh backup, hashes, and restore rehearsal are complete with recovery limitations accepted.
- [ ] Both reviewed migrations are applied and catalog/grants are verified.
- [ ] Edge Function and PWA deployments are verified in the correct order.
- [ ] Write grants remain disabled by default; DCR remains OFF.
- [ ] Negative live acceptance, owner review boundary, and normal app regression tests pass.
- [ ] Any positive live write acceptance has its own explicit authorization and synthetic test record.
- [ ] Disable/reject-pending kill-switch behavior is demonstrated and documented.

**Release boundary:** this phase does not authorize merging PRs, hosted migrations, Edge Function deployment, GitHub Pages release, OAuth setting changes, grant insertion/enabling, or real task writes. Each production action requires explicit owner approval at the time it is to be performed.
