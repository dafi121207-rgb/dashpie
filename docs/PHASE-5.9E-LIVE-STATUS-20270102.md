# Phase 5.9E — Live status snapshot (2027-01-02)

**Purpose:** record the observed repository, encrypted-backup, and production-readiness state after PRs #63 and #64. This is a time-bounded, read-only status record; it does not authorize production changes.

## 1. Repository and main-branch verification

- Repository: `dafi121207-rgb/dashpie`.
- PR #63 (authenticated encrypted-backup integrity) is merged.
- PR #64 (this status record) is merged as commit `be9265b0d4b3eb6abaecc10d1d01898b450d52b3`.
- Main-branch CI, Android, Windows, and GitHub Pages workflows for commit `8d98cb2deb165f5960fc0948acd513d18d648120` completed successfully:
  - CI: [run 53204129673](https://github.com/dafi121207-rgb/dashpie/actions/runs/53204129673)
  - Android Build: [run 53204129682](https://github.com/dafi121207-rgb/dashpie/actions/runs/53204129682)
  - Windows Desktop Build: [run 53204129781](https://github.com/dafi121207-rgb/dashpie/actions/runs/53204129781)
  - GitHub Pages: [run 53204129672](https://github.com/dafi121207-rgb/dashpie/actions/runs/53204129672)
- The Pages run completed both build and deploy; its deployment log records `preview: false`, `Reported success!`, and `https://dafi121207-rgb.github.io/dashpie/`.
- No GitHub Release or version tag was present at the time of this snapshot. No release tag was created.

## 2. Encrypted production backup

PR #63 hardened the manual backup workflow:

- SQL exports: roles, schema, data, and `supabase_migrations` schema/data.
- Encrypted archive: AES-256-CBC with PBKDF2 (600,000 iterations).
- Integrity: HMAC-SHA256 sidecar verified before upload, plus SHA-256 sidecar.
- Manifest records included and excluded recovery material.
- Artifact retention: 7 days.

### New hardened backup — generated successfully

- Workflow run: [53211765801](https://github.com/dafi121207-rgb/dashpie/actions/runs/53211765801).
- Artifact: [dashpie-production-backup-53211765801](https://github.com/dafi121207-rgb/dashpie/actions/runs/53211765801/artifacts/18430381771).
- Artifact ID: `18430381771`; size: 43,932 bytes.
- Artifact expiry: 2027-01-08 22:50:11 WIB.
- Workflow completed successfully. Logs confirm all five SQL dump files and the manifest were created; HMAC-SHA256 was created and verified; all three expected files were uploaded:
  - `dashpie-production-backup.tar.gz.enc`
  - `dashpie-production-backup.tar.gz.enc.hmac`
  - `dashpie-production-backup.tar.gz.enc.sha256`
- The owner had previously confirmed downloading the earlier legacy artifact from run [53160000659](https://github.com/dafi121207-rgb/dashpie/actions/runs/53160000659). That earlier artifact does not contain the HMAC sidecar or separate migration-history exports.
- Download of the new hardened artifact has **not yet been confirmed**. The owner should download the artifact ZIP and retain all three files together, with the passphrase stored separately.

The encrypted SQL archive is not a full Supabase project backup. It excludes Storage object bytes and bucket configuration, Auth/provider/project settings, Vault contents, Edge Function source/secrets/runtime settings, and GitHub repository/environment secrets/settings.

A compatible isolated restore rehearsal remains outstanding. A successful backup workflow or HMAC check alone is not proof of recoverability.

## 3. Supabase production snapshot

Read-only checks on 2027-01-02 observed:

- Project `dashpie` (`dbqobifiivrnumycfgqo`) is `ACTIVE_HEALTHY`, PostgreSQL 17.12.
- Remote migration ledger contains ten migrations. Latest: `20261231073247` (`dashpie_oauth_readonly_allowlist`).
- Phase 5.9B migration `20261231120000_dashpie_mcp_task_proposals.sql` is absent from the remote ledger.
- Phase 5.9C migration `20270101090000_dashpie_task_proposal_review.sql` is absent from the remote ledger.
- Edge Function `dashpie-mcp` is ACTIVE v2 and exposes the six previously deployed read-only tools. No 5.9B proposal tools are deployed.
- The frontend proposal modal handles the missing-RPC/schema-cache response with the explicit “Backend proposal belum diaktifkan” state.
- OAuth Server and Dynamic Client Registration were not verified through available live control-plane access. Do not infer their current settings from historical documentation.

No hosted migration, Edge Function deployment, OAuth/DCR setting change, write-grant change, or positive production task write was performed during the audit.

## 4. Current Supabase findings

The latest completed Supabase issue checks reported:

- **Warning:** Leaked Password Protection is disabled.
- **Warning:** multiple permissive authenticated SELECT policies on `public.notes`, `public.projects`, and `public.tasks`. This is a performance/policy-composition warning, not by itself evidence that RLS is bypassed.
- **Informational:** two private tables have RLS enabled without client-facing policies (`private.dashpie_oauth_readonly_clients` and `private.dashpie_owner_config`).
- **Informational:** one unindexed foreign key and seven unused-index findings.

Do not make unrelated production policy or Auth-setting changes as part of the proposal rollout. Any policy consolidation needs its own migration, local regression suite, and separate production authorization.

## 5. Remaining release gates

### Phase 5.9E — controlled production deployment

- [x] PR dependency order and repository implementation reviewed.
- [x] Main-branch CI, Android, Windows, and Pages deployment verified.
- [x] Supabase project, migration ledger, Edge Function version, and issue findings rechecked read-only.
- [x] Hardened encrypted backup generated; HMAC verification succeeded and three-file artifact uploaded.
- [ ] Owner downloads the new hardened backup artifact and stores all three files safely.
- [ ] Complete a compatible isolated restore rehearsal and document uncovered services.
- [ ] Verify GitHub `github-pages` environment protection settings.
- [ ] Verify current OAuth Server and DCR settings directly in Supabase control-plane settings.
- [ ] Obtain explicit production authorization before applying the exact 5.9B and 5.9C migrations.
- [ ] Verify schema, grants, RLS/FORCE RLS, and default-empty/disabled write grant after any separately authorized migration.
- [ ] Obtain separate authorization before deploying the proposal-enabled Edge Function.
- [ ] Run the negative/default-deny and owner-session acceptance matrix after the required backend is deployed.
- [ ] A positive live task-write test, temporary grant enablement, or production task write requires its own explicit authorization and a synthetic record.

### Phase 6 — public release

- [ ] Owner explicitly approves the exact version tag to publish.
- [ ] Run the tag-triggered signed Android / unsigned Windows release workflow.
- [ ] Verify release assets and `SHA256SUMS.txt`.
- [ ] Complete installer artifact verification. Windows EXE remains unsigned and may trigger SmartScreen's unknown-publisher warning.

## 6. Explicit production safety boundary

A green GitHub Actions build, successful GitHub Pages deployment, generated backup, or merged PR is not authorization to mutate hosted production state.

Keep these controls unchanged until their separate approval gates are passed:

- OAuth Server / Dynamic Client Registration settings.
- Read-only and write-client allowlists.
- Proposal migrations and proposal Edge Function deployment.
- Positive production task-write tests.
- Release tags and public releases.

Supersede this snapshot with a new dated record after the owner downloads the hardened artifact and a restore rehearsal is completed.
