# Dashpie

**A private, single-user all-in-one workspace for one Windows laptop and one Android phone.**

Dashpie is intended to combine dashboards/widgets, projects, tasks, notes, deadlines, offline-first data, and secure sync between the owner's devices. ChatGPT may be connected as an optional custom MCP plugin from a supported web account; the app itself does not require an AI service.

## Project status
The repository currently contains a v0.1.0 local prototype. Authentication, cloud sync, true widget builder validation, ChatGPT MCP, Tauri Windows packaging, Capacitor Android packaging, and installer releases remain planned work. Build and end-to-end behavior must be validated before this prototype is treated as a stable MVP.

## Run the prototype

Requirements: Node.js 20+ and npm.

```bash
npm install
npm run dev
```

Production check:

```bash
npm run typecheck
npm run build
```

Data is currently local to the browser profile using IndexedDB. Export backups and keep them private.

## Product documentation
- [Design System](DESIGN.md) — visual tokens, layout, components, responsive behavior, and Google Stitch guidance.
- [Taste Design Skill](.agents/skills/taste-design/SKILL.md) — reusable instructions for generating and maintaining DESIGN.md.
- [Product Requirements Document](docs/PRD.md)
- [Personal Roadmap](docs/ROADMAP.md)
- [Architecture](docs/ARCHITECTURE.md)
- [MVP Scope](docs/MVP-SCOPE.md)
- [Phase 0 Audit Report](docs/PHASE-0-AUDIT.md)
- [Database Model](docs/DATABASE.md)
- [Offline Sync Protocol](docs/SYNC-PROTOCOL.md)
- [ChatGPT MCP Integration](docs/CHATGPT-INTEGRATION.md)
- [Build and Releases](docs/RELEASES.md)
- [Security Notes](docs/SECURITY.md)

## Distribution target
Use GitHub Releases to attach downloadable Windows installers (.msi/.exe) and signed Android APKs. Use Actions artifacts for temporary CI output. GitHub Packages is not intended for these installer files.

## Privacy model
Dashpie is for one owner. No team features, public sign-up or shared workspaces are planned. Every cloud/MCP request must be bound to the owner's identity. ChatGPT is optional and receives only the data requested through authorized tools.
