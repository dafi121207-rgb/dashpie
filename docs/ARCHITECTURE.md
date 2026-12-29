# Dashpie Architecture — MVP

## Current local MVP

```text
React UI (Vite)
      |
Feature actions / view state
      |
Dexie repositories
      |
IndexedDB (projects, tasks, notes, widgets)
```

The UI reads and writes local data first. No network backend is configured. The service worker caches the application shell only; business data is stored in IndexedDB.

## Target architecture (later phases)

```text
PWA / Tauri Desktop / Capacitor Android
                  |
          Shared React + Domain
                  |
          Local Dexie Database
                  |
           Sync Outbox Worker
                  |
       Authenticated Sync API
                  |
        Supabase Postgres + RLS
                  |
        Remote MCP API Gateway
                  |
                ChatGPT
```

## Architectural constraints
- UI components must not access Supabase directly.
- Domain repositories must support local-first reads/writes.
- Cloud sync must be idempotent and version-aware.
- ChatGPT must call a scoped backend/MCP API, never connect directly to the database.
- Platform-specific APIs must be isolated behind adapters.
