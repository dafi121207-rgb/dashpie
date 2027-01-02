# Phase 6 — Repeatable GitHub Releases

## Objective

A version tag `vX.Y.Z` builds the Windows installer and signed Android APK from the same tagged source, verifies both artifacts, calculates SHA-256 checksums, and publishes a GitHub Release with generated release notes.

## Implemented release pipeline

Workflow: `.github/workflows/release.yml`

Trigger:
- Push a tag matching `v*`.
- No release is published by ordinary pushes to `main` or pull requests.

Jobs:
1. **Windows:** Node 22 + npm 11.6, locked frontend dependencies, Rust MSVC toolchain, Tauri NSIS build, and installer packaging. The artifact is named `Dashpie-Setup-vX.Y.Z-unsigned.exe`; its SHA-256 sidecar is generated.
2. **Android:** validates the four Android signing secrets, decodes the keystore only into the ephemeral runner, runs typecheck/tests/web build, syncs Capacitor, builds the release APK with tag-derived version metadata, verifies the APK signature, and generates a SHA-256 sidecar. The private keystore is removed in an `always()` cleanup step.
3. **Publish:** waits for both platform builds, downloads their artifacts, generates `SHA256SUMS.txt`, and creates a GitHub Release with generated notes and all platform assets.

The Android Gradle configuration accepts `dashpieVersionName` and `dashpieVersionCode` project properties while preserving existing defaults for non-release builds. The workflow derives the version name from the tag and uses the GitHub Actions run number as the monotonically increasing Android version code.

## Security and release boundaries

- Android signing values are read only from GitHub Actions repository secrets. No keystore or signing password is stored in the repository.
- The Windows NSIS installer is currently **unsigned**. The filename and release notes must not imply Authenticode signing; Windows SmartScreen may display an unknown-publisher warning.
- Android signing uses the existing private release keystore and secrets. Do not rotate or regenerate the key after distributing an APK.
- The workflow publishes publicly when a matching tag is pushed. Do not push a release tag until the owner intends to publish that version.
- The workflow does not deploy Supabase migrations, deploy Edge Functions, change OAuth/DCR, enable write grants, or write production task data.
- GitHub Release assets are the durable distribution channel. Temporary Actions artifacts are only intermediate files with short retention.

## Release verification checklist (updated 2027-01-02)

- [x] Obtain explicit owner approval for the exact version tag: `v0.2.0` (owner-approved 2027-01-02).
- [x] Run the workflow from the approved tag; the signed Android build completed successfully after validating the configured signing secrets.
- [x] Confirm Windows and Android release jobs succeed from the same tag and the publish job creates the GitHub Release (run `53254459864`; all three jobs succeeded).
- [ ] Independently compare the locally downloaded EXE and APK hashes with `SHA256SUMS.txt`. GitHub reports SHA-256 digests for all five uploaded assets and the manifest was generated and attached, but a local-file comparison is not recorded here.
- [x] Complete owner-confirmed Windows application acceptance, including installation/uninstallation and desktop behavior. The Windows installer remains unsigned until Authenticode signing is separately configured.

