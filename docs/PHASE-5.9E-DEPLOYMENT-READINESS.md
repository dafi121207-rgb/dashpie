# Phase 5.9E — Deployment readiness and live-acceptance preflight

**Status:** preparation-only. This document and its review PR do not deploy code, apply hosted migrations, change OAuth settings, create/enable a write grant, or mutate production data.  
**Snapshot date:** 2027-01-01 (Asia/Jakarta). Recheck every live/control-plane item immediately before a separately authorized rollout.

> **Historical snapshot notice:** The analysis below was written before the 2027-01-02 production deployment of PR #75. Statements below that say MCP is v2/read-only, project-write migrations are absent, or production deployment is unauthorized describe the earlier snapshot only. The superseding live state is recorded at the end of this document.

## 1. Verified repository and CI state

The release work is stacked and must be accepted in dependency order:

| PR | Phase | Current state | Head commit | CI result |
| --- | --- | --- | --- | --- |
| [#39](https://github.com/dafi121207-rgb/dashpie/pull/39) | 5.9B — pending task proposals | Merged into `main` | `88b5f26aea55` | 5/5 workflows successful |
| [#40](https://github.com/dafi121207-rgb/dashpie/pull/40) | 5.9C — in-app owner review | Merged into `main` | `8c3c7a154c46` | 4/4 workflows successful |
| [#41](https://github.com/dafi121207-rgb/dashpie/pull/41) | 5.9D — security/concurrency acceptance | Merged into `main` | `da1b82a8c6fc` | 4/4 workflows successful on PR head |
| [#42](https://github.com/dafi121207-rgb/dashpie/pull/42) | 5.9E — deployment readiness preflight | Merged into `main` | `09d54ce12f8e` | 3/3 workflows successful on PR head |
The successful workflow sets cover the PWA typecheck/tests/build, fresh local Supabase migration replay and SQL acceptance, Android debug APK build, and Windows installer build/smoke workflow. On the current PR #41 head, the database job ran the security acceptance SQL and three-session concurrency test successfully; the race returned one applied decision and one idempotent duplicate, with exactly one task, sync event, and approval audit event. PR #39 also ran the MCP Edge Function checks.

These are CI results for the listed commits, not proof of physical-device live acceptance or hosted database changes. PRs #39, #40, and #41 are merged into `main` in dependency order. PR #41's squash-merge commit is `8a231f9ef1415c517a7e93b24a028b628378d707`.

The merge push triggered five additional `main` workflows: CI #181, Supabase Database Baseline #66, GitHub Pages #48, Windows Desktop Build #109, and Android Build #107. All five completed successfully. Pages #48 included both successful `build` and `deploy` jobs. These workflow results validate the merged source/build pipeline; they do not apply hosted migrations or deploy the Supabase Edge Function.

PR #42 was squash-merged into `main` as `1e6bec161517ab93a96124e47fa98824dc7aaf76`. Its documentation-only merge closes the repository review item; it does not authorize any production operation.

## 2. Deployment surfaces and automatic behavior

### GitHub Pages (PWA)

`.github/workflows/pages.yml` is triggered by **every push to `main`** and contains both a build job and a GitHub Pages deployment job.

**Observed deployment after PR #40:** the squash-merge commit `6247a41e0179c469062fb91384e45fba27604590` triggered [Actions run #47](https://github.com/dafi121207-rgb/dashpie/actions/runs/53102030262). Its build and deploy jobs both succeeded. The deploy log explicitly records `preview: false`, reports the Pages deployment successful, and sets the environment URL to [https://dafi121207-rgb.github.io/dashpie/](https://dafi121207-rgb.github.io/dashpie/). This was a real Pages deployment, not only a build artifact or preview.

**Latest deployment after PR #41:** the squash-merge commit `8a231f9ef1415c517a7e93b24a028b628378d707` triggered [Actions run #48](https://github.com/dafi121207-rgb/dashpie/actions/runs/53104498997) on 2027-01-01. Both `build` and `deploy` jobs completed successfully. The deploy log records `preview: false`, reports `Reported success!`, and evaluates the environment URL as [https://dafi121207-rgb.github.io/dashpie/](https://dafi121207-rgb.github.io/dashpie/). This confirms another real Pages deployment after the 5.9D merge.

The deployment job uses the GitHub environment named `github-pages`. The integration cannot inspect environment protection settings directly. Run #47 completed without a visible approval wait, so a required-reviewer gate has **not been demonstrated** and must not be assumed.

Before any future merge/push to `main`:

- [ ] Inspect GitHub repository Settings → Environments → `github-pages`.
- [ ] Confirm a required-reviewer / deployment approval gate exists. If not, establish a reliable manual release gate before further production-facing changes.
- [ ] Confirm the deployed frontend's required RPCs exist in the hosted Supabase schema. The Pages workflow does not apply database migrations.
- [ ] Perform an authenticated smoke test of the deployed PWA and verify proposal-review UI behavior only after the hosted schema state is known.

**Important ordering risk:** PR #40 introduced the PWA proposal-review UI and Phase 5.9C RPC migration, and its merge triggered the first deployment above. PR #41 then triggered the latest successful Pages deployment. Neither Pages workflow applies hosted Supabase migrations. The live read-only migration-ledger and catalog checks in Section 3 were performed on 2027-01-01 and confirm the 5.9B/5.9C migrations, proposal tables, and proposal RPCs are absent. The deployed proposal-review UI is therefore ahead of its required backend schema; do not treat Pages success as proof that those RPC calls work.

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

The implementation prerequisites PRs #39–#41 have already been merged into `main`. The remaining preparation and production rollout steps are still gated:

1. PRs #39–#42 are merged into `main` in dependency order. PR #42's squash-merge commit is `1e6bec161517ab93a96124e47fa98824dc7aaf76`; it changes documentation only. Recheck current workflow and deployment state before further release work.
2. The Phase 5.9E documentation review item is closed. Its merge does not authorize hosted migrations, Edge Function deployment, OAuth changes, grant activation, or production task writes.
3. The PWA is already deployed at [https://dafi121207-rgb.github.io/dashpie/](https://dafi121207-rgb.github.io/dashpie/) from Pages run #48. Verify the `github-pages` environment's required reviewers directly in repository Settings → Environments → `github-pages`. Run #48 completed without a visible approval wait, so a required-reviewer gate has not been demonstrated. The integration cannot inspect that setting with its current repository permissions.
4. Complete a fresh encrypted, off-repository backup and inventory the recovery material not included in the previous PostgreSQL dump. Perform an isolated restore rehearsal and explicitly accept any remaining recovery gaps before hosted DDL.
5. Recheck the actual Supabase project plan, remote migration ledger, catalog, OAuth Server setting, DCR setting, and current deployed Edge Function immediately before rollout. The verified snapshot in Section 3 records the 5.9B/5.9C schema as absent and `dashpie-mcp` as read-only v2; OAuth Server/DCR were not queried live in that check.
6. Obtain a separate explicit production-apply authorization. Only then may the exact reviewed 5.9B and 5.9C migrations be applied in timestamp order through the approved Supabase release procedure. Verify the remote ledger, catalog, ownership, RLS/FORCE RLS, and grants afterward.
7. Keep the write-client grant empty/disabled. Verify zero enabled rows. Do not seed or enable a real write client as part of deployment.
8. Obtain separate Edge Function deployment authorization after its database dependencies exist. Deploy only the reviewed source and verify the deployed version/tool list. Preserve current OAuth configuration; do not alter OAuth Server, DCR, signing keys, or unrelated Auth settings without separate approval.
9. After the hosted schema and Edge Function are correctly deployed, run authenticated negative-by-default smoke tests. A positive production task-write test or temporary enabled grant requires a separate explicit authorization and synthetic test record.

Do not apply migrations or deploy the Edge Function as part of a PR merge. Production operations are separate actions requiring their own explicit approval. Never treat green CI or a Pages deployment as evidence of a hosted schema change or successful proposal write.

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

- [x] Implementation PRs #39–#41 and the Phase 5.9E documentation PR #42 are merged into `main` in dependency order.
- [ ] GitHub Pages deployment protection/order is verified.
- [ ] Current Supabase configuration and remote migration ledger are captured.
- [ ] Fresh backup, hashes, and restore rehearsal are complete with recovery limitations accepted.
- [ ] Both reviewed migrations are applied and catalog/grants are verified.
- [ ] Edge Function and PWA deployments are verified in the correct order.
- [ ] Write grants remain empty/disabled by default; OAuth Server and DCR are re-verified directly and their approved settings are preserved.
- [ ] Negative live acceptance, owner review boundary, and normal app regression tests pass.
- [ ] Any positive live write acceptance has its own explicit authorization and synthetic test record.
- [ ] Disable/reject-pending kill-switch behavior is demonstrated and documented.

**Release boundary:** this phase does not authorize merging PRs, hosted migrations, Edge Function deployment, GitHub Pages release, OAuth setting changes, grant insertion/enabling, or real task writes. Each production action requires explicit owner approval at the time it is to be performed.

## 10. Read-only follow-up audit — 2027-01-01

A further read-only audit was performed after PR #53 was merged. No production data, schema, OAuth settings, Edge Functions, or grants were changed.

- Supabase project remains `ACTIVE_HEALTHY`, PostgreSQL 17.12.
- The remote migration ledger still contains ten migrations; latest is `20261231073247` (`dashpie_oauth_readonly_allowlist`). The 5.9B and 5.9C proposal migrations remain absent.
- The live table catalog contains neither `private.dashpie_oauth_write_clients` nor `private.dashpie_task_proposals`.
- A direct `pg_proc` catalog query returned no functions named `dashpie_create_task_proposal`, `dashpie_list_task_proposals`, or `dashpie_decide_task_proposal`.
- Edge Function `dashpie-mcp` remains ACTIVE v2. Its deployed source registers the six existing read-only tools only; no proposal tools are deployed.
- Supabase security/performance/health checks completed. Warnings remain for leaked-password protection being disabled and multiple permissive authenticated SELECT policies on `public.notes`, `public.projects`, and `public.tasks`. Informational findings include RLS-enabled private tables without policies and an unindexed owner-config foreign key. These findings are recorded for review; no policy, index, or Auth setting was changed.
- OAuth Server / Dynamic Client Registration settings and GitHub Pages environment protection could not be verified through the available read-only connector permissions. They remain explicit manual pre-rollout checks, not assumed-safe settings.
- The previous PostgreSQL dump and isolated restore rehearsal are not repeated here. They remain insufficient to prove recovery of Auth/provider configuration, Storage object bytes, Vault, or Edge Function secrets/settings.

### Follow-up disposition

The read-only backend remains intentionally unactivated for task proposals. The next safe work is repository/CI and documentation validation. Do not apply the missing migrations, deploy a new Edge Function, alter OAuth/DCR, enable a grant, or perform a positive production write without the separate approvals described above.


## 11. Owner-confirmed Windows and cross-device acceptance — 2027-01-01

The owner confirmed the remaining physical Windows application acceptance items are complete: tray behavior, successful Windows test notification, offline operation and reconnect, autostart behavior, and Supabase synchronization. The owner also confirmed that changes synchronized between the Windows desktop app and the Android app, including recovery to the synced state after reconnect. These checks close the physical Windows application acceptance item in Phase 3; they do not establish a tagged-release artifact checksum or signed-installer acceptance.

PR #57 (`a7f6166a3912ad3eda51a0f4ed305301a86cd36d`) was merged after its CI, Android Build, and Windows Desktop Build checks all succeeded. It improves dropdown/mobile presentation and makes the missing MCP proposal backend state explicit in the UI. It does not add hosted proposal RPCs or change production Supabase state.

The remaining Phase 5.9E work is the production-readiness gate described above: fresh full-scope backup/recovery inventory, direct control-plane verification, exact migration replay/catalog review, and separately authorized hosted migration/Edge Function rollout. No production action is implied by this acceptance record.


## 12. Read-only production recheck — 2027-01-01

A fresh read-only check was performed after PR #57 was merged. Project `dbqobifiivrnumycfgqo` reported `ACTIVE_HEALTHY` on PostgreSQL 17.12. The remote migration ledger still contains ten entries and ends at `20261231073247` (`dashpie_oauth_readonly_allowlist`). The live table listing still contains neither `private.dashpie_oauth_write_clients` nor `private.dashpie_task_proposals`; the only private Dashpie tables returned were `private.dashpie_owner_config` and `private.dashpie_oauth_readonly_clients`. The deployed `dashpie-mcp` Edge Function remains ACTIVE v2. This confirms that the 5.9B/5.9C proposal backend is still absent from production and that PR #57's frontend error-state correction does not activate it.

This check was read-only. No SQL, migration, grant, OAuth/DCR setting, Edge Function, secret, or production workspace data was changed. The exact reviewed migrations remain local repository candidates only until the recovery, control-plane, and explicit production-authorization gates are satisfied.


## 13. Owner-assisted deployment and production recheck — 2027-01-01

The owner inspected the GitHub repository environment settings for `github-pages`. The visible protection configuration has **Required reviewers disabled**, **Wait timer disabled**, no custom protection rule configured, and **Allow administrators to bypass configured protection rules enabled**. Deployment branches/tags are restricted to the `main` branch (one branch allowed, zero tags). Therefore Pages deployment is branch-restricted but does not have a GitHub environment approval gate. No settings were changed during the inspection.

The owner inspected the Actions repository-secret names. The following Android signing secret names are present: `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD`, `ANDROID_KEYSTORE_BASE64`, and `ANDROID_KEYSTORE_PASSWORD`. The `github-pages` environment reports no environment-specific secrets. Secret values were not opened or copied; presence of names does not validate their contents or prove that a tagged signing workflow will succeed.

After PR #59 was merged, the local checkout was fast-forwarded to `cd5518a31481c53d61468874e391fc1a0f6a934e`. The owner verified that local `main` and `origin/main` point to that commit. CI #224, Android Build #150, Windows Desktop Build #152, and GitHub Pages #66 completed successfully. These checks validate the source/build/deployment workflow, not the release signing secrets or hosted Supabase proposal backend.

A fresh read-only Supabase check reconfirmed project `dbqobifiivrnumycfgqo` as `ACTIVE_HEALTHY` on PostgreSQL 17.12. The migration ledger still contains ten migrations and ends at `20261231073247`. `dashpie-mcp` remains ACTIVE v2 and its deployed source exposes only the six existing read-only tools. The Supabase project has no development branches at the time of this check. Creating a Supabase development branch can incur additional compute charges, so no branch was created. No hosted migration, Edge Function deployment, OAuth/DCR change, write-grant change, or production task write was performed.

### Updated disposition

- [x] Inspect `github-pages` deployment protection settings; result: no required-reviewer gate, main-only deployment restriction.
- [x] Confirm Android signing secret names are present without exposing values.
- [x] Reconfirm the current production migration ledger and deployed read-only Edge Function.
- [ ] Validate Android signing secret contents through a separately approved tagged release rehearsal; do not expose secret values.
- [ ] Complete a fresh encrypted off-repository full-scope backup, inventory uncovered recovery material, and perform an isolated restore rehearsal.
- [ ] Decide whether to configure a required-reviewer gate for `github-pages`; this is an owner-controlled repository setting and was not changed during this preflight.
- [ ] Rehearse migrations against a disposable database. A hosted Supabase development branch was not created because it can incur charges; use a local Supabase replay or obtain explicit cost approval before creating a hosted branch.
- [ ] Verify OAuth Server and Dynamic Client Registration directly in the Supabase control plane.

The production rollout remains blocked on backup/recovery evidence, exact disposable-database replay and catalog review, direct OAuth/DCR verification, and separate explicit authorization for each hosted production operation. This addendum is documentation-only and does not authorize or perform any deployment.


## 14. Encrypted backup pipeline hardening — 2027-01-01

A review of the first successful encrypted-backup run (`53160000659`) identified three limitations in that artifact format: AES-256-CBC had only an unkeyed SHA-256 sidecar (no keyed ciphertext-authentication tag), the dump omitted the `supabase_migrations` schema/history, and the artifact retention was one day.

The follow-up hardening change in this PR:

- Retains OpenSSL AES-256-CBC with PBKDF2 (600,000 iterations), and adds encrypt-then-MAC HMAC-SHA256 using an independently derived, domain-separated key. The workflow verifies the HMAC on the runner before upload. A checksum remains available for transfer-corruption checks.
- Exports `supabase_migrations` schema and data separately, alongside roles, schema, and application data.
- Stores a manifest inside the encrypted archive that records the tool version, capture time, included files, and explicitly excluded recovery material.
- Retains the encrypted artifact and its checksum/HMAC sidecars for seven days instead of one day.
- Adds standard-library tests for successful verification, wrong passphrases, tampered ciphertext, and invalid OpenSSL file headers.

The previously generated artifact from run `53160000659` is still the earlier format: encrypted AES-CBC plus an unkeyed SHA-256 checksum, without migration-history exports or HMAC. It remains useful as an encrypted fallback until its expiry, but it must not be described as the final hardened backup. After this PR is accepted, dispatch the updated backup workflow and download all three artifacts (`.enc`, `.enc.hmac`, and `.enc.sha256`) before relying on it.

**Scope limitation remains:** neither the old nor the updated SQL archive contains Storage object bytes, Supabase Auth/provider settings, Vault contents, Edge Function source/secrets/runtime settings, or GitHub secrets/settings. Keep those recovery surfaces inventoried and protected separately. This workflow change does not deploy hosted migrations, change OAuth/DCR, enable a write grant, or mutate workspace data.


## 15. Current status reconciliation — 2027-01-02

This addendum supersedes older operational snapshots where they conflict with the dated facts below. It does not authorize production changes.

### Repository and backup pipeline

- PR #67 merged as `970db3e36ba906c10faa8280efbe4695dd8dacdc`, fixing SHA-256 verification so it compares the downloaded encrypted file bytes rather than relying on a runner-specific absolute path in the sidecar.
- PR #68 merged as `18ebe1b2142a6886e4de1f5c542d0d9685a006d4`, fixing the isolated restore workflow's database target, preserving pre-seeded Supabase roles, and setting `session_replication_role=replica` for each data-load process via `PGOPTIONS`.
- After PR #68 merged, main-branch CI, Android Build, Windows Desktop Build, and GitHub Pages build/deploy all passed: runs `53248797923`, `53248797949`, `53248797981`, and `53248797900`.
- The hardened encrypted backup is run `53211765801`; it contains roles, application schema/data, migration-history schema/data, a manifest, an HMAC-SHA256 sidecar, and a SHA-256 sidecar. The owner confirmed downloading the artifact. GitHub's seven-day artifact retention expires at `2027-01-08T22:50:11Z`.
- Scope remains limited to PostgreSQL logical backup material. It is not a full Supabase project backup: Storage object bytes/bucket configuration, Auth provider/project settings, Vault contents, Edge Function source/secrets/runtime settings, and GitHub settings/secrets are excluded.

### Restore rehearsal disposition

The portable-checksum attempt (run `53246882493`) passed artifact download, SHA-256/HMAC verification, decryption, archive inventory validation, local Supabase startup, and cleanup, but failed during SQL restore. After PR #68 merged, a further workflow-dispatch attempt (run [53250249402](https://github.com/dafi121207-rgb/dashpie/actions/runs/53250249402)) again passed download, integrity checks, decryption, archive validation, and local Supabase startup, then failed during **restore application schema** with the sanitized failure class **database object already exists**. No application data was reported or uploaded. PR #68's normal CI passed, but it did not establish restore compatibility.

The owner explicitly chose to stop further restore rehearsal attempts for the current application-release path to avoid repeated time spent on a non-essential gate. Treat the rehearsal as **deferred / not passed**. Do not automatically re-run it as routine release work. Reopen it only before a future production database change that relies on this recovery evidence, or when the owner explicitly asks to resume recovery validation.

This deferral does not establish that the backup can be restored. The SQL backup integrity checks and successful decryption are useful evidence, but they are not a successful restore. The recovery gate remains open for production DDL, proposal backend activation, and any operation that materially increases production recovery risk.

### Latest read-only production recheck

As of 2027-01-02:

- Supabase project `dbqobifiivrnumycfgqo` is `ACTIVE_HEALTHY`, PostgreSQL 17.12.
- The remote migration ledger has ten entries; latest is `20261231073247` (`dashpie_oauth_readonly_allowlist`).
- Read-only catalog verification found zero of the Phase 5.9B/5.9C proposal tables and zero of the expected proposal RPCs.
- Edge Function `dashpie-mcp` remains ACTIVE v2, with the six documented read-only tools only.
- No hosted migration, Edge Function deployment, OAuth/DCR setting change, write-grant change, or positive production task write was performed.

### Disposition

- Phase 6 application builds and Pages deployment are green on the current main commit.
- Public installer release remains gated by explicit approval of the exact version tag and tagged-release artifact verification (see `docs/PHASE-6-RELEASES.md`).
- Phase 5.9B/5.9C remain unactivated in production. Keep the write-client grant disabled/empty.
- Do not treat the deferred restore rehearsal as completed. Keep all production rollout gates and separate approval requirements intact.


## Superseding live deployment and acceptance addendum — 2027-01-02

The 2027-01-01 preparation-only snapshot above is retained as historical evidence. It is no longer the current production-state description.

### Approved changes since the snapshot

- PR [#75](https://github.com/dafi121207-rgb/dashpie/pull/75) was squash-merged to `main` at `1bc0b02126dc1e822e17bff716d354dedf6a7db5`.
- The production migration `dashpie_mcp_project_writes` is recorded in the remote migration ledger as `20270102101604`.
- Supabase Edge Function `dashpie-mcp` is ACTIVE v4 and contains the project read/create/update and owner-reviewed project proposal tools, alongside the existing tools.
- The OpenBot OAuth client has active owner consent and MCP read/write grants. OAuth Server is ON; Dynamic Client Registration remains OFF.
- Owner-confirmed live OpenBot acceptance passed: tool refresh/discovery, `dashpie_get_project`, `dashpie_create_project`, `dashpie_update_project`, and synchronization of create/update changes to Dashpie mobile.
- PR #75's main-branch checks succeeded for Supabase MCP, CI, Pages, database baseline, Android, and Windows.
- Documentation reconciliation PR [#76](https://github.com/dafi121207-rgb/dashpie/pull/76) was merged at `afdecb3b3aa04c02d8a29af4517c81ba90932549`.

### Current live controls and remaining operational gates

- The full isolated encrypted-backup restore rehearsal remains **deferred / not passed** by owner decision. Do not automatically repeat it. Integrity and decryption checks are not a successful restore.
- Because recovery validation remains incomplete, no additional production DDL or Auth/OAuth control-plane changes are implied by this documentation update. Treat any future such change as a separate owner-approved rollout with a reviewed rollback plan.
- The connected Supabase organization is on the **Free** plan. Supabase reports leaked-password protection disabled; the current Supabase password-security documentation limits this feature to Pro and above.
- Supabase reports multiple permissive SELECT policies on `public.projects`, `public.tasks`, and `public.notes`. This is a performance lint warning, not evidence of an RLS bypass; no policy consolidation was applied.
- The critical-severity Supabase advisor query returned zero findings; no health warnings were returned.
- GitHub Pages environment protection remains unverified.
- The actual EXE and APK downloaded on the owner's device have not been compared locally with `SHA256SUMS.txt`.
- MCP Inspector's SEP-2352 issuer-stamp warning remains an Inspector-specific gap. The production-validated client is OpenBot; do not conflate the Inspector warning with the successful OpenBot acceptance.
- The temporary `MCP Project Write Test` project remains in the owner's workspace. No project-delete tool exists and no cleanup is claimed.

**Current disposition:** MCP project write is live and accepted through OpenBot. The full Dashpie deployment-readiness phase remains partially open because the backup restore gate and other operational checks have not all passed. The 2027-01-01 preparation-only language above must not be used to infer the current v4 production deployment state.
