import { McpServer } from "@modelcontextprotocol/server";
import { StdioServerTransport } from "@modelcontextprotocol/server/stdio";
import * as z from "zod/v4";

const BASE = "https://adultembed.com/api/v1";
const USER_AGENT = "Veyra-AdultEmbed-MCP/0.1.0";
const timeoutMs = Number(process.env.ADULT_EMBED_TIMEOUT_MS || 12000);
const apiKey = process.env.ADULT_EMBED_API_KEY;

async function apiGet(path, params = {}) {
  const url = new URL(BASE + path);
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== "") url.searchParams.set(key, String(value));
  }
  const headers = { Accept: "application/json", "User-Agent": USER_AGENT };
  if (apiKey) headers["X-API-Key"] = apiKey;
  const response = await fetch(url, { headers, signal: AbortSignal.timeout(timeoutMs) });
  const text = await response.text();
  if (!response.ok) throw new Error(`AdultEmbed returned HTTP ${response.status}: ${text.slice(0, 500)}`);
  let data;
  try { data = JSON.parse(text); } catch { throw new Error("AdultEmbed returned non-JSON content"); }
  return data;
}

function result(data) {
  return { content: [{ type: "text", text: JSON.stringify(data, null, 2) }] };
}

const server = new McpServer({
  name: "adultembed-readonly",
  version: "0.1.0",
});

server.registerTool("adultembed_search", {
  title: "Search AdultEmbed",
  description: "Search the AdultEmbed catalogue and return metadata plus embed URLs. Adult-only service; use only where lawful and age-appropriate.",
  inputSchema: {
    query: z.string().trim().max(200).optional(),
    page: z.number().int().min(1).max(1000).optional(),
    per_page: z.number().int().min(1).max(20).optional(),
    sort: z.string().trim().max(40).optional(),
    orientation: z.enum(["straight", "gay", "trans", "shemale"]).optional(),
    min_duration: z.number().int().min(0).max(86400).optional(),
    max_duration: z.number().int().min(0).max(86400).optional(),
  },
}, async (args) => result(await apiGet("/search", args)));

server.registerTool("adultembed_video", {
  title: "Get AdultEmbed video details",
  description: "Retrieve metadata and the permanent embed URL for one AdultEmbed video ID.",
  inputSchema: { video_id: z.number().int().positive() },
}, async ({ video_id }) => result(await apiGet(`/videos/${video_id}`)));

server.registerTool("adultembed_video_status", {
  title: "Check AdultEmbed video status",
  description: "Check whether one video is active and complete.",
  inputSchema: { video_id: z.number().int().positive() },
}, async ({ video_id }) => result(await apiGet(`/videos/${video_id}/status`)));

server.registerTool("adultembed_related", {
  title: "Find related AdultEmbed videos",
  description: "Retrieve related catalogue entries for a video.",
  inputSchema: {
    video_id: z.number().int().positive(),
    page: z.number().int().min(1).max(1000).optional(),
    per_page: z.number().int().min(1).max(20).optional(),
  },
}, async ({ video_id, page, per_page }) => result(await apiGet(`/videos/${video_id}/related`, { page, per_page })));

const transport = new StdioServerTransport();
await server.connect(transport);
