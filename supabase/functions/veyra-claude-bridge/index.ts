import "jsr:@supabase/functions-js/edge-runtime.d.ts";

const VERSION = "2025-03-26";
const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, content-type, mcp-session-id, mcp-protocol-version",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Content-Type": "application/json",
};

function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), { status, headers: cors });
}
function rpc(id: unknown, result: unknown) {
  return json({ jsonrpc: "2.0", id, result });
}
function err(id: unknown, code: number, message: string) {
  return json({ jsonrpc: "2.0", id, error: { code, message } });
}
function textResult(value: unknown) {
  return { content: [{ type: "text", text: JSON.stringify(value, null, 2) }] };
}

async function countTable(base: string, key: string, table: string) {
  const r = await fetch(`${base}/rest/v1/${table}?select=*`, {
    method: "HEAD",
    headers: { apikey: key, Authorization: `Bearer ${key}`, Prefer: "count=exact", Range: "0-0" },
  });
  if (!r.ok) return { error: `HTTP ${r.status}` };
  const range = r.headers.get("content-range") || "";
  const total = Number(range.split("/").pop());
  return Number.isFinite(total) ? total : null;
}
async function latestEvent(base: string, key: string) {
  const r = await fetch(`${base}/rest/v1/listening_events?select=played_at,track_name,artist_name,album_name,source&order=played_at.desc&limit=1`, {
    headers: { apikey: key, Authorization: `Bearer ${key}` },
  });
  if (!r.ok) return { error: `HTTP ${r.status}` };
  const rows = await r.json();
  return rows?.[0] ?? null;
}
async function handleTool(name: string, args: Record<string, unknown>) {
  if (name === "veyra_project_status") {
    const base = Deno.env.get("SUPABASE_URL");
    const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (!base || !key) throw new Error("Veyra database service is not configured.");
    const tables = ["listening_events", "veyra_playlist_registry", "veyra_playlist_snapshots", "veyra_playlist_snapshot_items"];
    const counts = await Promise.all(tables.map(async (t) => [t, await countTable(base, key, t)]));
    const latest = await latestEvent(base, key);
    return {
      project: "Veyra",
      supabase_project_ref: "vtgulubfqowbbsafpigh",
      counts: Object.fromEntries(counts),
      latest_stored_event: latest,
      access: "Read-only allowlisted overview. No arbitrary SQL or writes are exposed.",
    };
  }
  if (name === "statsfm_lookup_profile") {
    const username = String(args.username || "demavid").replace(/^@/, "").trim();
    if (!/^[a-zA-Z0-9_.-]{1,64}$/.test(username)) throw new Error("Invalid stats.fm username.");
    const url = `https://prod-api-k8s.stats.fm/api/v1/users/${encodeURIComponent(username)}`;
    const r = await fetch(url, { headers: { Accept: "application/json", "User-Agent": "Veyra-Claude-Bridge/1.0" } });
    const body = await r.text();
    let parsed: unknown;
    try { parsed = JSON.parse(body); } catch { parsed = body.slice(0, 1200); }
    return {
      username,
      endpoint_tested: url,
      http_status: r.status,
      result: parsed,
      note: "A successful username lookup is not proof of private listening-history access. Further endpoints must be tested separately and only within stats.fm's permitted access model.",
    };
  }
  if (name === "statsfm_probe_user_id") {
    const userId = String(args.user_id || "").trim();
    if (!userId || userId.length > 160 || /[^a-zA-Z0-9_-]/.test(userId)) throw new Error("Provide a valid stats.fm user ID.");
    const paths = [
      `https://prod-api-k8s.stats.fm/api/v1/users/${encodeURIComponent(userId)}`,
      `https://prod-api-k8s.stats.fm/api/v1/users/${encodeURIComponent(userId)}/profile`,
      `https://prod-api-k8s.stats.fm/api/v1/users/${encodeURIComponent(userId)}/streams/recent`,
    ];
    const results = await Promise.all(paths.map(async (url) => {
      try {
        const r = await fetch(url, { headers: { Accept: "application/json", "User-Agent": "Veyra-Claude-Bridge/1.0" } });
        const body = await r.text();
        let data: unknown;
        try { data = JSON.parse(body); } catch { data = body.slice(0, 500); }
        return { url, status: r.status, result: data };
      } catch (e) { return { url, error: String(e) }; }
    }));
    return { user_id: userId, results, note: "Read-only endpoint probes only. Authentication/privacy restrictions remain in force." };
  }
  throw new Error("Unknown tool.");
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method === "GET") return json({ name: "Veyra Claude Bridge", version: "0.1.0", protocol: VERSION, status: "running", authentication: "Bearer token required for MCP requests" });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  const expected = Deno.env.get("VEYRA_MCP_TOKEN");
  if (!expected) return json({ error: "Bridge is not activated. Configure VEYRA_MCP_TOKEN in Supabase Edge Function secrets." }, 503);
  const auth = req.headers.get("authorization") || "";
  const supplied = auth.startsWith("Bearer ") ? auth.slice(7) : "";
  if (!supplied || supplied.length !== expected.length || supplied !== expected) return json({ error: "Unauthorized" }, 401);

  let body: any;
  try { body = await req.json(); } catch { return json({ error: "Invalid JSON" }, 400); }
  if (body.method === "notifications/initialized") return new Response(null, { status: 202, headers: cors });
  if (body.method === "initialize") {
    return rpc(body.id, {
      protocolVersion: VERSION,
      capabilities: { tools: {} },
      serverInfo: { name: "veyra-claude-bridge", version: "0.1.0" },
      instructions: "Veyra is a private Spotify listening-history archive. Start with veyra_project_status. The confirmed stats.fm username is demavid. Use stats.fm tools read-only; do not claim private history access unless an endpoint demonstrably returns it. Never invent listening durations or completed plays. Preserve existing archive and security.",
    });
  }
  if (body.method === "ping") return rpc(body.id, {});
  if (body.method === "tools/list") {
    return rpc(body.id, { tools: [
      { name: "veyra_project_status", description: "Read-only counts and newest event from the existing Veyra Supabase archive and playlist snapshot tables.", inputSchema: { type: "object", properties: {}, additionalProperties: false } },
      { name: "statsfm_lookup_profile", description: "Probe the official stats.fm API using a username. Defaults to the confirmed username demavid. Read-only; does not bypass privacy or authentication.", inputSchema: { type: "object", properties: { username: { type: "string", description: "stats.fm username, e.g. demavid" } }, additionalProperties: false } },
      { name: "statsfm_probe_user_id", description: "Probe documented stats.fm user/profile/recent-stream endpoints for a supplied user ID. Read-only and diagnostic only.", inputSchema: { type: "object", properties: { user_id: { type: "string" } }, required: ["user_id"], additionalProperties: false } },
    ] });
  }
  if (body.method === "tools/call") {
    const name = String(body.params?.name || "");
    try {
      const result = await handleTool(name, body.params?.arguments || {});
      return rpc(body.id, textResult(result));
    } catch (e) {
      return rpc(body.id, { isError: true, content: [{ type: "text", text: String(e) }] });
    }
  }
  return err(body.id ?? null, -32601, "Method not found");
});