# Dashpie installation guide

This guide distinguishes the three ways to use Dashpie. A Windows desktop installer is an `.exe`; an Android package is an `.apk`; the PWA is installed from the browser and does not require an APK.

## Current distribution status

The tag-driven release workflow is implemented, but no public version tag has been approved or published yet. Until a GitHub Release appears on the repository's Releases page, there is no official versioned EXE/APK download. GitHub Actions artifacts are temporary build outputs for CI verification, not stable public releases.

When a release is published, download assets only from:
https://github.com/dafi121207-rgb/dashpie/releases

## Windows desktop

1. Open the Dashpie GitHub Release and download the asset named `Dashpie-Setup-vX.Y.Z-unsigned.exe`.
2. Before running it, verify the file against the matching `SHA256SUMS.txt` entry. In PowerShell, from the download folder, run:

   ```powershell
   Get-FileHash .\Dashpie-Setup-vX.Y.Z-unsigned.exe -Algorithm SHA256
   ```

   Compare the displayed hash with the exact EXE line in `SHA256SUMS.txt`. Do not install if it differs.
3. Run the installer and follow the per-user setup prompts.
4. Windows may show SmartScreen / unknown-publisher warnings because the installer is not Authenticode-signed. This warning is not proof that a file is safe. Proceed only when the download came from the official release and the checksum matches.
5. Launch Dashpie from the Start menu. Closing its main window hides it in the system tray; use the tray menu's **Quit Dashpie** command to exit fully.

To uninstall, open **Windows Settings → Apps → Installed apps**, select Dashpie, and choose **Uninstall**. Export a Dashpie data backup before uninstalling or changing devices.

## Android

1. Download `Dashpie-vX.Y.Z-android.apk` from the official GitHub Release.
2. Verify its SHA-256 hash against the APK entry in `SHA256SUMS.txt` before installing.
3. Open the APK on the Android device. If Android asks, allow installation from that specific browser or file manager, then complete the installation.
4. Open Dashpie and sign in with the existing owner account.

The release APK is signed by the configured Android release key. Keep the same signing identity for future upgrades; an APK signed by a different key cannot update the installed app in place. Never share the APK signing key or passwords.

## PWA (browser installation)

1. Open https://dafi121207-rgb.github.io/dashpie/ in Chrome or another supported browser.
2. Sign in and allow the app to finish syncing.
3. In the browser menu, choose **Install app** or **Add to Home screen** when offered.
4. Launch Dashpie from the new home-screen icon.

The PWA is browser-based; it is not an APK and does not install the Windows desktop shell.

## Data and recovery

- Dashpie is a single-owner app. Keep account credentials private.
- Export a fresh in-app backup before reinstalling, switching devices, or performing recovery.
- A local JSON restore is local to that installation; it does not itself upload imported records to Supabase. Allow normal cloud sync to complete before relying on another device.
- Do not uninstall or clear browser/app data as a troubleshooting shortcut when unsynced local changes may exist.
- If sync reports conflicts or errors, preserve the local data and follow the in-app recovery path rather than deleting storage.

## Troubleshooting

- **Checksum mismatch:** delete the file and download it again from the official release. Do not run it.
- **Windows publisher warning:** current EXE releases are unsigned. Verify the official source and SHA-256 before deciding whether to proceed.
- **Android cannot install:** confirm the APK download completed, the checksum matches, and Android permits installs from the app used to open the APK.
- **PWA does not appear installable:** open the deployed HTTPS URL in a supported browser and use its menu; browser install prompts vary by platform.
- **Sign-in or sync issue:** check connectivity and preserve local data. Do not reset the app or revoke sessions as an initial troubleshooting step.
