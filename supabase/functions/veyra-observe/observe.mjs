// Records what stats.fm (unofficial, third party) says is playing now.
// One row per poll. Observations are NOT completed streams and are never
// written to listening_events.
const PUBLIC = "https://api.stats.fm/api/v1/users/15fojjt6bzjyek5g05g1azmy5/streams/current";
const TIMEOUT = 10000;
const text = v => (typeof v === "string" && v.trim() ? v.slice(0, 500) : null);

export function toRow(body) {
  const i = body?.item;
  const t = i?.track;
  const name = text(t?.name);
  const played = Date.parse(i?.date);
  if (i?.isPlaying !== true || !name || Number.isNaN(played)) return null;
  return {
    played_at: new Date(played).toISOString(),
    track_id: text(t.externalIds?.spotify?.[0]),
    track_name: name,
    artist_names: (Array.isArray(t.artists) ? t.artists : []).map(a => a?.name).filter(Boolean).join(", ").slice(0, 500),
    progress_ms: Number.isInteger(i.progressMs) && i.progressMs >= 0 && i.progressMs <= 2147483647 ? i.progressMs : null,
    device_name: text(i.deviceName),
  };
}

export async function handle(req, env, fetcher = fetch) {
  if (req.method !== "POST") return new Response("Method not allowed", { status: 405 });
  const given = req.headers.get("x-poll-secret") ?? "";
  if (!/^[0-9a-f]{64}$/.test(given)) return new Response("Unauthorized", { status: 401 });
  if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) return Response.json({ error: "server not configured" }, { status: 500 });
  const api = `${env.SUPABASE_URL}/rest/v1`;
  const auth = { apikey: env.SUPABASE_SERVICE_ROLE_KEY, authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`, "content-type": "application/json" };
  const call = (url, init = {}) => fetcher(url, { ...init, signal: AbortSignal.timeout(TIMEOUT) });
  try {
    const check = await call(`${api}/rpc/veyra_verify_poll_secret`, { method: "POST", headers: auth, body: JSON.stringify({ p_secret: given }) });
    if (!check.ok) return Response.json({ error: `secret check ${check.status}` }, { status: 502 });
    if ((await check.json()) !== true) return new Response("Unauthorized", { status: 401 });

    const res = await call(PUBLIC);
    if (res.status === 204) return Response.json({ recorded: false });
    if (!res.ok) return Response.json({ error: `stats.fm ${res.status}` }, { status: 502 });
    const row = toRow(await res.json());
    if (!row) return Response.json({ recorded: false });
    // observed_at is filled by the database, so every poll keeps its own progress.
    const saved = await call(`${api}/veyra_playback_observations`, { method: "POST", headers: auth, body: JSON.stringify(row) });
    if (!saved.ok) return Response.json({ error: `insert ${saved.status}` }, { status: 502 });
    return Response.json({ recorded: true });
  } catch {
    return Response.json({ error: "upstream timeout or bad response" }, { status: 502 });
  }
}
