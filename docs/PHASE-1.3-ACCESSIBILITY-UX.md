# Phase 1.3 — Accessibility & UX Pass

## Scope

A source-level keyboard and dialog audit of the existing PWA. This pass does not claim a new browser or screen-reader certification; manual verification on desktop and Android remains a release check.

## Changes

- Added a reusable dialog focus manager for the Widget Library, Backup & Restore, Trash, Global Search, and Sync Status dialogs.
- Dialog focus now starts at a sensible control, remains within the active dialog while tabbing, and returns to the invoking control after close.
- Global Search focuses its input through the shared dialog behavior, announces changing result content, and no longer relies on an unmanaged focus timeout.
- Sync Status reports a failed outbox-history read instead of leaving an unhandled promise rejection.
- Added a visible keyboard skip link and a programmatically focusable main content target.
- Changed dashboard switching from incomplete tab semantics to a labelled toggle-button group using `aria-pressed`.

## Preserved

- `DESIGN.md` and the existing visual token system.
- IndexedDB/Dexie schema and all persisted user data.
- Widget definitions, layout persistence, project/task/note behavior, sync queue, and service-worker behavior.
- Runtime dependencies.

## Verification boundaries

- TypeScript and automated tests are expected to run through the repository CI on this pull request.
- Manual checks still required: keyboard-only navigation in a real browser, dialog focus restoration across each opening control, screen-reader announcement behavior, and touch/mobile interaction on the Android device.
