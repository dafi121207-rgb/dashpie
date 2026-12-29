# Phase 0 Audit Report — Dashpie v0.1.0 Baseline

**Date:** 29 December 2026  
**Repository:** `https://github.com/dafi121207-rgb/dashpie.git`  
**Audited Commit:** `d6a29ad` (`docs: align PRD with Dashpie visual design system`)  
**Environment:** Node.js `v22.23.5`, npm `12.2.2`, Linux VM, Chromium preview at `http://127.0.0.1:4173`

## 1. Repository Structure & Dependencies

- Source files present: `index.html`, `vite.config.ts`, `tsconfig.json`, `tsconfig.app.json`, `package.json`, `src/main.tsx`, `src/db.ts`, `src/App.tsx`, `src/style.css`, `public/icon.svg`, `public/manifest.webmanifest`, `public/sw.js`.
- Documentation present: `README.md`, `DESIGN.md`, `.agents/skills/taste-design/SKILL.md`, and `docs/{PRD,ROADMAP,ARCHITECTURE,MVP-SCOPE,DATABASE,SYNC-PROTOCOL,CHATGPT-INTEGRATION,RELEASES,SECURITY,GETTING-STARTED}.md`.
- **Missing lockfile:** `package-lock.json` was not tracked in git. Clean `npm install` generated it.
- **Dependencies audited (`package.json`):**
  - Runtime: `dexie@^4.0.11`, `lucide-react@^0.468.0`, `react@^19.0.0`, `react-dom@^19.0.0`
  - Dev: `@types/react@^19.0.0`, `@types/react-dom@^19.0.0`, `@vitejs/plugin-react@^4.3.4`, `typescript@~5.7.2`, `vite@^6.0.5`
  - Security audit: `npm audit` reported **0 vulnerabilities** (70 packages installed).
  - Note: npm warned that `esbuild@0.25.12` postinstall script was blocked by `allowScripts`, though Vite built cleanly.
- **Missing scripts:** No `test` script, no `lint` script.

## 2. Typecheck & Production Build

| Command | Result | Details |
|---|---|---|
| `npm install` | PASS | 70 packages added, 0 vulnerabilities, generated `package-lock.json` |
| `npm run typecheck` | PASS | `tsc -b --pretty` exited 0 with no errors |
| `npm run build` | PASS | `dist/index.html` (0.54 kB), `dist/assets/index-*.css` (3.03 kB), `dist/assets/index-*.js` (336.33 kB) in 2.46s |

Note: `tsconfig.app.json` has `strict: true`, but `noUnusedLocals` and `noUnusedParameters` are `false`.

## 3. Runtime & Acceptance Verification

Tested against `vite preview` serving the production build at `http://127.0.0.1:4173`:

| Check | Status | Evidence / Notes |
|---|---|---|
| Initial load (`1280×800`) | PASS (with 1 error) | HTTP 200, title `"Dashpie — Workspace"`. Console error: `404` on `/favicon.ico` (`index.html` lacks `<link rel="icon" href="/icon.svg">`). |
| Manifest | PASS | `/manifest.webmanifest` returned HTTP 200. |
| Service worker | PARTIAL | Registered via `src/main.tsx`; no registration errors seen, but `public/sw.js` does not pre-cache `/icon.svg`, does not check `response.ok` before caching, and uses cache-first without update strategy. Browser harness could not directly inspect `navigator.serviceWorker.getRegistrations()`. |
| Project Create & Delete | PASS | Added `"Audit Project Alpha"`, stat updated `0 → 1`, deleted back to `0`. |
| Task Create, Toggle Done, Delete | PASS | Added `"Audit Task One"`, toggled Done (check icon + strikethrough, stat `0 → 1`), deleted back to `0`. |
| Note Create & Delete | PASS | Added `"Audit Note"` (`"Line 1\nLine 2"`), line breaks preserved, stat `0 → 1`, deleted back to `0`. |
| IndexedDB reload persistence | PASS | Full reload preserved project, completed task, and multiline note with stats `1 / 1 / 1`. |
| Export backup | PASS | Downloaded `dashpie-backup.json` (709 bytes). Note: `URL.revokeObjectURL` is called synchronously after `a.click()`, and payload lacks `exportedAt`. |
| Import / restore backup | FAIL (Missing) | No import/restore UI or validation exists in v0.1.0. |
| Edit / Update CRUD | FAIL (Missing) | No edit UI for projects, tasks (beyond Done/Todo toggle), or notes. No archive or soft-delete. |
| Widgets / Modular Dashboard | FAIL (Missing) | `db.widgets` table exists in `src/db.ts` and is exported in backup, but is never read or rendered. |
| Global search / Deadlines / Markdown | FAIL (Missing) | None implemented in v0.1.0. |
| Mobile layout (`390×844`) | PARTIAL | No body horizontal overflow, but top `<aside>` nav bar overflows internally with horizontal scrollbar (`Notes` and `Export backup` off-screen). |
| Narrow mobile layout (`320×640`) | FAIL | Document-level horizontal overflow (`15px`), `Tasks` nav button clipped, `"Offline-first · Local storage"` and right stat card edge touch/clip, `"Tasks completed"` wraps awkwardly. |

