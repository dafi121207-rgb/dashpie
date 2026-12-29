# Dashpie MVP Scope — Prototype v0.1.0

## Current prototype baseline
- React + TypeScript + Vite application shell.
- Basic responsive workspace surface.
- Dexie/IndexedDB local data layer.
- Starter project, task and note flows.
- Basic manifest/service worker scaffold.
- No cloud sync, authentication, MCP integration, Windows installer or Android APK.

## Must be validated before calling it a usable MVP
1. Clean install and `npm run build` / `npm run typecheck`.
2. Confirm project/task/note CRUD really persists after reload.
3. Confirm import/export backup restores data correctly.
4. Confirm offline mode and service-worker behavior.
5. Test mobile layout and accessible controls.
6. Add automated tests for core operations.

## Next implementation milestones
- Build proper dashboard/widget CRUD and layout persistence.
- Add owner-only authentication and private cloud storage.
- Build offline outbox/sync and conflict handling.
- Package Windows with Tauri 2 and Android with Capacitor.
- Add a separate remote MCP server for ChatGPT web only where the owner's account is eligible.

The v0.1.0 source package is a prototype baseline. It is not yet a verified cross-device/offline release.
