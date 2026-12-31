import { McpServer } from "@modelcontextprotocol/server";
import { StdioServerTransport } from "@modelcontextprotocol/server/stdio";
import * as z from "zod/v4";

const BASE = "https://adultembed.com/api/v1";
const USER_AGENT = "Veyra-AdultEmbed-MCP/0.2.0";

export async function apiGet(path, params = {}, env = process.env) {
  const timeoutMs = Number(env.ADULT_EMBED_TIMEOUT_MS || 12000);
  if (!Number.isFinite(timeoutMs) || timeoutMs < 1000 || timeoutMs > 60000) {
    throw new Error("ADULT_EMBED_TIMEOUT_MS must be between 1000 and 60000");
  }
  const url = new URL(BASE + path);
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== "") {
      url.searchParams.set(key, String(value));
    }
  }
  const headers = { Accept: "application/json", "User-Agent": USER_AGENT };
  if (env.ADULT_EMBED_API_KEY) headers["X-API-Key"] = env.ADULT_EMBED_API_KEY;
  const response = await fetch(url, {
    headers,
    signal: AbortSignal.timeout(timeoutMs),
  });
  const body = await response.text();
  if (!response.ok) {
    throw new Error(`AdultEmbed returned HTTP ${response.status}: ${body.slice(0, 500)}`);
  }
  let data;
  try {
    data = JSON.parse(body);
  } catch {
    throw new Error("AdultEmbed returned non-JSON content");
  }
  return data;
}

function asText(data) {
  return { content: [{ type: "text", text: JSON.stringify(data, null, 2) }] };
}

export function createServer() {
  const server = new McpServer({
    name: "adultembed-readonly",
    version: "0.2.0",
  });

  server.registerTool("adultembed_search", {
    title: "Search AdultEmbed",
    description: "Search the AdultEmbed catalogue. Returns metadata and provider embed fields. Adult-only service; use only where lawful and age-appropriate.",
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    inputSchema: {
      query: z.string().trim().max(200).optional(),
      page: z.number().int().min(1).max(1000).optional(),
      per_page: z.number().int().min(1).max(20).optional(),
      sort: z.enum(["newest", "oldest", "popular", "longest", "shortest", "updated"]).optional(),
      orientation: z.enum(["all", "straight", "gay", "trans", "bi"]).optional(),
      content_type: z.enum(["scene", "amateur"]).optional(),
      min_duration: z.number().int().min(0).max(86400).optional(),
      max_duration: z.number().int().min(0).max(86400).optional(),
    },
  }, async (args) => asText(await apiGet("/search", args)));

  server.registerTool("adultembed_video", {
    title: "Get AdultEmbed video details",
    description: "Retrieve metadata and the provider's embed URL for one numeric video ID.",
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    inputSchema: { video_id: z.number().int().positive() },
  }, async ({ video_id }) => asText(await apiGet(`/videos/${video_id}`)));

  server.registerTool("adultembed_video_status", {
    title: "Check AdultEmbed video status",
    description: "Check whether a video is active and complete.",
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    inputSchema: { video_id: z.number().int().positive() },
  }, async ({ video_id }) => asText(await apiGet(`/videos/${video_id}/status`)));

  server.registerTool("adultembed_related", {
    title: "Find related AdultEmbed videos",
    description: "Retrieve related catalogue entries for a video.",
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    inputSchema: {
      video_id: z.number().int().positive(),
      limit: z.number().int().min(1).max(20).optional(),
    },
  }, async ({ video_id, limit }) =>
    asText(await apiGet(`/videos/${video_id}/related`, { limit })));

  server.registerTool("adultembed_trending", {
    title: "Get trending AdultEmbed videos",
    description: "Retrieve a bounded page of trending catalogue entries.",
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    inputSchema: {
      period: z.enum(["day", "week", "month"]).optional(),
      page: z.number().int().min(1).max(50).optional(),
      per_page: z.number().int().min(1).max(20).optional(),
      query: z.string().trim().max(200).optional(),
      orientation: z.enum(["all", "straight", "gay", "trans", "bi"]).optional(),
      content_type: z.enum(["scene", "amateur"]).optional(),
      min_duration: z.number().int().min(0).max(86400).optional(),
      max_duration: z.number().int().min(0).max(86400).optional(),
    },
  }, async (args) => asText(await apiGet("/videos/trending", args)));

  server.registerTool("adultembed_categories", {
    title: "List AdultEmbed categories",
    description: "Retrieve the provider's category catalogue.",
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    inputSchema: {
      query: z.string().trim().max(100).optional(),
      sort: z.enum(["popular", "name", "newest"]).optional(),
      page: z.number().int().min(1).max(1000).optional(),
      per_page: z.number().int().min(1).max(50).optional(),
    },
  }, async (args) => asText(await apiGet("/categories", args)));

  return server;
}

if (process.env.NODE_ENV !== "test") {
  const server = createServer();
  await server.connect(new StdioServerTransport());
}
