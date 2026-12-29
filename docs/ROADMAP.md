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
- [ ] Establish monorepo or a clear modular structure without needless packages.
- [ ] Build actual widget registry/dashboard CRUD/edit mode.
- [ ] Improve project/task/note UX, search, deadline views.
- [ ] Add owner-only authentication and private cloud database.
- [ ] Add migration, validation, error/empty/loading states.

**Gate:** complete PWA flows, only the owner's records accessible.

## Phase 2 — Offline-first and sync
- [ ] Local repository abstraction and durable outbox.
- [ ] Stable UUIDs, client mutation IDs, server versions and sync cursors.
- [ ] Idempotent retry, tombstones, conflict resolution.
- [ ] Device list/revocation and last-sync status.
- [ ] Test airplane mode, process kill, clock skew, duplicate retries, multi-device edits.

**Gate:** same owner data converges across devices without silent loss or duplication.

## Phase 3 — Windows desktop
- [ ] Add Tauri 2 shell around shared web frontend.
- [ ] Add app icon, window behavior, deep links, secure token storage.
- [ ] Decide per-user installation; prefer no admin rights for personal use.
- [ ] Build NSIS `-setup.exe` and/or MSI on a Windows runner.
- [ ] Test install, launch, update, uninstall, offline behavior.

**Gate:** Windows installer installs and updates on the owner's laptop.

## Phase 4 — Android
- [ ] Add Capacitor Android shell.
- [ ] Verify Android back button, keyboard, status/navigation bars, file/notification permissions.
- [ ] Add secure storage adapter and test IndexedDB persistence.
- [ ] Create release signing key; back it up privately.
- [ ] Build signed APK for direct install; create AAB only if Play Store is later chosen.
- [ ] Test install, update, backup/restore and offline use on the owner's phone.

**Gate:** signed APK installs and all personal core flows work on the physical phone.

## Phase 5 — ChatGPT custom connector
- [ ] Confirm ChatGPT account/workspace eligibility before committing to the connection UI.
- [ ] Deploy remote HTTPS MCP endpoint separately from mobile/desktop binary.
- [ ] Implement OAuth and single-owner scopes.
- [ ] Start with read-only tools; test injection, data minimization and access-control boundaries.
- [ ] Add narrowly scoped write tools with confirmation and audit logging.
- [ ] Create/install custom plugin and test it in ChatGPT web.
- [ ] Document that the current ChatGPT custom MCP feature is not available in the ChatGPT mobile app.

**Gate:** only an eligible ChatGPT web client can read/update the owner's data under explicit authorization.

## Phase 6 — Repeatable GitHub releases
- [ ] Add CI for typecheck, tests and PWA build.
- [ ] Add tag-driven Windows and Android build workflow.
- [ ] Store signing materials only in GitHub Actions secrets.
- [ ] Upload signed installers/APK as GitHub Release assets.
- [ ] Publish release notes, SHA-256 checksums and install instructions.
- [ ] Verify assets by downloading and smoke-testing each release.

**Gate:** one version tag produces a verified Windows installer and Android APK.

## Release naming

- Tags: `v0.2.0`, `v0.3.0`, `v1.0.0`.
- Windows assets: `Dashpie-Setup-vX.Y.Z.exe`, optionally `Dashpie-vX.Y.Z-x64.msi`.
- Android asset: `Dashpie-vX.Y.Z-android-arm64.apk`.
- Optional store package: `Dashpie-vX.Y.Z.aab`.

GitHub Releases are for downloadable installers; GitHub Actions artifacts are temporary build/test outputs; GitHub Packages is not the destination for APK/MSI/EXE files.
