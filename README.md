# Dashpie MVP — v0.1.0

Dashpie is a local-first, personal all-in-one workspace MVP.

## Included
- Responsive React + TypeScript workspace UI
- Local IndexedDB storage through Dexie
- Project, task, and Markdown-style quick note CRUD
- Widget library: add widgets, reorder in Customize mode, remove widgets
- Dashboard widget layout persisted locally
- Offline/online indicator
- JSON backup export and import
- PWA manifest and installable app shell groundwork

## Not included yet
- Supabase authentication and cloud sync (requires project URL, anon key, schema and RLS setup)
- Conflict resolution across devices
- Tauri desktop packaging and Capacitor Android native project
- ChatGPT MCP server/OAuth connection
- Calendar, collaboration, attachments, and notifications

These are intentionally staged after validating the local MVP. Online status currently indicates connectivity only; it does **not** mean cloud sync is connected.

## Run locally

Requirements: Node.js 20+ and npm.

```bash
npm install
npm run dev
```

Open the local URL printed by Vite. For a production build:

```bash
npm run build
npm run preview
```

## Data and privacy

Data is stored in the browser's IndexedDB on the current device. Clearing browser site data may erase it. Use **Export backup** regularly. The app does not send workspace data to an AI service or cloud server.

## Next engineering steps
1. Add a Vite PWA service worker and icons.
2. Implement Supabase Auth + Postgres schema + RLS.
3. Implement a durable outbox and idempotent sync protocol.
4. Add conflict UI and two-device sync tests.
5. Package desktop with Tauri 2 and Android with Capacitor.
6. Add a remote MCP server with OAuth and least-privilege tools.

## PWA notes
The MVP includes a basic service worker and web app manifest. Browser support for installing SVG-only icons varies; add generated 192x192 and 512x512 PNG icons before public distribution.
