# Dashpie Build and Release Policy

## Where files belong

| Output | Store it in | Why |
|---|---|---|
| Windows `.msi` / NSIS `.exe` | GitHub Releases assets | Direct installer download |
| Android signed `.apk` | GitHub Releases assets | Direct install on personal Android phone |
| Android `.aab` | GitHub Releases only as build record; upload to Play Console if Play Store is selected | Store publishing format |
| Temporary test binaries/logs | GitHub Actions workflow artifacts | CI review and short-term testing |
| Docker image / npm / NuGet package | GitHub Packages (only if actually needed) | Registry distribution, not desktop/mobile installer downloads |

## Version/tag conventions
Use SemVer-style tags: `v0.2.0`, `v0.3.0`, `v1.0.0`. Never overwrite a published binary under the same version tag.

## CI workflow design
1. Pull request and main branch: install locked dependencies, lint/typecheck, unit/integration tests, PWA build.
2. Version tag `v*`: build platform outputs.
3. Windows: use Windows runner for Tauri installer; attach `.msi` and/or NSIS `-setup.exe`.
4. Android: use Java + Android SDK; build signed release APK. Build AAB only if required later.
5. Signing key, keystore password, alias, OAuth secrets and Supabase service-role key live only in GitHub Actions Secrets/Variables as appropriate.
6. Generate SHA-256 checksums and a release notes file.
7. Upload installers, APK and checksums to a GitHub Release. Keep CI artifacts separate.
8. Download each published asset and smoke-test before calling the release verified.

## Android signing
Create a release keystore dedicated to Dashpie. Back it up in a secure offline location and never commit it or its passwords. Losing the signing key can prevent seamless upgrades of the installed app. Do not distribute an unsigned debug APK as a stable release.

## Windows installation
Prefer a per-user installer for this personal project; avoid requiring administrator rights unless there is a clear need. Test install, update and uninstall.

## References
- https://docs.github.com/en/repositories/releasing-projects-on-github/managing-releases-in-a-repository
- https://docs.github.com/en/actions/concepts/workflows-and-actions/workflow-artifacts
- https://v2.tauri.app/distribute/windows-installer/
- https://capacitorjs.com/docs/v8/basics/workflow


## Current Windows desktop build

- Phase 3 uses a Tauri 2 Rust shell and a Windows `windows-latest` GitHub Actions runner.
- NSIS builds are per-user and do not require elevation by default.
- Pull request and main branch builds are temporary Actions artifacts, not stable public releases.
- Current personal builds are not Authenticode-signed. Add a certificate and protect its private key in repository Actions secrets before distributing signed production installers.
- Tauri's updater is not enabled yet because it requires a generated public key and a securely stored private signing key. Do not enable updater artifacts without preserving that key.
