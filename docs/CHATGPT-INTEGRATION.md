# Dashpie ↔ ChatGPT Custom MCP Integration

> **Scope update (2 January 2027):** Dashpie's MCP server is now client-agnostic, not ChatGPT-only. Use [MCP Client Setup](MCP-CLIENTS.md) for the current endpoint and instructions for Claude, Gemini CLI, OpenBot, and other compatible clients. This page is retained for ChatGPT-specific availability notes and historical design context.

## Purpose
Let an authenticated AI client access selected Dashpie workspace data and perform specifically authorized actions. This is an optional connector; Dashpie clients must not depend on an AI integration to function.

## Important product boundary
A Dashpie APK/MSI cannot itself be installed as an AI connector. The integration is a separate remote MCP service that calls Dashpie's authenticated API/domain layer. ChatGPT is one possible MCP client.

## Current availability check (29 December 2026)
OpenAI Help Center currently states:
- Custom MCP server connections/full MCP support are available to ChatGPT Business and Enterprise/Edu customers on ChatGPT web.
- Custom MCP servers cannot currently be connected from ChatGPT mobile.
- A server needs a reachable HTTPS endpoint, or a supported Secure MCP Tunnel for private development.
- OAuth and tool permissions must be configured; write actions can require confirmation.

The project owner currently uses ChatGPT Free. Therefore implementation can be prepared, but do not promise that the owner can activate this connector on the current account. Re-check official docs before launch.

Sources:
- https://help.openai.com/en/articles/12584461-connecting-custom-mcp-servers-in-chatgpt
- https://developers.openai.com/api/docs/guides/custom-mcp-server
- https://developers.openai.com/plugins/build/auth

## Architecture

```text
ChatGPT Web
   | Custom MCP app/plugin
   | OAuth 2.1
   v
Dashpie Remote MCP Server (HTTPS / Streamable HTTP)
   | verify token, owner identity, scopes, schema
   v
Dashpie application service / API
   | owner-scoped repository
   v
Cloud database <---- sync ----> Windows / Android clients
                                      |
                                 local database
```

Never expose local database files or Supabase service-role credentials to ChatGPT. The MCP server must call the same application service used by Dashpie clients.

## One-owner security model
- Only one pre-provisioned owner account is supported.
- No public registration, user search, workspace switching, or collaborator tools.
- Every token maps to the same owner ID and must be validated on every request.
- All database reads/writes are owner-scoped and protected server-side.
- Use distinct, revocable OAuth grants for ChatGPT.
- Keep secrets in backend environment variables; never put OAuth secrets in the PWA, APK, or Windows bundle.
- Log actor, operation, record ID, result and timestamp; exclude tokens and private content from logs.

## Tool rollout

### Read-only v1
| Tool | Purpose |
|---|---|
| `get_workspace_summary` | Counts, status and upcoming priorities |
| `list_projects` / `get_project` | Inspect personal projects |
| `list_tasks` / `get_task` | Inspect tasks and status |
| `search_notes` / `get_note` | Search and read notes |
| `list_upcoming_deadlines` | Return upcoming dates |

### Write v2
- `create_task`
- `update_task`
- `complete_task`
- `create_note`
- `update_note`
- `create_project`
- `update_project`

Prefer archive/soft-delete instead of unrestricted deletes. Restrict fields accepted by each tool. Require confirmation for broad or destructive operations. Never expose a generic SQL or arbitrary database query tool.

## Build and test checklist
- [ ] Implement and test MCP transport and OAuth discovery.
- [ ] Verify correct token audience/issuer/expiry and owner binding.
- [ ] Reject unauthenticated, expired, foreign-owner and over-scoped requests.
- [ ] Validate all input/output schemas and impose result limits.
- [ ] Test prompt-injection cases in notes/projects; treat record content as untrusted data.
- [ ] Ensure MCP cannot read hidden/deleted records unless specifically intended.
- [ ] Verify audit logs, rate limits, revocation, and confirmation boundaries.
- [ ] Test on eligible ChatGPT web workspace before stating that it is connected.
