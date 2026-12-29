# Dashpie Architecture — Personal Single-Owner

## Current prototype
React UI (Vite) → local actions → Dexie/IndexedDB. This is a local prototype only; no cloud sync or MCP server is connected.

## Target architecture

```text
PWA / Tauri Windows / Capacitor Android
                 |
        Shared React + domain layer
                 |
       Local repository + sync outbox
                 |
      Authenticated sync/application API
                 |
         Owner's cloud database
                 ^
                 |
        Dashpie Remote MCP Server
                 ^
                 |
       ChatGPT web custom plugin (eligible account)
```

## Design rules
- Single pre-provisioned owner; no teams, public signup, or multi-user roles.
- Every cloud operation is scoped to the immutable owner ID. RLS/server authorization must enforce this, not merely hide UI.
- Local-first reads/writes. Cloud sync is asynchronous, retry-safe and idempotent.
- UI and widgets call domain services; they never access Supabase directly.
- MCP invokes the same domain/application services, never direct database credentials.
- ChatGPT is optional and does not run inside the Dashpie Android APK or Windows app.
- Platform-specific APIs are behind adapters. Start with Dexie/IndexedDB; evaluate SQLite adapters for native shells only when tests justify complexity.
- Separate local storage from cloud canonical state. Offline CRUD must not depend on MCP.

## ChatGPT integration constraint
A ChatGPT custom MCP plugin is a separate server integration, not part of the APK/MSI. OpenAI's current documented support is ChatGPT web for Business and Enterprise/Edu; mobile custom MCP is not supported. See docs/CHATGPT-INTEGRATION.md.
