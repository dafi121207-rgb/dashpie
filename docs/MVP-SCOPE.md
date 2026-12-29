# Dashpie MVP Scope — v0.1.0

## Implemented in this source package
- React + TypeScript + Vite application shell.
- Responsive desktop/mobile workspace layout.
- Local persistence using IndexedDB via Dexie.
- Projects: create, edit, delete; name, description, status, priority, due date.
- Tasks: create, complete/reopen, delete; priority and due date.
- Notes: create, edit, delete; plain text with Markdown-friendly content.
- Five widget types: Project overview, Task list, Upcoming deadlines, Quick notes, Workspace status.
- Add/remove widgets; move up/down and toggle compact/wide in Customize mode.
- JSON backup export/import.
- Basic PWA manifest and service worker shell cache.
- Online/offline indicator.

## Explicitly not implemented
- User authentication and cloud database.
- Cross-device synchronization, durable outbox, idempotency, conflict resolution.
- Remote ChatGPT MCP/OAuth integration.
- Tauri desktop native wrapper and Capacitor Android native wrapper.
- Calendar month/week, analytics, attachments, reminders, collaboration.

## Acceptance checks for this local MVP
1. Create a project, refresh, and verify it remains.
2. Create a task, mark it done, refresh, and verify its state remains.
3. Create and edit a note, refresh, and verify content remains.
4. Add a widget, change its order/size, refresh, and verify layout remains.
5. Switch browser offline and verify existing local CRUD still works.
6. Export JSON, clear test data only after keeping the backup, import it, and verify restoration.

## Known limitations
- Data exists only in the current browser profile/device. Browser storage clearing can remove it.
- The status indicator reports network connectivity, not cloud-sync health.
- Widget ordering uses explicit up/down controls rather than freeform touch drag-and-drop.
- Native desktop and Android builds are not included in v0.1.0.
