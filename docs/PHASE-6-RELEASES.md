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

- [ ] Run the workflow from a real version tag after confirming all four Android signing secrets are present and valid.
- [ ] Confirm Windows and Android jobs succeed from the same tag.
- [ ] Download the published EXE and APK from the GitHub Release and verify `SHA256SUMS.txt`.
- [ ] Install and smoke-test the Windows installer and Android APK on the owner's physical devices.
- [ ] Add/verify release installation instructions and disclose that the Windows installer is unsigned until Authenticode signing is separately configured.

## Current status

The tag-triggered workflow and version metadata support are merged into `main` by PR #44 (merge commit `a6f2ef485dae57e56abf765b1e150559049cb177`). The PR-head CI, Windows Desktop Build, and Android Build all passed. The post-merge `main` CI, Windows Desktop Build, Android Build, and GitHub Pages workflows also completed successfully (Actions runs `53115539775`, `53115539823`, `53115539770`, and `53115539873`). These checks validate the normal main-branch builds; they do not exercise the tag-triggered release workflow. No version tag has been pushed and no public release has been created.
