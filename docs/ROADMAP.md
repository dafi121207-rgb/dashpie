# Dashpie Personal Roadmap

The roadmap is for one owner using one Windows laptop and one Android phone. No public SaaS, teams, or multi-user support.

## Phase 0 — Prototype validation
- [x] Clone repository and install dependencies from a clean environment.
- [x] Run typecheck and production build; fix all errors (no compile errors; lockfile added).
- [x] Inspect source against docs; tests must verify actual behavior, not claims (see `docs/PHASE-0-AUDIT.md`).
- [x] Test project/task/note CRUD, refresh persistence, backup export (import missing; tracked for Phase 1).
- [x] Decide data migration policy before changing schemas (versioned Dexie migrations preserving v1 rows).

**Gate:** reproducible build and a written test result (`docs/PHASE-0-AUDIT.md`).

## Phase 1 — Personal PWA foundation
- [x] Establish modular structure (`src/domain/`, `src/repositories/`, `src/services/`, `src/components/`) without needless packages.
- [x] Build actual widget registry, dashboard CRUD, customize/edit mode (drag + keyboard reorder, resize, add/remove).
- [x] Improve project/task/note UX, global search (`Ctrl+K`), deadline timeline view, safe Markdown preview, and `DESIGN.md` visual system.
- [x] Add Dexie v1→v2 migration, form validation, empty/loading/error states, soft-delete trash/restore, and v1/v2 backup export/import.
- [x] Add Vitest + `fake-indexeddb` automated tests and PR CI workflow (`.github/workflows/ci.yml`).
- [x] Establish local repository abstraction, transactional outbox, stable client mutation IDs, local entity versions and tombstones.
- [x] Add owner-only sign-in gate and persisted Supabase password session (Phase 2; live credential verification pending).

**Gate:** complete local PWA flows verified; cloud sync remains Phase 2.

## Phase 2 — Offline-first and sync
- [x] Connect existing Supabase project; create owner-scoped cloud schema and RLS policies (see `docs/PHASE-2-STATUS.md`).
- [x] Add cloud tables for dashboards, widgets, projects, tasks, notes, mutation idempotency, server revision events, devices and audit events.
- [x] Add owner-only Supabase Auth sign-in UI/session persistence and manually provision the single owner account; live sign-in verification remains pending.
- [x] Implement owner-scoped, idempotent mutation push RPC with optimistic concurrency and server-generated revisions (server-side protocol; see `docs/PHASE-2.1-SYNC-RPC.md`).
- [x] Implement owner-scoped pull cursor/revision-feed RPC.
- [x] Wire authenticated browser push/pull RPC calls into the sync adapter, persist acknowledgements and apply clean remote events to Dexie.
- [x] Add safe conflict retention and resolution (preserve both Notes versions); see `docs/PHASE-2.4-CONFLICT-RESOLUTION.md`.
- [x] Add server-side device registration, last-seen tracking, owner-only device listing and revocation RPCs (UI and recovery flow remain pending).
- [x] Add the Devices panel, revoke confirmation and local-data-preserving recovery flow; see `docs/PHASE-2.5-DEVICE-MANAGEMENT.md`.
- [x] Add deterministic offline, transport-retry/idempotency, remote-pull, conflict-preservation, database-reopen, legacy outbox recovery and parent-first push tests.
- [x] Add automated sync-status tests for offline, active sync, transport/session error and conflict priority.
- [x] Make sync status reflect in-flight work and transport/session errors; show last successful sync, queue/failure/conflict counts and recent mutation activity (see `docs/PHASE-2.7-SYNC-UX.md`).
- [x] Add automated Phase 2.8 checks for interrupted-sync recovery, restored sessions, ambiguous idempotent replay, rejected RPC mutations, revoked devices, concurrent edit conflicts and clock-skew dependency ordering.
- [x] Complete the physical Windows laptop + Android offline/reconnect and cross-device acceptance check (owner-confirmed).
- [x] Add the automated Phase 2.8 regression suite and retain it in CI (see `docs/PHASE-2.8-CROSS-DEVICE-VALIDATION.md`).

