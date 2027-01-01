# Phase 3 — Windows Desktop Application

## Architecture decision (3.0)

Dashpie uses Tauri 2 as a native Windows shell around the existing React + Vite application. The domain layer, Dexie repository, sync outbox, owner authentication and Supabase protocol remain shared with the PWA. Tauri provides native window, tray, global-shortcut, notification and autostart integration.

- No second workspace database is introduced.
- No Supabase schema or cloud data is changed.
- The desktop runtime does not register the PWA service worker.
- Native-only APIs are isolated in `src/platform/desktop.ts`; the web PWA checks runtime availability before using them.
- Tauri uses its own secure asset protocol and a restricted CSP for the configured Supabase endpoint.
- The desktop installer is per-user and does not require administrator privileges.

## Phase 3.1 — Tauri 2 runtime

- `src-tauri/` contains the Tauri Rust application, build script, configuration and capability manifest.
- The existing Vite frontend is built to `dist/` and loaded by Tauri.
- `npm run tauri:dev` starts the desktop development runtime.
- `npm run tauri:build` generates application icons and produces the Windows bundle.
- Tauri CLI is pinned to 2.13.1. The native plugins are resolved by Cargo within Tauri v2.

## Phase 3.2–3.3 — Native window, tray and shortcuts

- The main window starts at 1440×900 with a 960×640 minimum.
- Closing the window hides the app rather than terminating the process.
- The system tray contains Open Dashpie and Quit Dashpie.
- `Ctrl+Shift+Space` restores/focuses Dashpie and opens global search.
- Desktop settings expose minimize and maximize controls.

## Phase 3.4 — Native notifications

- Tauri's notification plugin is enabled for Windows.
- Deadline reminders are opt-in and request notification permission only when enabled.
- Tasks due today or tomorrow are checked every 30 minutes while the desktop app is running.
- Each task/date reminder is deduplicated locally. Notifications never change task records.

## Phase 3.5 — Startup and background behavior

- Autostart is opt-in and configurable from Desktop Settings.
- The app stays resident in the tray when its main window is closed.
- The user must select Quit Dashpie from the tray menu to end the process.
- The PWA remains unaffected and never registers desktop startup behavior.

## Phase 3.6–3.7 — Installer and validation

- GitHub Actions uses a Windows runner to compile the Rust runtime and build a per-user NSIS `-setup.exe`.
- The workflow verifies the installer exists and records a SHA-256 checksum.
- The workflow performs a silent install, launches the installed executable, confirms the process remains alive, then uninstalls it.
- CI uploads the installer and generated Cargo lockfile as a temporary workflow artifact. It does not publish a stable GitHub Release.
- The installer is not Authenticode-signed yet; Windows SmartScreen may show an unknown-publisher warning. Do not describe it as a signed production release.

## Local development requirements

- Node.js 22+ and npm.
- Rust stable (Tauri's current official global-shortcut, autostart and notification plugins require Rust 1.94+).
- Windows: Microsoft C++ Build Tools with Desktop development with C++, plus Microsoft Edge WebView2 Runtime.
- Use `npm run tauri:dev` or `npm run tauri:build`.

## Verification boundary

GitHub Actions validates compilation, bundling, installer install/launch/uninstall and the web test suite. Physical Windows acceptance is now owner-confirmed complete (2027-01-01): tray behavior, test notification delivery, offline/reconnect behavior and Supabase synchronization were exercised. The owner also confirmed Windows↔Android data synchronization and recovery after reconnect. Autostart was included in the completed physical acceptance checklist. This records application behavior only; it does not certify a tagged public release or Authenticode signing.
