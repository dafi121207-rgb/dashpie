# Phase 5.9E — Deployment readiness and live-acceptance preflight

**Status:** preparation-only. This document and its review PR do not deploy code, apply hosted migrations, change OAuth settings, create/enable a write grant, or mutate production data.  
**Snapshot date:** 2027-01-01 (Asia/Jakarta). Recheck every live/control-plane item immediately before a separately authorized rollout.

## 1. Verified repository and CI state

The release work is stacked and must be accepted in dependency order:

| PR | Phase | Current state | Head commit | CI result |
| --- | --- | --- | --- | --- |
| [#39](https://github.com/dafi121207-rgb/dashpie/pull/39) | 5.9B — pending task proposals | Merged into `main` | `88b5f26aea55` | 5/5 workflows successful |
| [#40](https://github.com/dafi121207-rgb/dashpie/pull/40) | 5.9C — in-app owner review | Merged into `main` | `8c3c7a154c46` | 4/4 workflows successful |
| [#41](https://github.com/dafi121207-rgb/dashpie/pull/41) | 5.9D — security/concurrency acceptance | Merged into `main` | `8a231f9ef141` | 4/4 workflows successful |
The successful workflow sets cover the PWA typecheck/tests/build, fresh local Supabase migration replay and SQL acceptance, Android debug APK build, and Windows installer build/smoke workflow. On the current PR #41 head, the database job ran the security acceptance SQL and three-session concurrency test successfully; the race returned one applied decision and one idempotent duplicate, with exactly one task, sync event, and approval audit event. PR #39 also ran the MCP Edge Function checks.

These are CI results for the listed commits, not proof of a current production deployment or physical-device live acceptance. Re-fetch PR heads and workflow conclusions before any merge; a newer commit invalidates this snapshot.

Dependency order is **#39 → #40 → #41 → #42**. PR #39 and #40 are already merged into `main`; PR #41 is ready for review and remains unmerged; PR #42 remains a separate draft documentation PR based on PR #41. Do not merge PR #42 before PR #41 is accepted and its base is refreshed. CI success is not production/live-device acceptance.

## 2. Deployment surfaces and automatic behavior

### GitHub Pages (PWA)

`.github/workflows/pages.yml` is triggered by **every push to `main`** and contains both a build job and a GitHub Pages deployment job.

**Observed deployment after PR #40:** the squash-merge commit `6247a41e0179c469062fb91384e45fba27604590` triggered [Actions run #47](https://github.com/dafi121207-rgb/dashpie/actions/runs/53102030262). Its build and deploy jobs both succeeded. The deploy log explicitly records `preview: false`, reports the Pages deployment successful, and sets the environment URL to [https://dafi121207-rgb.github.io/dashpie/](https://dafi121207-rgb.github.io/dashpie/). This was a real Pages deployment, not only a build artifact or preview.

The deployment job uses the GitHub environment named `github-pages`. The integration cannot inspect environment protection settings directly. Run #47 completed without a visible approval wait, so a required-reviewer gate has **not been demonstrated** and must not be assumed.

Before any future merge/push to `main`:

- [ ] Inspect GitHub repository Settings → Environments → `github-pages`.
- [ ] Confirm a required-reviewer / deployment approval gate exists. If not, establish a reliable manual release gate before further production-facing changes.
- [ ] Confirm the deployed frontend's required RPCs exist in the hosted Supabase schema. The Pages workflow does not apply database migrations.
- [ ] Perform an authenticated smoke test of the deployed PWA and verify proposal-review UI behavior only after the hosted schema state is known.

**Important ordering risk:** PR #40 introduced the PWA proposal-review UI and Phase 5.9C RPC migration, and its merge triggered the successful Pages deployment above. No hosted Supabase migration was run by that Pages workflow. The last dated production addendum (2026-12-31) said the 5.9B/5.9C proposal migrations were not deployed, but that record is historical—not a live migration-ledger query for 2027-01-01. Therefore the current hosted database state remains unverified. Do not assume the newly deployed proposal-review UI can complete its RPC calls until the remote migration ledger and catalog are checked and the required migration is separately authorized.

### Supabase database and Edge Function

- `.github/workflows/supabase-db.yml` rebuilds a disposable local Supabase/Postgres database, replays migrations, and runs SQL acceptance tests. It does not apply migrations to the hosted project.
- `.github/workflows/supabase-mcp.yml` runs the credential-free production endpoint preflight plus Deno format/guard/type checks. It does not deploy the Edge Function.
- No automatic hosted database migration or Edge Function deployment is declared in these workflows. Those actions must remain deliberate, separately reviewed operations.

Do not treat a green workflow as a production deployment.

## 3. Live production state — checked 2027-01-01

The Supabase MCP read-only project lookup and catalog checks returned the following current state:

- Project `dashpie` (`dbqobifiivrnumycfgqo`) is `ACTIVE_HEALTHY`, running PostgreSQL 17.12.
- The remote migration ledger contains ten entries. Its latest version is `20261231073247` (`dashpie_oauth_readonly_allowlist`).
- The Phase 5.9B migration `20261231120000_dashpie_mcp_task_proposals.sql` and Phase 5.9C migration `20270101090000_dashpie_task_proposal_review.sql` are **not present** in the remote migration ledger.
- Read-only catalog checks confirmed both `private.dashpie_oauth_write_clients` and `private.dashpie_task_proposals` do **not** exist. The expected proposal create/list/decision RPCs also do **not** exist.
- Edge Function `dashpie-mcp` is ACTIVE v2. Its deployed source registers only six tools: `dashpie_status`, `dashpie_workspace_summary`, `dashpie_list_projects`, `dashpie_list_tasks`, `dashpie_list_notes`, and `dashpie_list_deadlines`. It contains no 5.9B proposal-create tool.
- OAuth Server / DCR state was **not** queried live in this check. The last dated repository addendum (2026-12-31) records OAuth Server ON and DCR OFF; verify both directly in Supabase before rollout rather than treating that record as current.

### Current split-deployment risk

PR #40 merged and its Pages workflow deployed the PWA UI successfully (run #47; see Section 2). The live Supabase project, however, does not yet have the 5.9B/5.9C tables or RPCs, and the live Edge Function is still the read-only v2 source. Therefore the proposal-review UI is deployed ahead of its required backend schema. Any UI action that invokes the new proposal RPCs is expected to fail until the exact reviewed migrations are applied. The frontend service calls `dashpie_list_task_proposals` and `dashpie_decide_task_proposal`; the modal catches load/decision errors and renders them as an alert. The client service itself does not write to `public.tasks`; an approval can only proceed through the missing server RPC. This is a verified schema gap, not a verified end-to-end production failure; the live UI action itself has not been exercised.

No hosted migration, Edge Function deployment, write-grant change, or production task write was performed during this read-only verification.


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

1. Revalidate current PR head SHAs, successful checks, review threads, and mergeability. PR #39 and #40 are already merged; PR #41 is merged into `main` as `8a231f9ef141`; its 4/4 workflows succeeded on head `da1b82a8c6fc`. PR #42 remains Draft and documentation-only.
2. Review and merge PR #41 only after separate owner approval. Its merge will trigger another push-to-main Pages run; the Phase 5.9C UI is already deployed from PR #40, so verify the repeated deployment does not introduce unrelated changes. After #41 is merged, retarget/rebase PR #42 to the resulting `main`, preserve its two-file documentation-only diff, and revalidate it.
3. The PWA is already deployed at [https://dafi121207-rgb.github.io/dashpie/](https://dafi121207-rgb.github.io/dashpie/) from Pages run #47. Verify the `github-pages` environment's required reviewers directly. Run #47 completed without a visible approval wait, so do not assume a deployment approval gate exists. Establish a reliable gate before future production-facing pushes to `main`.
4. Complete the fresh encrypted backup, full backup inventory, and isolated restore rehearsal described in Section 5. Accept any remaining recovery gaps explicitly before hosted DDL.
5. Obtain separate explicit production-apply authorization, then apply the exact 5.9B and 5.9C migrations in timestamp order through the approved Supabase release procedure. Verify the remote migration ledger and inspect the catalog/grants after each migration.
6. Verify that `private.dashpie_oauth_write_clients` contains **zero enabled clients**. Keep the separate MCP write grant disabled. Do not add or enable a client as part of deployment.
7. Obtain separate deployment authorization, then deploy the reviewed `dashpie-mcp` Edge Function source only after its database dependencies are present. Verify the deployed version and tool list. Preserve the current OAuth Server state; re-verify DCR is OFF. Do not rotate JWT keys or change unrelated Auth settings.
8. The PWA proposal-review UI is already deployed. After the migration and Edge Function rollout, perform an authenticated smoke test to verify that the UI can list proposals, owner decisions use the canonical sync path, and failures remain fail-closed. Do not enable a write grant for this negative-by-default check.
9. Run the negative-by-default live acceptance in Section 7. A positive write test with a temporary enabled client is a separate, explicit authorization and is not included in this preflight.

Do not apply the migrations or deploy the Edge Function as part of a PR merge. These are separate production operations requiring their own explicit approval. Never treat green CI as evidence of a hosted schema change or successful proposal write.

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
