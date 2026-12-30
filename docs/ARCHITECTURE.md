# Dashpie Architecture — Personal Single-Owner

## Current runtime architecture

```text
                 Shared React + Vite UI
                         |
              Domain services and models
                         |
             Workspace repositories (Dexie)
                         |
              Local mutation outbox
                         |
          Supabase Auth + owner-scoped RPCs
                         |
               Supabase database

       Web PWA                         Windows desktop                    Android app
  Browser + service worker          Tauri 2 + WebView2               Capacitor 8 + WebView
  PWA cache / offline shell         Native window + tray             Native status bar + splash
                                   Global shortcut + native          Android back + lifecycle
```

The PWA and Windows desktop shell use the same React application, Dexie schema, domain services, authentication and sync protocol. Tauri adds operating-system features; it does not create a second workspace data store or bypass the existing repository/service boundary.

## Platform adapters

- `src/platform/desktop.ts` is the frontend boundary for Tauri-only APIs.
- `src/platform/android.ts` is the frontend boundary for Capacitor Android APIs.
- `src/services/sessionPersistence.ts` keeps browser sessions in localStorage and migrates Android native sessions into the Capacitor secure-storage adapter only after verifying the encrypted write.
- The adapter detects the Tauri runtime before reading `window.__TAURI__`; normal browsers and the Android PWA do not call native plugin APIs.
- Tauri uses the custom asset protocol and does not register the PWA service worker.
- Capacitor Android loads the built `dist/` bundle and also skips PWA service-worker registration; native asset delivery is managed by Capacitor.
- Desktop-specific behavior: close-to-tray, tray menu, global quick-search shortcut, autostart and deadline notifications.
- Browser behavior remains the existing PWA and is not changed by desktop preferences.
- The Android shell shares existing Dexie repositories and Supabase sync services; app resume refreshes local state and requests retry-safe sync.
- Android owner sessions use `@aparajita/capacitor-secure-storage` 8.x (Android Keystore-backed AES-GCM). Native code fails closed if secure storage is unavailable; it never falls back to writing a new token into plaintext localStorage.
- Android OS backup is disabled because the secure-storage encryption key is device-bound. Use Dashpie's explicit workspace backup or cloud sync for data recovery.

## Desktop security

- Tauri uses a dedicated capability manifest with only the core window, autostart, notification and global-shortcut permissions required by the app.
- The desktop CSP allows the local app asset protocol, Tauri IPC and the existing Supabase project endpoint only.
- No shell, arbitrary filesystem, process-spawn or service-role/database-secret capability is granted to the frontend.
- The desktop runtime has a per-user installer target and keeps local workspace data in the same IndexedDB-backed application origin.

## Design rules

- Single pre-provisioned owner; no teams, public signup, or multi-user roles.
- Every cloud operation is scoped to the immutable owner ID. RLS/server authorization enforces this.
- Local-first reads/writes. Cloud sync is asynchronous, retry-safe and idempotent.
- UI and widgets call domain services; they never access Supabase directly.
- Platform-specific APIs stay behind adapters.
- Separate local storage from cloud canonical state. Offline CRUD must not depend on MCP.
- ChatGPT is optional and does not run inside the Windows app or Android app.

## ChatGPT integration constraint

A ChatGPT custom MCP plugin is a separate server integration, not part of the APK/MSI. See `docs/CHATGPT-INTEGRATION.md`.
