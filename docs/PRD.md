# Dashpie — Product Requirements Document
**Version:** 0.2.0  
**Updated:** 29 December 2026  
**Status:** Personal product specification; implementation is a prototype and must be validated.

## 1. Product definition

Dashpie is a private, single-user, all-in-one workspace for one owner using their own Windows laptop and Android phone. It combines modular dashboards, projects, tasks, notes, agenda/deadlines, offline-first storage, and cloud sync across the owner's devices.

Remote MCP integration is an optional external control surface: compatible AI clients can read and, after an owner enables that OAuth client, create/update selected Dashpie tasks. Dashpie must remain fully usable as a standalone app even when no AI client is connected.

## 2. Confirmed product decisions

| Area | Decision |
|---|---|
| Product | Dashpie |
| Purpose | Personal all-in-one workspace |
| Owner model | One owner only; private personal use |
| Devices | Windows laptop + Android phone; PWA remains useful for browser access |
| Data | Offline-first local database + owner's cloud sync |
| AI | Any compatible remote MCP client (e.g. Claude, Gemini CLI, OpenBot, or ChatGPT where supported); no separate LLM and no provider API usage from the app |
| Budget | Free-first; paid services only after explicit cost review |
| Source of truth | This PRD and technical decisions in this repository |

### Explicit non-goals

- No public SaaS, subscriptions, billing, public sign-up, teams, collaboration, invitations, shared workspaces, RBAC for multiple users, or public widget marketplace.
- Android Home Screen Widget is a native Android AppWidgetProvider surface outside the app UI; it is distinct from configurable dashboard widgets rendered inside Dashpie.
- No built-in AI chat/model.
- No automatic upload of the whole workspace to any AI client.
- No assumption that every AI product surface supports remote MCP; support must be checked per client and surface.
- No assumption that the owner's current plan supports every vendor's custom MCP surface.

## 3. Users and core flows

**Only user:** the owner, on their own trusted devices.

1. Open Dashpie on Windows or Android.
2. Add and manage projects, tasks, notes, dashboard widgets, and deadlines.
3. Continue editing locally when offline.
4. Sync changes securely when the device reconnects.
5. Connect a supported MCP client (for example Claude, Gemini CLI, or OpenBot), authorize its separate OAuth client, and ask it to inspect or modify explicitly authorized workspace data.
6. Download signed Windows/Android builds from this private GitHub repository's Releases page.

## 4. Functional scope

### P0 — reliable personal workspace

- One-owner bootstrap / sign-in; no public registration UI.
- Dashboard CRUD and widget registry.
- Add, remove, reorder, resize, and configure widgets; persist layout by device/breakpoint where useful.
- Project CRUD, archive, status, priority, and due date.
- Task CRUD, completion, priority, due date, project relation.
- Markdown-friendly notes and basic search.
- Offline reads/writes for already-cached user data.
- Durable local outbox, idempotent sync, conflict states, and retry.
- Manual JSON export/import and documented restore process.
- Clear local/sync status: Local only, Pending, Syncing, Synced, Conflict, Error.
- Responsive PWA and accessible controls.

### P1 — native personal apps

- Windows desktop shell using Tauri 2, reusing the shared React frontend and domain logic.
- Android shell using Capacitor, reusing the shared frontend.
- Native platform adapters for notifications, deep links, secure token storage, and file access where needed.
- Windows installer and signed Android APK for direct personal installation.
- One shared cloud identity and sync contract across devices.

### P2 — Remote MCP integrations for AI clients

- Remote MCP server with authenticated access to the owner's data.
- Start read-only; add narrowly scoped write tools only after permission and safety tests.
- Compatible AI clients can summarize workspace data, find projects/tasks/notes, create tasks, and update selected fields when the owner enables that client's access.
- Audit log for MCP actions and a revoke-connection control.
- Optional MCP App interactive UI only if it clearly improves the personal workflow.

## 5. Remote MCP integration requirements and constraints

### Correct integration model

The Android APK or Windows installer does not itself become an AI connector. Dashpie exposes a secured backend/API and a separate remote MCP endpoint:

```text
AI client (Claude / Gemini CLI / OpenBot / supported ChatGPT surface)
        |
Dashpie remote MCP connection
        |
HTTPS remote MCP endpoint + OAuth
        |
Dashpie API / domain services
        |
Owner-scoped cloud database
        ^
        |
Windows app <--> sync <--> Android app
        |                       |
    local storage            local storage
```

