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

## Verification still required

- [ ] Obtain explicit owner approval for the exact version tag to publish; pushing a matching tag immediately triggers public release publication.
- [ ] Run the workflow from that real version tag and confirm all four Android signing secrets are present and valid without exposing their values.
- [ ] Confirm Windows and Android release jobs succeed from the same tag and the publish job creates the expected assets.
- [ ] Download the published EXE and APK from the GitHub Release and verify `SHA256SUMS.txt`.
- [x] Complete physical Windows application acceptance (owner-confirmed 2027-01-01): tray behavior, test notification, offline/reconnect, autostart and Supabase sync. This does not replace tagged-release artifact installation/checksum verification. The Windows installer remains unsigned until Authenticode signing is separately configured.

Completed acceptance and documentation:
- [x] Owner-confirmed physical Android and PWA validation is complete (recorded in PR #46).
- [x] Add end-user installation instructions for Windows EXE, Android APK, and browser-installed PWA, including checksum and unsigned-installer guidance (PR #47; see `docs/INSTALLATION.md`).
- [x] Windows CI installer packaging and automated install/launch/uninstall smoke test passed on the main-branch build before this documentation update.

## Current status

The tag-triggered workflow and version metadata support are merged into `main` by PR #44 (merge commit `a6f2ef485dae57e56abf765b1e150559049cb177`). PR #46 records owner-confirmed Android/PWA physical acceptance. PR #47 adds the end-user installation guide and updates the README. The PR #47 merge commit is `1c6044e96ae58ff7e4ff50244c9d9c957debbe85`.

PR #48 (merge commit `d508c0c6dfd3bbb6264aba5c88c86e4f6ce3b2c6`) reconciled the Phase 6 status. PR #49 (merge commit `a06c344df285a9a45814b4936e74f626212f2017`) recorded the successful post-merge checks for PR #48. The PR #49 head checks all passed: PWA verification/build, Windows installer build plus automated silent install/launch/uninstall smoke test, and Android debug build. After PR #49 merged on 2027-01-01, all four main-branch workflows also completed successfully: CI run `53123501012`, Windows Desktop Build run `53123501030`, Android Build run `53123501025`, and GitHub Pages deployment run `53123500990`.

These normal main-branch checks do not exercise the tag-triggered release workflow. The repository currently has no published GitHub Release and no version tag has been intentionally pushed. Public release remains gated on explicit owner approval of the exact version tag, validation of the Android signing secrets through Actions without exposing their values, successful tagged release jobs, published-asset checksum verification, and physical Windows installer acceptance.


PR #50 (merge commit `eecf415acfa7811bae53eee556b6e9dbcd798132`) and PR #51 (merge commit `5eef9f9fa3ea0659507a76ca536dab9c823252f4`) completed the subsequent documentation reconciliations. PR #51's post-merge main-branch workflows all completed successfully on 2027-01-01: CI verify run `53126036652`, GitHub Pages build/deploy run `53126036664`, Android Build run `53126036673`, and Windows Desktop Build run `53126036675`. These results confirm the ordinary main-branch build/deployment pipeline remains green; they do not satisfy the separate tagged-release or physical Windows acceptance gates above.

PR #54's post-merge main-branch workflows also completed successfully on 2027-01-01: CI run `53129463000`, GitHub Pages run `53129463038`, Android Build run `53129463108`, and Windows Desktop Build run `53129463112`. This is a successful main-branch regression check, not a tagged release; the exact-version approval, tagged workflow, published asset checksum verification, and physical Windows acceptance gates remain unchanged.