**Gate:** same owner data converges across devices without silent loss or duplication.

## Phase 3 — Windows desktop (Tauri 2)

- [x] 3.0 Audit and choose the Tauri 2 shell; keep React, Dexie, Auth and sync shared with the PWA.
- [x] 3.1 Add the Tauri 2 Rust runtime, Vite integration and restricted desktop capabilities.
- [x] 3.2 Add native window sizing, minimize/maximize, close-to-tray behavior and tray Open/Quit commands.
- [x] 3.3 Add global `Ctrl+Shift+Space` shortcut to restore Dashpie and open search.
- [x] 3.4 Add opt-in Windows native notifications and deduplicated task deadline reminders.
- [x] 3.5 Add opt-in Windows autostart and background tray lifecycle.
- [x] 3.6 Add Windows NSIS per-user installer build workflow.
- [x] 3.7A Validate Windows compile and installer packaging, plus automated install/launch/uninstall smoke tests in CI (PRs #47–#52; latest PR-head checks passed).
- [x] 3.7B Complete physical Windows laptop acceptance: owner confirmed tray lifecycle, native test notifications, offline/reconnect behavior and Supabase sync; Android/PWA cross-device sync was also reconfirmed (owner confirmation, 2027-01-01).

**Gate:** Windows installer builds and installs as a per-user app; tray, notification, autostart, offline behavior and Supabase sync are verified on the owner's laptop. See `docs/PHASE-3-DESKTOP.md`.
## Phase 4 — Android (Capacitor 8)
- [x] 4.0 Audit existing PWA, Dexie, auth and sync paths; keep Node 22 compatible.
- [x] 4.1 Add Capacitor runtime/config and isolate Android APIs behind a platform adapter.
- [x] 4.2 Generate and commit native Android Studio project; compile debug APK in CI.
- [x] 4.3 Configure dark splash screen and native status-bar style.
- [x] 4.4 Handle Android back navigation and refresh/retry sync when app resumes.
- [x] 4.5 Add Android safe-area handling while retaining responsive mobile layout.
- [x] 4.6 Verify APK build, PWA regression suite and native artifact workflow; unsigned debug APK artifact uploaded successfully.
- [x] 4.7 Add platform-appropriate secure session store and safe PWA-to-native data handoff; Android Keystore migration, fail-closed behavior and cloud-first transfer guidance are implemented and CI-verified.
- [x] 4.8A Add a manual Android release workflow, private Gradle signing configuration, secret validation and APK signature/checksum verification.
- [x] 4.8B Generate and securely back up the private release key; configure the four GitHub Actions repository secrets.
- [x] 4.8C Run the signed release build and verify/install its APK artifact.
- [x] 4.8D Complete physical Android acceptance: owner confirms Android and PWA device validation is safe/complete, including the existing cross-device usage flow.

**Gate:** signed APK installs and personal core flows work on the physical phone. The Android app uses a different WebView origin from the hosted PWA, so local IndexedDB and localStorage are not automatically shared; complete cloud sync or export/import backup before switching devices. See `docs/PHASE-4-ANDROID.md`.

## Phase 5 — External MCP connectors (Claude + ChatGPT)
- [x] 5.1 Define the remote MCP architecture, OAuth 2.1 model, owner binding, and read-only-first rollout.
- [x] 5.2A Audit the live Supabase project, RLS policies, grants, RPC trust boundaries, Edge Functions, and repository configuration (see `docs/PHASE-5.2-SUPABASE-AUTH-AUDIT.md`).
- [x] 5.2B Verify the active asymmetric JWT signing key in Supabase Dashboard (ECC P-256 / ES256); confirm OAuth Server is still OFF and legacy HS256 is retained only as a previously used key.
- [x] 5.2C Implement the owner-authenticated OAuth consent route, display requested scopes, and handle approve/deny responses (see `docs/PHASE-5.2C-OAUTH-CONSENT.md`).
- [x] 5.2D Deploy the PWA to the stable GitHub Pages HTTPS origin with SPA fallback; the Pages deploy workflow passed on `d75d2c3`, and the owner confirmed PWA sign-in and PWA↔Android sync.
- [x] 5.2D Verify the deployed `/oauth/consent` deep link and `authorization_id` query preservation using a direct new-tab request. The owner confirmed the parameter remains in the address bar; the placeholder ID correctly reached Supabase and was rejected because OAuth Server is disabled. A real authorization/approve/deny flow remains untestable until the gated OAuth activation.
- [ ] 5.2E Prepare Supabase Auth Site URL and authorization-path configuration; activate OAuth Server and create a manual test client only after 5.2D deep-link validation, 5.2F, 5.2G, 5.2H, 5.2I and 5.2J pass. Keep OAuth Server and Dynamic Client Registration OFF until then.
- [x] 5.2F Recover and commit the reviewed local Supabase config/migration baseline before changing hosted Auth or database configuration (see `docs/PHASE-5.2F-SUPABASE-BASELINE.md`).
- [x] 5.2G Harden the private owner-config table with forced RLS, no client grants/policies, and catalog regression tests (see `docs/PHASE-5.2G-OWNER-CONFIG-HARDENING.md`).
- [x] 5.2H Deny OAuth `client_id` tokens by default in the centralized owner guard; test all workspace RLS policies and sync/device RPC boundaries while preserving direct PWA/Android sessions (see `docs/PHASE-5.2H-OAUTH-CLIENT-DEFAULT-DENY.md`).
- [x] 5.2I Apply and verify the Phase 5.2G/5.2H security migrations in production; align repository migration timestamps with the remote ledger (see `docs/PHASE-5.2I-PRODUCTION-MIGRATION.md`).
- [x] 5.2J Complete the owner-confirmed live PWA + Android smoke test after production hardening: both apps remained signed in, workspace changes were saved, and two-way cross-device sync succeeded.
- [x] 5.3 Build, deploy, and live-smoke-test the authenticated remote HTTPS MCP Edge Function. Supabase confirms `dashpie-mcp` is ACTIVE v1; the protected-resource metadata endpoint returned HTTP 200 with the expected resource/authorization-server metadata, and unauthenticated MCP `initialize` returned HTTP 401 with the expected `WWW-Authenticate` resource-metadata challenge (see `docs/PHASE-5.3-MCP-EDGE-FUNCTION.md`).
- [x] 5.4 Add OAuth-client-aware RLS so direct Dashpie sessions retain CRUD while explicitly allowlisted MCP clients can read active projects, tasks, and notes only. PR #33 is merged; local migration replay and the OAuth read-only regression suite passed. Production rollout remains gated (see `docs/PHASE-5.4-OAUTH-READONLY-RLS.md`).
- [x] 5.5 Prepare the Phase 5.4 production rollout: audit migration impact, capture production preflight, document Free Plan backup requirements, define catalog/smoke verification, and prepare a narrow rollback. The manual backup and restore rehearsal remain mandatory gates before any production DDL (see `docs/PHASE-5.5-PRODUCTION-ROLLOUT-PREP.md`).
- [x] 5.6 Apply the Phase 5.4 migration to production after a private backup and isolated restore rehearsal; verify the empty forced-RLS allowlist, helper privileges, three SELECT-only policies, reconciled migration history, and owner-confirmed PWA + Android smoke test (see `docs/PHASE-5.6-PRODUCTION-ROLLOUT.md`). OAuth Server/DCR remain OFF.
- [x] 5.7 Implement narrowly scoped read-only MCP tools for workspace summary, projects, tasks, notes, and deadlines; require verified top-level OAuth `client_id`, retain user-scoped RLS, and enforce bounded output/data minimization/prompt-injection boundaries (see `docs/PHASE-5.7-READONLY-MCP-TOOLS.md`). PR #35 merged as `e91137d`; the later Phase 5.8 production addendum records `dashpie-mcp` v2 active with six tools. The 5.9B proposal tools are not part of that recorded deployment.
- [x] 5.8A Prepare a credential-free production endpoint preflight runner and the MCP Inspector/OAuth acceptance + revocation runbook (see `docs/PHASE-5.8-MCP-INSPECTOR.md`). Source/documentation only; no production deployment or Auth/DB changes.
- [x] 5.8B Run the anonymous endpoint preflight and record the observed metadata/401 challenge. GitHub Actions MCP workflow #13 (`52952312720`) passed: protected-resource metadata returned HTTP 200 with one authorization server, and anonymous `initialize` + `tools/list` both returned HTTP 401 with the expected Bearer challenge.
- [ ] 5.8C Live PKCE/read-only acceptance passed; allowlist disable was verified against an existing token. PR #37 and the owner-session grant UI are deployed; the owner confirmed the test grant was revoked and Supabase Auth reported its active OAuth sessions/refresh token invalidated. Owner now confirms the final PWA/Android device validation is safe/complete; SEP-2352 issuer-stamp warning triage remains open (see `docs/PHASE-5.8-MCP-INSPECTOR.md`).
- [x] 5.9A Define the MCP write authorization boundary, separate write grant, proposal/approval lifecycle, owner-session approval, canonical sync mutation reuse, audit/privacy contract, test matrix, and staged rollout (see `docs/PHASE-5.9A-WRITE-AUTHORIZATION-DESIGN.md`). Design only; no database, OAuth, allowlist, or production changes.
- [x] 5.9B Implement the private pending-task proposal ledger, separate empty/disabled-by-default write grant, owner/client-bound proposal RPC, and strict MCP task create/update proposal tools. Proposal calls never mutate workspace rows; owner approval is Phase 5.9C (see `docs/PHASE-5.9B-PENDING-TASK-PROPOSALS.md`). PR #39 is merged into `main` as `8867abe`; its 5/5 workflows passed. No production grant or migration was enabled.
- [x] 5.9C Add owner-session review/approval UI and an atomic, one-time approval path that reuses the existing sync mutation implementation; add audit events (see `docs/PHASE-5.9C-IN-APP-PROPOSAL-REVIEW.md`). PR #40 is merged into `main` as `6247a41`; its 4/4 workflows passed. Hosted migration and production rollout remain separately gated.
- [x] 5.9D Pass authorization, RLS, expiry, replay, concurrency, conflict, audit-redaction, and PWA/Windows/Android/read-only MCP regression tests. PR #41 passed 4/4 workflows on head `da1b82a8c6fc` (fresh local DB replay, security SQL, concurrency race, CI, Android debug APK, Windows installer/smoke). PR #41 is merged into `main` as `8a231f9ef141`.
- [ ] 5.9E Complete controlled deployment-readiness and live-acceptance preflight: verify PR dependency order, Pages deployment protection, current Supabase state, backup/restore coverage, migration/Edge Function/PWA sequence, disabled-grant behavior, rollback, and owner acceptance (see `docs/PHASE-5.9E-DEPLOYMENT-READINESS.md`). PRs #39–#41 are merged in order; PR #42 (documentation-only Phase 5.9E preflight) was squash-merged into `main` as `1e6bec161517ab93a96124e47fa98824dc7aaf76`; this closes the documentation review item, not the separately gated production rollout. Pages run #47 after PR #40 and run #48 after PR #41 both completed real deployments (`preview: false`); all five post-merge #41 workflows succeeded. The 2027-01-01 read-only Supabase checks confirm 5.9B/5.9C migrations, proposal tables, and proposal RPCs are absent, while `dashpie-mcp` remains v2 with six read-only tools. Hosted migration and Edge Function deployment remain unauthorized. PR #53 (`3c9da57`) also clarified the remaining Windows, recovery, and release gates. A 2027-01-01 follow-up read-only audit reconfirmed the ten-entry migration ledger, absent 5.9B/5.9C proposal schema/RPCs, and `dashpie-mcp` ACTIVE v2 with six read-only tools. Supabase checks still report leaked-password protection disabled, duplicate permissive authenticated SELECT policies on notes/projects/tasks, and informational private-table/index findings. OAuth Server/DCR and Pages environment protection remain unverified through current connector permissions. No production changes were made. The prior PostgreSQL dump/isolated restore rehearsal does not cover Auth/provider settings, Storage bytes, Vault, or Edge Function secrets/settings; the complete encrypted backup, inventory, and isolated restore gate is still open.

PR #54 (merge commit `8f3791dda59a2d733281b2b1f73672d7653f2322`) completed its post-merge main-branch checks on 2027-01-01: CI `53129463000`, GitHub Pages `53129463038`, Android Build `53129463108`, and Windows Desktop Build `53129463112` all completed successfully. These confirm the documentation-only audit follow-up did not regress the main build/deploy pipeline; they do not close the outstanding production, recovery, physical Windows, or tagged-release gates.

**Gate:** each approved MCP client authenticates as the owner but has only its explicitly granted permissions; the Dashpie Android/Windows/PWA clients retain their existing functionality. The latest documented production snapshot in `docs/PHASE-5.8-MCP-INSPECTOR.md` records OAuth Server ON and Dynamic Client Registration OFF; re-verify both settings before rollout and do not toggle them as part of Phase 5.9E. Keep the existing read-only test client disabled unless a separate read-only test is explicitly approved. The new write-client grant is a separate control and must remain disabled by default.
Phase 5.8/5.9 release gate: preserve the existing OAuth Server configuration, keep Dynamic Client Registration OFF, and keep the read-only test grant disabled. Do not infer current live state from this historical record; verify the control plane before deployment. See `docs/PHASE-5.8-MCP-INSPECTOR.md`.

## Phase 6 — Repeatable GitHub releases

- [x] Add CI for typecheck, tests and PWA build.
- [x] Add tag-driven Windows and Android release workflow, including private Android signing and SHA-256 generation.
- [x] Owner approves the exact public version tag `v0.2.0` (2027-01-02).
- [x] Build the Windows NSIS installer and signed Android APK from the same tag.
- [x] Publish the official [Dashpie v0.2.0 GitHub Release](https://github.com/dafi121207-rgb/dashpie/releases/tag/v0.2.0) with Windows EXE, Android APK, both sidecars and `SHA256SUMS.txt`.
- [x] Release workflow run [53254459864](https://github.com/dafi121207-rgb/dashpie/actions/runs/53254459864) completed all three jobs successfully.
- [x] Owner-confirmed Windows installation/uninstallation and desktop acceptance; owner-confirmed Android/PWA device validation.
- [ ] Independently compare locally downloaded EXE/APK hashes with `SHA256SUMS.txt` before installing another downloaded copy. GitHub asset metadata exposes SHA-256 digests and the manifest is published, but a local-file comparison is not recorded in this snapshot.

**Gate:** the v0.2.0 versioned release is published and the build/publish pipeline is green. The Windows EXE remains unsigned; the Android APK is signed. See `docs/PHASE-6-RELEASES.md` and `docs/INSTALLATION.md`.

## Release naming

- Published tag: `v0.2.0`.
- Windows asset: `Dashpie-Setup-v0.2.0-unsigned.exe` (not Authenticode-signed).
- Android asset: `Dashpie-v0.2.0-android.apk` (signed universal APK).
- Checksums: matching `.sha256` sidecars and `SHA256SUMS.txt`.

GitHub Releases are the durable installer distribution channel; GitHub Actions artifacts are temporary build/test outputs. The release is for the current single-owner app. Production MCP write-backend activation and full backup restore validation remain separate operational gates.


## 2027-01-02 execution addendum — OpenBot project-write acceptance

### Phase 5.9F — OpenBot production MCP acceptance

- [x] Confirm the OpenBot OAuth client has active owner consent and MCP read/write grants.
- [x] Refresh/reconnect OpenBot and discover the deployed project tools.
- [x] Read an existing project using `dashpie_get_project`.
- [x] Create a temporary project using `dashpie_create_project`; owner confirmed it appeared in Dashpie mobile.
- [x] Update that project using `dashpie_update_project`; owner confirmed the update synchronized to mobile.
- [x] Confirm the production project-write phase end-to-end. PR #75 is merged as `1bc0b02126dc1e822e17bff716d354dedf6a7db5`; production migration is recorded as `20270102101604`; `dashpie-mcp` is active v4.
- [x] Confirm the latest main-branch CI, Supabase MCP, database baseline, Pages, Android, and Windows workflows all succeeded.

**Acceptance boundary:** this validates OpenBot only. Claude and Gemini CLI remain documented compatibility paths, not completed live acceptance. The temporary project `MCP Project Write Test` remains in the owner's workspace because MCP intentionally exposes no project-delete tool; it has not been removed.

### Remaining finalization gates

- [ ] **Recovery:** the full isolated encrypted-backup restore rehearsal remains deferred / not passed by owner decision. Integrity and decryption checks do not prove recoverability. Do not retry automatically or mark this gate passed.
- [ ] **Inspector-specific acceptance:** Phase 5.8C still records an unresolved SEP-2352 issuer-stamp warning in MCP Inspector. OpenBot acceptance does not resolve an Inspector-only warning.
- [ ] **Release-file verification:** compare the actual EXE and APK downloaded on the owner's device with `SHA256SUMS.txt`. GitHub release metadata alone is not this local-file comparison.
- [ ] **Pages deployment protection:** required-reviewer / environment protection for `github-pages` remains unverified.
- [ ] **Auth security setting:** Supabase reports leaked-password protection disabled. The connected Supabase organization is on the Free plan, while current Supabase documentation limits this feature to Pro and above. Clearing this warning requires an owner-approved plan upgrade; it cannot be enabled on the current Free plan.
- [ ] **Policy performance lint:** Supabase reports multiple permissive SELECT policies on `public.projects`, `public.tasks`, and `public.notes`. This is a performance warning, not evidence of an RLS bypass. Any policy consolidation requires a reviewed migration and local regression acceptance; no production DDL was performed in this phase.

Historical checklist disposition before the owner narrowed the release scope. Superseded by the final functional-scope acceptance below; the recovery rehearsal remains deferred / not passed but is no longer a blocker for everyday single-owner use.


## Final functional-scope acceptance — 2027-01-02

- [x] Personal PWA core: dashboard/widgets, project/task/note CRUD, search, deadlines, local persistence and backup import/export.
- [x] Offline-first sync: durable outbox, idempotent retries, conflict preservation/resolution, device recovery and cross-device tests.
- [x] Windows desktop: Tauri app, tray lifecycle, notifications, autostart, installer and owner-confirmed device acceptance.
- [x] Android: Capacitor app, signed release APK, platform behavior tests and owner-confirmed Android/PWA acceptance.
- [x] Release automation: v0.2.0 published; Windows/Android release jobs, APK signature verification and SHA-256 manifest succeeded.
- [x] Chosen MCP client: OpenBot v4 project read/create/update acceptance and task-proposal path exercised; changes synchronized to Dashpie mobile.
- [x] Post-merge regression: main CI, Pages deployment, Windows build and Android build all succeeded on commit `1a581b39d3592ad9cf92243fb08a212bcde774de`.

**Functional roadmap status: 100% complete for the owner-approved single-user scope.** The full isolated backup restore rehearsal remains deferred / not passed; run it before a major destructive database migration. Inspector-only SEP-2352, Pages environment protection, local checksum re-comparison, the paid leaked-password option, and RLS performance lint are non-blocking operational follow-ups. See `docs/FINALIZATION-STATUS-2027-01-02.md` for the evidence and boundaries.