An AI client must never connect directly to the local IndexedDB/SQLite file, receive a database password, or call a privileged database key. MCP tools call the same domain/use-case layer as the native clients and are restricted to the one owner's records.

### Client compatibility and current availability (checked 2 January 2027)

Remote MCP is not exclusive to ChatGPT. Current client documentation confirms support for Claude custom remote MCP connectors (including Free/Pro/Max and desktop/web surfaces), Gemini CLI remote Streamable HTTP with OAuth discovery, and OpenBot custom remote MCP with sign-in. Gemini CLI support should not be confused with a promise that the consumer Gemini mobile/web app supports custom MCP. ChatGPT's current Help Center says custom MCP server connections are available to Business and Enterprise/Edu customers on ChatGPT web, not its mobile app. Therefore:
- The owner can use Dashpie normally on Android, independently of any AI client.
- Claude, Gemini CLI, and OpenBot can use the same Dashpie MCP endpoint when their OAuth client registration and sign-in flows are supported.
- ChatGPT connector activation still depends on an eligible account/workspace and supported web surface.
- Re-check official availability before connecting a new client because client features and plan entitlements can change.
- A Secure MCP Tunnel is an option for a supported client reaching a private development server; it does not remove account or client-surface restrictions.

References:
- [OpenAI: Connecting custom MCP servers in ChatGPT](https://help.openai.com/en/articles/12584461-connecting-custom-mcp-servers-in-chatgpt)
- [OpenAI: Add a custom MCP server](https://developers.openai.com/api/docs/guides/custom-mcp-server)
- [OpenAI: MCP server authentication](https://developers.openai.com/plugins/build/auth)

### MCP tool catalogue

Read-only first:
- `get_workspace_summary`
- `list_projects`, `get_project`
- `list_tasks`, `get_task`
- `search_notes`, `get_note`
- `list_upcoming_deadlines`

Write tools after review:
- `create_task`, `update_task`, `complete_task`
- `create_note`, `update_note`
- `create_project`, `update_project`

Avoid unrestricted delete tools. Prefer archive/soft-delete. For destructive or broad changes, require explicit confirmation in the app/server flow. Include owner scoping, input validation, rate limits, audit logging, token revocation, and strict data minimization.

## 5A. Visual design direction

The authoritative visual design system is the repository-root `DESIGN.md`, based on the owner's supplied dark analytics-dashboard reference. It defines a near-black canvas, charcoal widget surfaces, lime primary accent, orange semantic attention color, condensed display headings, Geist UI typography, tabular metric numerals, asymmetric dashboard grid, and a deliberate mobile re-composition. Google Stitch prompts and frontend implementation must follow `DESIGN.md`; do not fabricate metrics or activity. The reusable generation skill is `.agents/skills/taste-design/SKILL.md`.

## 6. Architecture direction

- Shared UI/domain: React + TypeScript + Vite.
- PWA: service worker + manifest.
- Local-first: repository abstraction; Dexie/IndexedDB for browser. Evaluate SQLite-backed adapters for native shells only if browser storage durability or platform needs justify the extra complexity.
- Windows: Tauri 2 shell.
- Android: Capacitor shell.
- Cloud: Supabase Auth + PostgreSQL + RLS is the initial candidate, subject to free-tier and OAuth/MCP compatibility validation.
- Sync: transactional local outbox, unique mutation IDs, server revisions, cursor-based pull, idempotent push, tombstones, conflict UI.
- MCP: separate TypeScript MCP server, remote HTTPS Streamable HTTP endpoint, OAuth 2.1 or another officially supported secure flow.
- Secrets: never put service-role keys, signing keys, or OAuth client secrets in frontend/mobile source.

### Single-owner authorization

The first release is intentionally single-owner. No user directory, invitations, team memberships, or admin role system are needed. Nevertheless, enforce authorization server-side: bind each cloud record and MCP token to the owner's immutable account ID; RLS must deny access to every other identity. Single-user does not mean unauthenticated or public.

## 7. Data model

Core records:
- `owner_profile`: the one owner's identity/preferences.
- `dashboards`: name, default marker, created/updated timestamps, version, tombstone.
- `widget_instances`: dashboard, widget type/version, layout/config JSON, visibility/order, timestamps, version.
- `projects`: name, description, status, priority, start/due dates, timestamps, version, archived/deleted marker.
- `tasks`: title, description, status, priority, due date, project ID, timestamps, version, deleted marker.
- `notes`: title, Markdown content, optional project ID, timestamps, version, deleted marker.
- `sync_mutations`: client mutation ID, entity, operation, base version, payload, status, timestamps.
- `audit_events`: actor (owner/app/MCP), action, entity, metadata, timestamp.
- `device_sessions`: device ID, platform, app version, last sync time.

Use UUIDs, UTC timestamps, optimistic concurrency, and soft-delete/tombstones. Avoid multi-tenant abstractions beyond owner-scoped authorization.

## 8. Packaging and GitHub distribution

Use **GitHub Releases** for end-user installers:
- Windows: Tauri-generated `.msi` and/or NSIS `-setup.exe`.
- Android: signed `.apk` for direct installation on the owner's phone; optionally `.aab` only if Play Store distribution is later wanted.
- Release notes, version tag (for example `v0.3.0`), SHA-256 checksums, and basic install/upgrade instructions.

Use **GitHub Actions artifacts** for temporary CI/test outputs. Do not use GitHub Packages for APK/MSI/EXE installers; Packages is intended for registries such as container images and language packages.

Release pipeline:
1. PR/push: lint, typecheck, unit tests, web build.
2. Version tag: build Windows on a Windows runner; build Android with Java/Android SDK.
3. Sign installers/APK using secrets stored in GitHub Actions, never committed.
4. Upload `.msi`, `.exe`, and signed `.apk` as assets to a GitHub Release.
5. Generate checksums and release notes; verify downloaded assets and install smoke tests.

References:
- [GitHub: Managing releases](https://docs.github.com/en/repositories/releasing-projects-on-github/managing-releases-in-a-repository)
- [GitHub: Workflow artifacts](https://docs.github.com/en/actions/concepts/workflows-and-actions/workflow-artifacts)
- [Tauri: Windows installer](https://v2.tauri.app/distribute/windows-installer/)
- [Capacitor: Android workflow](https://capacitorjs.com/docs/v8/basics/workflow)

## 9. Roadmap and exit criteria

| Phase | Goal | Exit criteria |
|---|---|---|
| 0. Verify prototype | Install dependencies, build, typecheck, fix source/docs mismatch, verify CRUD and backups | Reproducible clean build and smoke-test evidence |
| 1. Personal PWA core | Real dashboard/widget engine, projects/tasks/notes, owner-only auth | All core flows persist and are tested |
| 2. Cloud sync | Supabase schema/RLS, owner account, outbox, idempotency, conflict handling | Windows/browser and Android test data converge without duplicate/lost writes |
| 3. Windows app | Tauri wrapper, native settings/storage/notifications as needed | Signed installer installs, launches, upgrades, and uninstalls correctly |
| 4. Android app | Capacitor wrapper, Android permissions/back navigation/storage | Signed APK installs and core workflows pass on the owner's phone |
| 5. Remote MCP clients | MCP tools, OAuth, owner scopes, safety/audit, client setup | Supported MCP clients can read and safely perform owner-authorized task actions |
| 6. Release automation | CI, tagged builds, checksums, release notes/assets | Tag produces verified Windows + Android release assets |

Do not start phases 3–5 while the data model and sync invariants are still unstable. The existing `v0.1.0` source package is a prototype baseline, not a completed cross-device MVP; its build and acceptance tests are still pending.

## 10. Quality, safety, and acceptance

- All core CRUD works offline after initial local data availability.
- Sync is retry-safe and does not duplicate operations.
- Conflicts are visible; notes are never silently overwritten.
- A device can be revoked without exposing another user's data (the first version only has one owner).
- MCP reads only the owner's data and write tools are scoped and auditable.
- No AI client is required to launch or operate Dashpie.
- Android release APK is signed and checksummed. The current personal-use Windows installer is published with SHA-256 but is not Authenticode-signed; this is an accepted distribution limitation.
- Backup export/import and integrity checks are tested. A full isolated restore rehearsal remains deferred for ordinary use and is required before a major destructive database migration.

## 11. Budget and operational constraints

Keep recurring cost at Rp0 during prototype and private testing where possible. Supabase or hosting free tiers may have quotas, sleep/pausing, or changed terms; monitor before relying on them. A stable public HTTPS MCP endpoint, OAuth client registration, and each vendor's plan/client eligibility may be the first costs/blockers. The app itself must keep working without the connector.

## 12. Open technical decisions

- Final local storage implementation for native shells (IndexedDB first vs SQLite adapter).
- OAuth provider and compatibility between owner login and multiple MCP client registration/sign-in flows.
- Hosting provider for remote MCP/API with reliable HTTPS within free tier.
- Android signing/keystore backup strategy.
- Windows installer target: NSIS EXE, MSI, or both.
