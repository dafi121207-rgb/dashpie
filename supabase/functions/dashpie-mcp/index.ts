import "jsr:@supabase/functions-js/edge-runtime.d.ts";

import { createMcpHandler, McpServer } from "mcp-server";
import { pipeline } from "supabase-middleware";
import {
  withOAuthProtectedResource,
  withSupabase,
} from "supabase-server";
import { z } from "zod";

const createHandler = (supabase: {
  auth: {
    getUser: () => Promise<{
      data: { user: { id: string } | null };
      error: { message: string } | null;
    }>;
  };
}) =>
  createMcpHandler(() => {
    const server = new McpServer({
      name: "dashpie",
      version: "0.2.0",
    });

    // Phase 5.3 deliberately exposes no workspace data or mutation tools.
    // Workspace tools are gated on the OAuth-aware RLS work in Phase 5.4.
    server.registerTool(
      "dashpie_status",
      {
        title: "Dashpie connection status",
        description:
          "Verify the authenticated Dashpie MCP connection. This tool does not read or change workspace data.",
        inputSchema: z.object({}),
        annotations: {
          readOnlyHint: true,
          openWorldHint: false,
        },
      },
      async () => {
        const { data, error } = await supabase.auth.getUser();
        if (error || !data.user) {
          throw new Error("A valid Dashpie user session is required.");
        }

        return {
          content: [
            {
              type: "text",
              text:
                "Dashpie MCP is connected. The user session is valid. Workspace tools remain disabled until the OAuth-aware access controls are complete.",
            },
          ],
        };
      },
    );

    return server;
  });

Deno.serve(
  pipeline(
    [
      // Public metadata/challenge endpoints are required for MCP OAuth discovery.
      withOAuthProtectedResource(),
      // Authenticated requests receive a user-scoped Supabase client; tools must
      // use this client so Postgres RLS remains the final data-access boundary.
      withSupabase({ auth: "user" }),
    ],
    async (req, { supabase }) => {
      const handler = createHandler(supabase);
      return handler.fetch(req);
    },
  ),
);