## 4. Source vs. Docs & `DESIGN.md` Gaps

1. **Architecture gap (`docs/ARCHITECTURE.md`):** `src/App.tsx` accesses `db.*` directly instead of going through a domain/repository layer.
2. **Data model gap (`docs/DATABASE.md`):** Missing `dashboards`, `widget_instances` layout/config, `sync_mutations` outbox, `sync_state`, `device_sessions`, `audit_events`, and soft-delete/version fields (`version`, `deletedAt`).
3. **UI defect:** `src/App.tsx` renders `<FolderKanban />` for both `Home` and `Projects` tabs and omits `key` props in the icon array literal.
4. **Accessibility gaps:** Icon-only buttons lack `aria-label`; inputs lack `<label>` elements; no visible `:focus-visible` outlines.
5. **Major `DESIGN.md` mismatches in v0.1.0:**
   - Uses old `#10131b` blue-black background and `#a995ed` purple accent instead of `canvas` (`#090A0B`), `surface-1` (`#171819`), `accent-lime` (`#B8E65A`), and `status-orange` (`#E8A23B`).
   - Loads `DM Sans` and `Manrope` from Google Fonts CDN instead of offline-safe `Barlow Condensed`, `Geist`, and `Geist Mono` stacks with system fallbacks.
   - Uses emoji pie icon in brand and `public/icon.svg` (explicitly banned by `DESIGN.md` §9).
   - Uses `100vh` instead of `100dvh` and lacks safe-area insets for Android.
   - Uses `10px`/`11px` metadata text (below `DESIGN.md` `12px` minimum).
   - Uses three equal stat cards instead of the asymmetric 12-column analytics-cockpit layout.
   - Mobile nav is a cramped scrollable top strip instead of a compact top bar + bottom navigation.
6. **PWA & Theme mismatch:** `index.html` and `public/manifest.webmanifest` use `#10131b` theme/background colors and `icon.svg` uses `#282238` + emoji.

## 5. Recommended Next Steps

Phase 0 validation is complete with reproducible baseline evidence. Proceed to **Phase 1 — Personal PWA Core** (keeping data backward-compatible with v0.1.0 IndexedDB via versioned Dexie schema migration):

1. Introduce a clean domain & repository layer (`src/domain/`, `src/repositories/`) with Dexie schema v2 migration (preserving all existing v1 `projects`, `tasks`, `notes`, `widgets` rows).
2. Add full CRUD (create, read, edit/update, archive/soft-delete with restore), Markdown notes with safe preview, Deadlines view, Global Search, and backup Export/Import with validation & preview.
3. Build the real modular dashboard engine: widget registry, widget library, add/remove/reorder (drag + keyboard accessible)/resize/configure widgets, persisted layout, and honest empty states.
4. Add offline-first foundation ready for Phase 2 cloud sync: `sync_mutations` durable outbox, unique `clientMutationId`, `version`, `deletedAt` tombstones, `syncStatus`, `deviceId`, and pluggable sync adapter interface (without breaking offline local-only mode).
5. Rebuild the UI strictly following `DESIGN.md` (charcoal palette, lime accent, orange status, condensed display + Geist/mono tabular numerals, 12-column asymmetric desktop grid, bottom nav on mobile, 44px touch targets, WCAG AA contrast, reduced motion, no emojis as UI icons, no fake metrics).
6. Add automated unit/integration tests (Vitest + fake-indexeddb), fix `/favicon.ico` 404, harden `public/sw.js`, and configure GitHub Actions CI for PRs (`typecheck`, `test`, `build`).
