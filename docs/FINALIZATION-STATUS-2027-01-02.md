# Dashpie finalization status — 2027-01-02

This is the current operational snapshot for the single-owner Dashpie application. It supersedes older pre-release status statements where they conflict with the observations below. It does not authorize production changes.

## 1. Release and repository

- Official release: [Dashpie v0.2.0](https://github.com/dafi121207-rgb/dashpie/releases/tag/v0.2.0).
- Tag: `v0.2.0`, pointing to commit `4c90478dabf9b0d8f3e00aca63b941bd48719db4`.
- Tag-driven release workflow: [run 53254459864](https://github.com/dafi121207-rgb/dashpie/actions/runs/53254459864) — all three jobs succeeded.
- Release assets: Windows unsigned NSIS installer, its SHA-256 sidecar, signed Android APK, its SHA-256 sidecar, and `SHA256SUMS.txt`.
- GitHub's Release API reports all five assets uploaded and publishes a SHA-256 digest for each asset. The workflow generated and uploaded the combined manifest. A local-file comparison of separately downloaded binaries against that manifest is not independently recorded in this snapshot.
- The typo release `v.0.2.0` and its tag were removed. The tag-list audit shows only the correct `v0.2.0` tag.
- Main-branch workflows for the tagged commit passed: CI [53251825734](https://github.com/dafi121207-rgb/dashpie/actions/runs/53251825734), Pages [53251825789](https://github.com/dafi121207-rgb/dashpie/actions/runs/53251825789), Android [53251825790](https://github.com/dafi121207-rgb/dashpie/actions/runs/53251825790), and Windows [53251825743](https://github.com/dafi121207-rgb/dashpie/actions/runs/53251825743).
- The owner has confirmed Windows installation/uninstallation testing and desktop acceptance, plus Android/PWA device acceptance.
- Immediately before PR #71 was opened, the repository audit found no pre-existing open pull requests or issues. At that point, `main` matched the v0.2.0 tag commit; PR #71 contains documentation-only updates and does not change the tagged application source.

### Distribution facts

| Platform | Published file | Status |
|---|---|---|
| Windows | `Dashpie-Setup-v0.2.0-unsigned.exe` | Published; not Authenticode-signed; may show an unknown-publisher warning |
| Android | `Dashpie-v0.2.0-android.apk` | Published; signed with the configured Android release key |
| Checksums | `*.sha256`, `SHA256SUMS.txt` | Published; verify downloaded local files before installation |

## 2. Product acceptance

- PWA deployment on GitHub Pages succeeded.
- Owner-confirmed physical Android/PWA acceptance is complete.
- Owner-confirmed Windows desktop behavior is complete, including tray lifecycle, notifications, offline/reconnect, autostart and sync.
- Windows installer packaging and CI install/launch/uninstall smoke test passed; the owner separately confirmed installation/uninstallation testing.
- Core cloud sync remains owner-scoped. Dashpie remains a personal, single-owner workspace.

## 3. Backup and recovery

- Hardened encrypted production backup workflow succeeded in [run 53211765801](https://github.com/dafi121207-rgb/dashpie/actions/runs/53211765801). The owner confirmed downloading the encrypted backup artifact.
- The backup uses AES-256-CBC with PBKDF2 (600,000 iterations), an HMAC-SHA256 sidecar verified before decryption, a SHA-256 sidecar, and a manifest.
- The archive includes SQL exports for roles, schema/data and the `supabase_migrations` schema/data.
- It is **not a full Supabase project backup**. It does not include Storage object bytes or bucket configuration, Auth/provider/project settings, Vault contents, Edge Function source/secrets/runtime settings, or GitHub repository/environment secrets/settings.
- Backup integrity and decryption were tested. The isolated full restore rehearsal did not complete successfully and is **deferred / not passed** by owner decision. Do not automatically retry it as routine release work. The successful backup and decryption do not prove recoverability.

## 4. Production integration boundary

The 2027-01-02 read-only Supabase audit observed the project as active/healthy on PostgreSQL 17.12. It did not authorize or perform production mutations.

- Production migration ledger did not contain the Phase 5.9B and 5.9C proposal migrations.
- The deployed `dashpie-mcp` Edge Function was ACTIVE v2 with six read-only tools. Proposal create/review RPCs and write tools were not deployed.
- Keep MCP production read-only. Keep write-client grants disabled/empty.
- Do not apply migrations, deploy the proposal-enabled Edge Function, change OAuth Server/DCR, enable write grants, or perform positive production task writes without separate explicit authorization for each operation.
- Current OAuth Server and Dynamic Client Registration settings were not verified directly through the available control-plane access. Do not infer their current settings from historical documentation.
- GitHub Pages environment protection was not verified.
- The audit reported Leaked Password Protection disabled and multiple permissive authenticated SELECT policies on notes/projects/tasks. These findings remain follow-up security items; the policy warning alone is not proof that RLS is bypassed.

## 5. Final disposition

**Application release v0.2.0: published and build pipeline successful.** Physical platform acceptance has been owner-confirmed.

The project is final for the current single-owner application-release scope. It is **not** accurate to claim that every optional production integration or recovery capability is fully deployed and verified. The following remain explicitly out of the release scope or unverified: full backup restore rehearsal, MCP write-backend activation, live OAuth/DCR control-plane verification, Pages environment protection verification, and local downloaded-file checksum comparison.

No further production rollout is implied by this status. Any future change to those gated areas must follow its own approval and validation path.


## Superseding addendum — OpenBot project-write acceptance (2027-01-02)

This addendum supersedes earlier statements in this snapshot that described production MCP as read-only or the deployed function as v2/v3.

- PR [#75 — secure project write tools and owner-reviewed proposals](https://github.com/dafi121207-rgb/dashpie/pull/75) was squash-merged into `main` as `1bc0b02126dc1e822e17bff716d354dedf6a7db5`.
- Production migration `dashpie_mcp_project_writes` is recorded in the remote ledger as `20270102101604`.
- Supabase Edge Function `dashpie-mcp` is active at version 4.
- The production tool catalog includes project get/create/update and project proposal create/update tools, alongside the existing workspace read and task tools.
- The OpenBot OAuth client has active owner consent and MCP read/write grants.
- Owner-confirmed OpenBot acceptance: refreshed tool discovery succeeded; `dashpie_get_project` succeeded; `dashpie_create_project` succeeded and the new project appeared on mobile; `dashpie_update_project` succeeded and the update synchronized to mobile.
- The temporary project `MCP Project Write Test` remains in the workspace. MCP does not expose a project-delete tool, and no cleanup is claimed.
- All six main-branch workflows for the merge commit succeeded: Supabase MCP, CI, Pages, Supabase Database Baseline, Android, and Windows.

### Current operational findings and remaining gates

- **Backup recovery is not passed.** The full isolated restore rehearsal remains deferred / not passed by owner decision. Do not rerun automatically or infer recoverability from backup integrity/decryption.
- **Phase 5.8C remains Inspector-specific.** The recorded MCP Inspector SEP-2352 issuer-stamp warning has not been cleared. OpenBot's separate acceptance does not resolve that warning.
- **Release file hashes remain owner-device verification.** The exact downloaded EXE/APK on the owner's device have not been compared here with `SHA256SUMS.txt`.
- **GitHub Pages environment protection remains unverified.**
- **Supabase security advisor:** leaked-password protection is disabled. The connected Supabase organization is on the Free plan; current Supabase docs state that the feature is available on Pro and above. This is plan-gated and requires an owner-approved upgrade, not a code change.
- **Supabase performance advisor:** multiple permissive SELECT policies remain on projects/tasks/notes. This is a performance warning, not evidence of an access-control bypass. No policy DDL was applied.
- **Health advisor:** no warning findings were returned in this audit.
- Private schema tables with RLS enabled and no client-facing policies are intentional: they are private control/ledger tables and remain inaccessible to API roles.

Historical snapshot at the time of the OpenBot addendum: the overall finalization status was still **In Progress** under the broader operational checklist. This statement is superseded by the owner-approved functional-scope decision at the end of this document.


## Superseding functional-scope decision — 2027-01-02

**Owner-approved completion definition:** Dashpie is a personal, single-owner workspace. Completion means the defined day-to-day features work reliably across the owner's PWA, Windows and Android installations, with the chosen OpenBot MCP integration. Optional enterprise-style hardening and a full isolated restore rehearsal are not release blockers.

### Functional acceptance

**Status: 100% complete for the currently defined single-owner functional scope.**

Evidence on the current main commit `1a581b39d3592ad9cf92243fb08a212bcde774de`:

- CI run [53289372548](https://github.com/dafi121207-rgb/dashpie/actions/runs/53289372548) passed typecheck, encrypted-backup integrity helper tests, unit/repository tests, service-worker test, and production PWA build.
- Main-branch Windows build [53289372585](https://github.com/dafi121207-rgb/dashpie/actions/runs/53289372585) passed.
- Main-branch Android build [53289372589](https://github.com/dafi121207-rgb/dashpie/actions/runs/53289372589) passed.
- GitHub Pages build and deployment [53289372507](https://github.com/dafi121207-rgb/dashpie/actions/runs/53289372507) passed.
- The test suite covers project/task/note CRUD, dashboard/widget layout operations, local backup export/import, search, deadlines, legacy database migration, sync ordering/retry/recovery, conflict preservation/resolution, session persistence, Android back navigation and platform adapters.
- Owner-confirmed device acceptance already covers Windows desktop behavior (tray, notifications, autostart, offline/reconnect and sync) and Android/PWA use.
- Production Supabase is `ACTIVE_HEALTHY`; all required application migrations are present; `dashpie-mcp` is ACTIVE v4. The critical-issue query returned zero critical findings and complete security/performance/health checks.
- OpenBot live acceptance passed for project read/create/update, including synchronization back to Dashpie mobile. The task-proposal creation path was also exercised and the proposal appeared for owner review. This does not claim independent live acceptance for Claude, Gemini CLI or ChatGPT.

### Release acceptance

- Official [v0.2.0 release](https://github.com/dafi121207-rgb/dashpie/releases/tag/v0.2.0) is published.
- Release workflow [53254459864](https://github.com/dafi121207-rgb/dashpie/actions/runs/53254459864) passed all three jobs: Windows installer, signed Android APK (including signature verification), and GitHub Release publishing with SHA-256 manifest.
- The Windows installer is intentionally distributed unsigned (no Authenticode certificate); this is documented and accepted for current personal use. The Android APK is signed.
- The owner previously confirmed physical installation and use. A new local checksum comparison on the owner's device is not recorded and is not treated as a functional blocker.

### Deferred, explicitly non-blocking items

1. **Full isolated backup restore rehearsal:** deferred and not passed. Continue regular encrypted backup and integrity/decryption checks. Perform a full restore rehearsal before a major destructive database migration or recovery event. Do not claim restore capability has been proven.
2. **MCP Inspector SEP-2352 issuer-stamp warning:** Inspector-specific. OpenBot is the selected client and its production acceptance passed; this warning does not block Dashpie or OpenBot.
3. **Leaked Password Protection:** disabled on the Supabase Free plan; do not upgrade solely for this optional setting.
4. **Multiple permissive SELECT policy performance lint:** retain the existing owner-scoped RLS baseline. Revisit only if real query performance warrants it; this finding is not evidence of an RLS bypass.
5. **GitHub Pages environment protection:** not verified; optional for the current single-owner deployment.
6. **Local EXE/APK checksum comparison:** manifest and sidecars are published; a fresh owner-device comparison is optional and does not block the features already accepted.
7. **Other MCP clients:** Claude and Gemini CLI are documented compatibility paths, not part of the selected OpenBot acceptance scope.

### Final disposition

The Dashpie **functional roadmap is complete (100%) for the owner-approved single-user scope**. The deferred items above remain accurately documented as optional operational follow-ups, not hidden failures and not reasons to hold back everyday use. Keep RLS enabled and preserve backups. Do not run destructive database changes without first validating a restorable backup.