Completed acceptance and documentation:
- [x] Owner-confirmed physical Android and PWA validation is complete (recorded in PR #46).
- [x] Add end-user installation instructions for Windows EXE, Android APK, and browser-installed PWA, including checksum and unsigned-installer guidance (PR #47; see `docs/INSTALLATION.md`).
- [x] Windows CI installer packaging and automated install/launch/uninstall smoke test passed on the main-branch build before this documentation update.

## Historical status before the 2027-01-02 public release (superseded below)

The tag-triggered workflow and version metadata support are merged into `main` by PR #44 (merge commit `a6f2ef485dae57e56abf765b1e150559049cb177`). PR #46 records owner-confirmed Android/PWA physical acceptance. PR #47 adds the end-user installation guide and updates the README. The PR #47 merge commit is `1c6044e96ae58ff7e4ff50244c9d9c957debbe85`.

PR #48 (merge commit `d508c0c6dfd3bbb6264aba5c88c86e4f6ce3b2c6`) reconciled the Phase 6 status. PR #49 (merge commit `a06c344df285a9a45814b4936e74f626212f2017`) recorded the successful post-merge checks for PR #48. The PR #49 head checks all passed: PWA verification/build, Windows installer build plus automated silent install/launch/uninstall smoke test, and Android debug build. After PR #49 merged on 2027-01-01, all four main-branch workflows also completed successfully: CI run `53123501012`, Windows Desktop Build run `53123501030`, Android Build run `53123501025`, and GitHub Pages deployment run `53123500990`.

These normal main-branch checks do not exercise the tag-triggered release workflow. The repository currently has no published GitHub Release and no version tag has been intentionally pushed. Public release remains gated on explicit owner approval of the exact version tag, validation of the Android signing secrets through Actions without exposing their values, successful tagged release jobs, published-asset checksum verification, and physical Windows installer acceptance.


PR #50 (merge commit `eecf415acfa7811bae53eee556b6e9dbcd798132`) and PR #51 (merge commit `5eef9f9fa3ea0659507a76ca536dab9c823252f4`) completed the subsequent documentation reconciliations. PR #51's post-merge main-branch workflows all completed successfully on 2027-01-01: CI verify run `53126036652`, GitHub Pages build/deploy run `53126036664`, Android Build run `53126036673`, and Windows Desktop Build run `53126036675`. These results confirm the ordinary main-branch build/deployment pipeline remains green; they do not satisfy the separate tagged-release or physical Windows acceptance gates above.

PR #54's post-merge main-branch workflows also completed successfully on 2027-01-01: CI run `53129463000`, GitHub Pages run `53129463038`, Android Build run `53129463108`, and Windows Desktop Build run `53129463112`. This is a successful main-branch regression check, not a tagged release; the exact-version approval, tagged workflow, published asset checksum verification, and physical Windows acceptance gates remain unchanged.


## 2027-01-02 current status reconciliation

PR #68 (merge commit `18ebe1b2142a6886e4de1f5c542d0d9685a006d4`) corrected the isolated restore workflow. The merge push then completed all normal main-branch checks successfully:

- CI / verify: run [53248797923](https://github.com/dafi121207-rgb/dashpie/actions/runs/53248797923) — success.
- GitHub Pages build and deploy: run [53248797900](https://github.com/dafi121207-rgb/dashpie/actions/runs/53248797900) — build and deploy success.
- Android debug build: run [53248797949](https://github.com/dafi121207-rgb/dashpie/actions/runs/53248797949) — success; temporary artifact `dashpie-android-debug` (artifact `18445183617`).
- Windows desktop installer: run [53248797981](https://github.com/dafi121207-rgb/dashpie/actions/runs/53248797981) — success, including installer verification and automated silent install/launch/uninstall; temporary artifact `dashpie-windows-nsis` (artifact `18446210563`).

These are successful main-branch builds and a Pages deployment, not a tagged public release. The Android/Windows Actions artifacts are temporary CI outputs and are not substitutes for official versioned release assets. The CI distribution artifact expires 2027-01-09; Android and Windows build artifacts expire 2027-01-16 (UTC timestamps are recorded in Actions).

The owner has confirmed physical Windows acceptance (tray, notifications, offline/reconnect, autostart and sync) and Android/PWA acceptance. The remaining Phase 6 release steps are limited to approval of the exact public version tag, the tagged workflow run, validation of the signed release APK and unsigned Windows EXE from that tag, and download/checksum verification of the published assets. The Windows installer remains unsigned; do not describe it as Authenticode-signed.

The encrypted restore rehearsal was explicitly deferred for the current application-release path after repeated failures. Runs [53236013898](https://github.com/dafi121207-rgb/dashpie/actions/runs/53236013898), [53246882493](https://github.com/dafi121207-rgb/dashpie/actions/runs/53246882493), and the post-PR-#68 attempt [53250249402](https://github.com/dafi121207-rgb/dashpie/actions/runs/53250249402) did not complete a successful database restore. The latest run failed during application-schema restore because a database object already existed in the disposable local Supabase stack. The owner has chosen to stop retrying this workflow for the current application-release path. This deferral is **not** evidence of recoverability and does not close the separate Phase 5.9E recovery gate for future production DDL or write activation.

This was the pre-release snapshot. The current release outcome is recorded in the addendum below.


## Current release status — 2027-01-02

The owner approved the exact tag `v0.2.0`. GitHub Release [Dashpie v0.2.0](https://github.com/dafi121207-rgb/dashpie/releases/tag/v0.2.0) was published from commit `4c90478dabf9b0d8f3e00aca63b941bd48719db4`.

The tag-triggered workflow [53254459864](https://github.com/dafi121207-rgb/dashpie/actions/runs/53254459864) completed successfully:
- **Build Windows installer:** success; produced `Dashpie-Setup-v0.2.0-unsigned.exe` and its SHA-256 sidecar.
- **Build signed Android APK:** success; validated signing configuration, produced `Dashpie-v0.2.0-android.apk`, verified the APK signature and generated its SHA-256 sidecar.
- **Publish GitHub Release:** success; generated `SHA256SUMS.txt` and uploaded all five assets.

The Release API confirms all five assets are uploaded and exposes a SHA-256 digest for each. The combined manifest is published. A local-file comparison against the manifest is still recommended before installing or redistributing a separately downloaded copy. Do not describe the Windows EXE as Authenticode-signed.

The typo release `v.0.2.0` and its Git tag were removed. A fresh tag-list audit showed only `v0.2.0`; the correct release and assets remain intact.

The standard main-branch workflows for the release commit also succeeded: CI `53251825734`, Pages `53251825789`, Android Build `53251825790`, and Windows Desktop Build `53251825743`.

The encrypted restore rehearsal remains **deferred / not passed** by owner decision; do not rerun it as routine release work. This Phase 6 release completion does not authorize production schema migrations, Edge Function deployment, OAuth/DCR changes, MCP write grants, or positive production task writes.
