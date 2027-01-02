# Dashpie

**A private, single-owner all-in-one workspace for one Windows laptop and one Android phone.**

Dashpie combines dashboards/widgets, projects, tasks, Markdown notes, deadlines, offline-first local data, and owner-scoped cloud synchronization.

## Current status

**Functional status: 100% complete for the current single-owner scope.** Core PWA, Windows, Android, sync, release and selected OpenBot workflows have passed automated and owner-confirmed acceptance. Optional operational follow-ups are explicitly deferred; see [Finalization Status](docs/FINALIZATION-STATUS-2027-01-02.md).

- **Web:** offline-first PWA deployed with Supabase owner authentication, cloud push/pull, conflict resolution, device management and sync activity UI.
- **Windows:** Tauri 2 desktop app. The official v0.2.0 per-user NSIS installer is published; it is **not Authenticode-signed**. Windows installation, uninstall and device acceptance have been owner-confirmed.
- **Android:** Capacitor 8 app. The official v0.2.0 APK is signed with the configured Android release key; Android/PWA device acceptance has been owner-confirmed.
- **Release:** [Dashpie v0.2.0](https://github.com/dafi121207-rgb/dashpie/releases/tag/v0.2.0) contains the Windows installer, signed Android APK, per-file SHA-256 sidecars and a combined `SHA256SUMS.txt` manifest. Verify downloaded files against the manifest before installing.
- **AI:** optional remote MCP server v4 for compatible clients. OpenBot has passed owner-confirmed end-to-end project read/create/update tests, including mobile sync. Claude and Gemini CLI setup paths are documented but have not been validated end-to-end. Dashpie remains fully usable without AI clients.

## Web PWA

Open the hosted PWA:

https://dafi121207-rgb.github.io/dashpie/

Local development:

```bash
npm ci
npm run dev
```

Verification:

```bash
npm run typecheck
npm test
npm run build
```

## Windows desktop (Tauri 2)

Requirements:
- Node.js 22+ and npm.
- Rust stable (Tauri v2 desktop plugins currently require Rust 1.94+).
- Microsoft C++ Build Tools with the Desktop development with C++ workload.
- Microsoft Edge WebView2 Runtime (already present on supported Windows 10/11 installations).

Start the native development app:

```bash
npm ci
npm run tauri:dev
```

Build the per-user NSIS installer:

```bash
npm run tauri:build
```

The generated installer is placed under `src-tauri/target/release/bundle/nsis/`. The Windows CI workflow also uploads the installer as a temporary artifact. Current builds are not Authenticode-signed.

## Desktop behavior

- Closing the main window hides Dashpie in the system tray.
- The tray menu provides Open Dashpie and Quit Dashpie.
- `Ctrl+Shift+Space` brings Dashpie forward and opens global search.
- Autostart and deadline notifications are opt-in from Desktop Settings.
- Tauri does not register the web PWA service worker.

## Android (Capacitor 8)

Requirements:
- Node.js 22+ and npm.
- Android Studio 2025.2.1 or newer, Android SDK API 24+, and the JDK installed by Android Studio.

Create the native project once, sync web assets after frontend changes, and open it in Android Studio:

```bash
npm ci
npm run android:init
npm run android:sync
npm run android:open
```

The regular Android CI workflow builds a debug APK with the default debug key. The official v0.2.0 release APK is built separately by the tag-driven release workflow and signed with the configured private release key. On Android, owner sessions are stored with the Android Keystore-backed secure-storage adapter; PWA and Windows sessions remain in their platform storage. Capacitor Android has a different local WebView origin from the hosted PWA. Finish cloud sync on the PWA before signing in to Android; the existing JSON restore is local-only and does not upload imported records to Supabase. Android OS app backup is disabled to avoid restoring device-bound encrypted session data without its Keystore key.

## Data and security

- Local workspace data remains in Dexie/IndexedDB and is not reset by desktop packaging.
- The Tauri shell shares the existing React services, local outbox, Supabase auth and sync protocol.
- Cloud access remains owner-scoped and enforced by Supabase RLS/RPCs.
- Browser code contains only the Supabase URL and publishable key. Never add a service-role key, database password or signing private key to a `VITE_*` variable or repository.
- Export backups regularly and keep them private.

## Product documentation

- [Design System](DESIGN.md)
- [Product Requirements](docs/PRD.md)
- [Personal Roadmap](docs/ROADMAP.md)
- [Architecture](docs/ARCHITECTURE.md)
- [Phase 2.8 validation](docs/PHASE-2.8-CROSS-DEVICE-VALIDATION.md)
- [Phase 3 Desktop](docs/PHASE-3-DESKTOP.md)
- [Phase 4 Android](docs/PHASE-4-ANDROID.md)
- [Database Model](docs/DATABASE.md)
- [Offline Sync Protocol](docs/SYNC-PROTOCOL.md)
- [Build and Releases](docs/RELEASES.md)
- [End-user Installation Guide](docs/INSTALLATION.md)
- [Finalization Status (2027-01-02)](docs/FINALIZATION-STATUS-2027-01-02.md)
- [Security Notes](docs/SECURITY.md)
- [MCP Client Setup (Claude, Gemini CLI, OpenBot, and others)](docs/MCP-CLIENTS.md)
- [OpenBot production MCP acceptance (2027-01-02)](docs/PHASE-5.9F-OPENBOT-ACCEPTANCE-20270102.md)
- [ChatGPT-specific MCP notes](docs/CHATGPT-INTEGRATION.md)

## Privacy model

Dashpie is designed for one owner. No teams, public signup or shared workspaces are planned. Each cloud operation is bound to the owner's identity. AI clients are optional and receive only the data requested through their individually authorized MCP connection.
