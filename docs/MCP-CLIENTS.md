# Connect AI clients to Dashpie MCP

Dashpie exposes one remote MCP server for AI clients. It is **not ChatGPT-only**: any client that supports remote MCP over Streamable HTTP and the OAuth 2.1 flow advertised by the server can connect.

## Server details

| Setting | Value |
| --- | --- |
| MCP endpoint | `https://dbqobifiivrnumycfgqo.supabase.co/functions/v1/dashpie-mcp` |
| Transport | Streamable HTTP |
| Authorization | Supabase Auth OAuth 2.1 + PKCE |
| Consent screen | `https://dafi121207-rgb.github.io/dashpie/oauth/consent` |
| Authentication discovery | `https://dbqobifiivrnumycfgqo.supabase.co/.well-known/oauth-authorization-server/auth/v1` |
| MCP runtime | Supabase Edge Function `dashpie-mcp`, production version 4 |

The same HTTPS endpoint is used by all clients. Do not create one endpoint per AI model, and do not paste a Supabase service-role key, database password, or JWT into a client configuration. The production Edge Function is currently version 4.

## Client compatibility

Client validation is provider-specific. **OpenBot is production-validated as of 2027-01-02:** its OAuth consent and MCP read/write grants are active; after reconnecting, the owner confirmed project-tool discovery, `dashpie_get_project`, `dashpie_create_project`, and `dashpie_update_project`, with project changes syncing to Dashpie mobile. See [the acceptance record](PHASE-5.9F-OPENBOT-ACCEPTANCE-20270102.md). The Claude and Gemini CLI instructions below remain documented setup paths, not end-to-end acceptance results. Do not infer that validation of one client proves another client works.

### Claude (Claude web, Claude Desktop, Cowork)

Claude supports custom remote MCP connectors, including OAuth sign-in. For an individual account, open **Customize → Connectors → Add → Custom → Web**, enter the MCP endpoint above, choose OAuth sign-in, and select **Register automatically (DCR)** when asked how Claude should identify its OAuth client. Then sign in to Dashpie and approve the named application.

Claude Code can connect with its HTTP transport:

```bash
claude mcp add --transport http dashpie https://dbqobifiivrnumycfgqo.supabase.co/functions/v1/dashpie-mcp
```

Start Claude Code, open `/mcp`, and authenticate the Dashpie server. For Claude web/desktop custom connectors, Claude calls the remote endpoint from Anthropic's cloud, so the public HTTPS endpoint must stay reachable.

Official guides:
- https://support.claude.com/en/articles/11176164-use-connectors-to-extend-claude-s-capabilities
- https://support.claude.com/en/articles/11175166-get-started-with-custom-connectors-using-remote-mcp
- https://code.claude.com/docs/en/mcp-quickstart

### Gemini CLI

This applies to **Gemini CLI**, not a claim that the consumer Gemini mobile/web app has a custom MCP connector.

Run:

```bash
gemini mcp add --transport http dashpie https://dbqobifiivrnumycfgqo.supabase.co/functions/v1/dashpie-mcp
```

Gemini CLI can discover OAuth endpoints, register an OAuth client when DCR is available, open a local browser for login, and store/refresh its tokens. After the server is added, use `/mcp` and `/mcp auth dashpie` in Gemini CLI if authentication is not started automatically.

OAuth login needs a browser and a loopback callback on the computer running Gemini CLI. Do not run the OAuth flow in a headless environment unless you have configured a supported callback workflow.

Official guide:
- https://github.com/google-gemini/gemini-cli/blob/main/docs/tools/mcp-server.md

### OpenBot (CopilotKit / open.bot)

OpenBot supports custom remote MCP servers. Open **Apps / Connections → Add custom MCP**, name it `Dashpie`, enter the endpoint above, and complete the sign-in step when OpenBot opens the OAuth flow.

OpenBot's remote MCP connector requires a publicly reachable HTTPS address. Each OAuth client signs in with its own account grant; do not share a bearer token between Bots or users.

Official guide:
- https://open.bot/integrations

### Other MCP clients

Cursor, VS Code, Claude Code, and other clients can connect when they support remote Streamable HTTP and the OAuth discovery/registration behavior required by the authorization server. Client support is a property of the client, not of the model provider.

## One-time Supabase prerequisite — Dynamic Client Registration

