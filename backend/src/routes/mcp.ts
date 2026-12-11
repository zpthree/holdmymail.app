import { Hono } from "hono";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { z } from "zod";
import { getFrontendUrl } from "../config";
import { mcpAuthMiddleware, type AuthEnv } from "../middleware/auth";
import { subscriptionMiddleware } from "../middleware/subscription";
import { parseHttpUrl } from "../fetchPublicUrl";
import { validTagNames } from "../tags";
import { createLinkForUser } from "./link";
import { createDocumentForUser, validateDocumentInput } from "./document";

export const mcpRoutes = new Hono<AuthEnv>();

mcpRoutes.use("*", mcpAuthMiddleware, subscriptionMiddleware);

function createMcpServerForUser(
  userId: string,
  user?: { digestFrequency?: string; digestDay?: string; digestTime?: string; timezone?: string },
): McpServer {
  const server = new McpServer({
    name: "hold-my-mail",
    version: "1.0.0",
  });

  const frontendBase = getFrontendUrl("https://holdmymail.app").replace(/\/+$/, "");

  server.tool(
    "save_link",
    "Save a web link (URL) to the connected user's Hold My Mail account. Defaults to hidden from the public feed.",
    {
      url: z.string().url().max(2048).describe("The http(s) URL to save"),
      title: z.string().max(500).optional().describe("Optional title override"),
      description: z.string().max(5000).optional().describe("Optional notes or description"),
      tags: z.array(z.string()).optional().describe("Optional list of tag names"),
      hidden: z
        .boolean()
        .optional()
        .describe("Whether to hide from the public feed (defaults to true)"),
      affiliate: z
        .boolean()
        .optional()
        .describe("Whether this is an affiliate link"),
    },
    async ({ url, title, description, tags, hidden, affiliate }) => {
      if (!parseHttpUrl(url)) {
        return {
          isError: true,
          content: [{ type: "text", text: "A valid http(s) URL is required." }],
        };
      }
      if (tags !== undefined && !validTagNames(tags)) {
        return {
          isError: true,
          content: [{ type: "text", text: "Invalid tags." }],
        };
      }

      const saved = await createLinkForUser(userId, {
        url,
        title,
        description,
        tags: tags ?? [],
        hidden: hidden ?? true,
        affiliate,
      });

      if (!saved) {
        return {
          isError: true,
          content: [{ type: "text", text: "Failed to save link." }],
        };
      }

      return {
        content: [
          {
            type: "text",
            text: JSON.stringify(
              {
                id: saved._id,
                url: saved.url,
                title: saved.title ?? saved.ogTitle ?? saved.url,
                hidden: Boolean(saved.hidden),
                appUrl: `${frontendBase}/links/${encodeURIComponent(saved._id)}`,
              },
              null,
              2,
            ),
          },
        ],
      };
    },
  );

  server.tool(
    "save_document",
    "Create and save a written Markdown note/document (such as a summary, notes, or write-up) to the connected user's Hold My Mail account. Saved notes are searchable and can be included in digests.",
    {
      title: z.string().min(1).max(200).describe("Note title"),
      body: z.string().min(1).describe("Markdown content"),
      tags: z.array(z.string()).optional().describe("Optional list of tag names"),
      scheduledFor: z
        .string()
        .optional()
        .describe("Optional ISO-8601 date/time to schedule this note for a future digest"),
    },
    async ({ title, body, tags, scheduledFor }) => {
      const validated = validateDocumentInput({ title, body, tags, scheduledFor }, user);
      if ("error" in validated) {
        return {
          isError: true,
          content: [{ type: "text", text: validated.error }],
        };
      }

      const saved = await createDocumentForUser(userId, {
        ...validated,
        source: "mcp",
      });

      return {
        content: [
          {
            type: "text",
            text: JSON.stringify(
              {
                id: saved._id,
                title: saved.title,
                appUrl: `${frontendBase}/documents/${encodeURIComponent(saved._id)}`,
              },
              null,
              2,
            ),
          },
        ],
      };
    },
  );

  return server;
}

mcpRoutes.post("/", async (c) => {
  const userId = c.get("userId");
  const server = createMcpServerForUser(userId, c.get("user"));
  const transport = new WebStandardStreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    enableJsonResponse: true,
  });

  await server.connect(transport);
  try {
    const parsedBody = await c.req.json().catch(() => undefined);
    return await transport.handleRequest(
      c.req.raw,
      parsedBody !== undefined ? { parsedBody } : undefined,
    );
  } finally {
    await transport.close().catch(() => {});
    await server.close().catch(() => {});
  }
});

// Stateless JSON-response MCP server does not support SSE GET streams or session DELETE
mcpRoutes.all("/", (c) => {
  c.header("Allow", "POST");
  return c.json(
    {
      jsonrpc: "2.0",
      error: { code: -32000, message: "Method not allowed. Use POST." },
      id: null,
    },
    405,
  );
});
