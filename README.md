# Dashpie

**A private, single-user all-in-one workspace for one Windows laptop and one Android phone.**

Dashpie is intended to combine dashboards/widgets, projects, tasks, notes, deadlines, offline-first data, and secure sync between the owner's devices. ChatGPT may be connected as an optional custom MCP plugin from a supported web account; the app itself does not require an AI service.

## Project status
The repository is now at **v0.2.0 (Phase 1 local PWA core)**. It includes the modular dashboard/widget engine, full project/task/Markdown-note/deadline CRUD, global search (`Ctrl+K`), backup export/import (v1 & v2), soft-delete trash/restore, transactional Dexie v2 outbox (`syncMutations`), strict `DESIGN.md` visual system with self-hosted typography, Vitest tests, and PR CI workflow.

Phase 2 is in progress: Supabase owner-scoped schema/RLS, a private single-owner allowlist, and a React sign-in/session gate are implemented on the Phase 2 branch. Live credential verification and cloud push/pull sync are still pending. Tauri Windows installer, Capacitor Android APK, ChatGPT custom MCP server, and tag-driven release automation remain planned (Phases 3–6).

## Run locally

Requirements: Node.js 20+ and npm.

```bash
npm install
npm run dev
```

Production check:

```bash
npm run typecheck
npm test
npm run build
```

Data is stored locally in IndexedDB (`dashpie-local`, schema v2); cloud push/pull sync is not yet active. To enable the owner sign-in gate locally, copy `.env.example` to `.env.local` and set the Supabase project URL and publishable key. Do not put a database password or secret/service-role key in any `VITE_*` variable. Export backups regularly and keep them private.

## Product documentation
- [Design System](DESIGN.md) — visual tokens, layout, components, responsive behavior, and Google Stitch guidance.
- [Taste Design Skill](.agents/skills/taste-design/SKILL.md) — reusable instructions for generating and maintaining DESIGN.md.
- [Product Requirements Document](docs/PRD.md)
- [Personal Roadmap](docs/ROADMAP.md)
- [Architecture](docs/ARCHITECTURE.md)
- [MVP Scope](docs/MVP-SCOPE.md)
- [Phase 0 Audit Report](docs/PHASE-0-AUDIT.md)
- [Phase 1 Verification Report](docs/PHASE-1-VERIFICATION.md)
- [Database Model](docs/DATABASE.md)
- [Offline Sync Protocol](docs/SYNC-PROTOCOL.md)
- [ChatGPT MCP Integration](docs/CHATGPT-INTEGRATION.md)
- [Build and Releases](docs/RELEASES.md)
- [Security Notes](docs/SECURITY.md)

## Distribution target
Use GitHub Releases to attach downloadable Windows installers (.msi/.exe) and signed Android APKs. Use Actions artifacts for temporary CI output. GitHub Packages is not intended for these installer files.

## Privacy model
Dashpie is for one owner. No team features, public sign-up or shared workspaces are planned. Every cloud/MCP request must be bound to the owner's identity. ChatGPT is optional and receives only the data requested through authorized tools.
