# Phase 5.9E — Live status snapshot (2027-01-02)

**Purpose:** append a time-bounded, read-only status record after the encrypted-backup integrity hardening PR #63. This document records observed state only. It does not authorize production changes.

## 1. Repository and main-branch verification

- Repository: `dafi121207-rgb/dashpie`
- Main commit checked: `8d98cb2deb165f5960fc0948acd513d18d648120` (PR #63).
- PR #63: merged. The hardened backup implementation is present on `main`.
- Open pull requests at the time of review: none.
- Post-merge workflows for the main commit all completed successfully:
  - CI: [run 53204129673](https://github.com/dafi121207-rgb/dashpie/actions/runs/53204129673)
  - Android Build: [run 53204129682](https://github.com/dafi121207-rgb/dashpie/actions/runs/53204129682)
  - Windows Desktop Build: [run 53204129781](https://github.com/dafi121207-rgb/dashpie/actions/runs/53204129781)
  - GitHub Pages: [run 53204129672](https://github.com/dafi121207-rgb/dashpie/actions/runs/53204129672)
- The Pages run completed both `build` and `deploy`. Its deployment log records `preview: false`, `Reported success!`, and the environment URL `https://dafi121207-rgb.github.io/dashpie/`. This is a real deployment, despite the workflow's historical display name containing “preview”.
- No GitHub Release or version tag was present at the time of review. No release tag was created by this snapshot.

## 2. Encrypted production backup status

PR #63 adds authenticated ciphertext integrity to the backup workflow:

- SQL exports: roles, schema, data, and `supabase_migrations` schema/data.
- Encrypted archive: AES-256-CBC with PBKDF2 (600,000 iterations).
- Integrity: HMAC-SHA256 sidecar, verified before artifact upload, plus SHA-256 sidecar.
- Encrypted archive manifest records included and excluded recovery material.
- Artifact retention: 7 days.

The owner confirmed downloading the earlier backup artifact:

- Workflow run: [53160000659](https://github.com/dafi121207-rgb/dashpie/actions/runs/53160000659)
- Artifact: `dashpie-production-backup-53160000659`
- SHA-256: `b3ea79406bad61446b5b21eaea3110cec53082fe1d3d549c226d630171856041`
- This is the earlier backup format. It predates PR #63 and does **not** include the new HMAC sidecar or separately exported migration-history files.

At the time of this review, no successful `workflow_dispatch` run for the hardened workflow was visible. Therefore the new-format backup is **not yet evidenced as generated or downloaded**. The workflow is manual-only:

1. Open [Encrypted Supabase Production Backup](https://github.com/dafi121207-rgb/dashpie/actions/workflows/supabase-production-backup.yml).
2. Select **Run workflow**, branch `main`, then **Run workflow**.
3. Confirm the run succeeds and produces all three files:
   - `dashpie-production-backup.tar.gz.enc`
   - `dashpie-production-backup.tar.gz.enc.hmac`
   - `dashpie-production-backup.tar.gz.enc.sha256`
4. Download all three files and keep the passphrase separately from the archive.

The encrypted SQL archive is not a full Supabase project backup. It excludes Storage object bytes and bucket configuration, Auth/provider/project settings, Vault contents, Edge Function source/secrets/runtime settings, and GitHub repository/environment secrets/settings.

A restore rehearsal for the new-format archive remains outstanding. A successful backup workflow or HMAC check alone is not proof of recoverability.

## 3. Supabase production snapshot

Read-only checks on 2027-01-02 observed:

- Project `dashpie` (`dbqobifiivrnumycfgqo`) is `ACTIVE_HEALTHY`, PostgreSQL 17.12.
- Remote migration ledger contains ten migrations. Latest: `20261231073247` (`dashpie_oauth_readonly_allowlist`).
- Phase 5.9B migration `20261231120000_dashpie_mcp_task_proposals.sql` is absent from the remote ledger.
- Phase 5.9C migration `20270101090000_dashpie_task_proposal_review.sql` is absent from the remote ledger.
- Edge Function `dashpie-mcp` is ACTIVE v2 and exposes the six previously deployed read-only tools. No 5.9B proposal tools are deployed.
- The frontend's proposal modal handles the missing-RPC/schema-cache response with an explicit “Backend proposal belum diaktifkan” state. This prevents the UI from implying that unavailable proposal operations succeeded.
- OAuth Server and Dynamic Client Registration were not verified through the available live control-plane access in this check. Do not infer their present setting from historical documentation.

No hosted migration, Edge Function deployment, OAuth/DCR setting change, write-grant change, or positive production task write was performed during this audit.

## 4. Current Supabase findings

The latest completed Supabase issue checks reported:

- **Warning:** Leaked Password Protection is disabled.
- **Warning:** multiple permissive authenticated SELECT policies on `public.notes`, `public.projects`, and `public.tasks`. This is a performance/policy-composition warning; it is not by itself evidence that RLS is bypassed.
- **Informational:** two intentionally private tables have RLS enabled without client-facing policies (`private.dashpie_oauth_readonly_clients` and `private.dashpie_owner_config`).
- **Informational:** one unindexed foreign key and seven unused-index findings.

Do not make an unrelated production policy or Auth-setting change as part of the proposal rollout. Any policy consolidation needs its own migration, local regression suite, and separate production authorization.

## 5. Remaining release gates

### Phase 5.9E — controlled production deployment

- [x] PR dependency order and repository implementation reviewed.
- [x] Current post-merge CI and Pages deployment verified.
- [x] Current Supabase project, migration ledger, Edge Function version, and issue findings rechecked read-only.
- [ ] Generate and download the hardened encrypted backup (three files).
- [ ] Complete a compatible isolated restore rehearsal and document uncovered services.
- [ ] Verify GitHub `github-pages` environment protection settings.
- [ ] Verify current OAuth Server and DCR settings directly in Supabase control-plane settings.
- [ ] Obtain explicit production authorization before applying the exact 5.9B and 5.9C migrations.
- [ ] Verify schema, grants, RLS/FORCE RLS, and the default-empty/disabled write grant after any separately authorized migration.
- [ ] Obtain separate authorization before deploying the proposal-enabled Edge Function.
- [ ] Run the negative/default-deny and owner-session acceptance matrix after the required backend is deployed.
- [ ] A positive live task-write test, temporary grant enablement, or production task write requires its own explicit authorization and a synthetic record.

### Phase 6 — public release

- [ ] Owner explicitly approves the exact version tag to publish.
- [ ] Run the tag-triggered signed Android / unsigned Windows release workflow.
- [ ] Verify release assets and `SHA256SUMS.txt`.
- [ ] Complete installer artifact verification. Windows EXE remains unsigned and may trigger SmartScreen's unknown-publisher warning.

## 6. Explicit production safety boundary

A green GitHub Actions build, a successful GitHub Pages deployment, a generated backup, or a merged PR is not authorization to mutate hosted production state.

Keep these controls unchanged until their separate approval gates are passed:

- OAuth Server / Dynamic Client Registration settings.
- Read-only and write-client allowlists.
- Proposal migrations and proposal Edge Function deployment.
- Positive production task-write tests.
- Release tags and public releases.

This snapshot should be superseded by a new dated record after the hardened backup is generated and verified.