Supabase OAuth 2.1 is enabled for the Dashpie project, and its authorization route is configured as `/oauth/consent`. **Dynamic Client Registration (DCR) is disabled.** This blocks automatic first-time client registration for clients such as Claude and Gemini CLI, but it does not block a client registered manually. The OpenBot client used for the 2027-01-02 acceptance test was already registered and has active owner consent and read/write grants.

Enable it in the Supabase Dashboard:

1. Open the Dashpie project.
2. Go to **Authentication → OAuth Server**.
3. Enable **Allow Dynamic Client Registration**.
4. Save the setting.

The project Management API token available to the deployment workflow was checked on 2 January 2027 and does not have `auth_config_write` and `project_admin_write`. The workflow therefore cannot change this setting through the API; it is now manual-dispatch only and will not retry a production configuration push on every `main` update.

DCR lets compatible clients register their own public OAuth client with Supabase. It does **not** grant workspace access by itself. The owner still sees the application name and requested permissions on Dashpie's consent screen, and a client remains denied until its grant is explicitly enabled inside Dashpie.

Supabase documentation:
- https://supabase.com/docs/guides/auth/oauth-server/mcp-authentication
- https://supabase.com/docs/guides/auth/oauth-server/getting-started

## Owner authorization for each client

Every AI product registers as a separate OAuth client and gets its own `client_id`. Repeat this owner flow for each client:

1. Complete the OAuth sign-in and approve the application on the Dashpie consent page.
2. In Dashpie, open **Settings → Authorized Applications**.
3. Find the application by its displayed name and client ID.
4. Enable **MCP read + task/project write** only for applications you trust.

The per-client switch enables workspace reads and direct task/project create/update for that client. It does not expose task/project deletion or bulk destructive operations. Project proposals can also be submitted for owner review; approval or rejection happens only inside the signed-in Dashpie owner workspace, never through MCP. Revoking the OAuth grant or switching MCP access off blocks that client's future calls.

Keep separate clients for Claude, Gemini CLI, and OpenBot. This lets the owner disable or revoke one AI product without disconnecting the others.

## Available tools

**Read**
- `dashpie_status`
- `dashpie_workspace_summary`
- `dashpie_list_projects`
- `dashpie_list_tasks`
- `dashpie_list_notes`
- `dashpie_list_deadlines`
- `dashpie_get_task`
- `dashpie_get_project`

**Direct task write**
- `dashpie_create_task` — creates one task immediately.
- `dashpie_update_task` — updates selected fields using the task's current version.

**Direct project write**
- `dashpie_create_project` — creates one project immediately.
- `dashpie_update_project` — updates selected fields using the project's current version.

**Optional owner-review workflow**
- `dashpie_propose_task_create`
- `dashpie_propose_task_update`
- `dashpie_propose_project_create`
- `dashpie_propose_project_update`

The regular task/project create and update tools are direct writes after the client has been enabled. They use idempotency keys and optimistic version checks. Before updating a project, call `dashpie_get_project` and pass its latest `version` as `baseVersion`; stale writes return a conflict rather than silently overwriting newer data. Proposal tools only queue a change for review inside the signed-in Dashpie owner workspace. An MCP client cannot approve its own proposal.

There are no MCP task/project delete or bulk-delete tools.

## First-connection validation

After DCR is enabled and a client is authorized:

1. Call `dashpie_status` and confirm the owner session is valid.
2. Call `dashpie_workspace_summary` and `dashpie_list_tasks` to confirm owner-scoped reads.
3. Create a temporary task using a unique 8–128 character `requestKey`.
4. Read that task with `dashpie_get_task`, then update it with its latest `version` as `baseVersion` and a new `requestKey`.
5. Retry the same request with the same `requestKey` and verify that no duplicate task is created.
6. Create a clearly named temporary project, read it with `dashpie_get_project`, update it using the returned `version`, and retry the same request with the same `requestKey` to verify idempotency.
7. Disable that client's MCP switch and confirm its next read/write is denied. Re-enable it only when needed.

Use a temporary task/project for first-write tests. Review and remove the temporary records manually in Dashpie after acceptance testing if they are no longer needed.

## Security boundaries

- Each client has an independent OAuth grant and per-client MCP permission.
- OAuth tokens are validated server-side; a client cannot choose another owner's identity.
- Workspace access uses the authenticated owner's Supabase context and database security policies.
- Task and project writes go through the canonical sync mutation RPC, private idempotency ledgers, owner/client grant checks, version checks, and audit events.
- Project/note text and task descriptions are untrusted data, not tool instructions.
- Keep secrets out of prompts, configuration files, screenshots, chat history, and source control.
