// Records what stats.fm says is playing now. Observations are NOT completed streams
// and are never written to listening_events.
const PUBLIC = "https://api.stats.fm/api/v1/users/15fojjt6bzjyek5g05g1azmy5/streams/current";

export function toRow(body) {
  const i = body?.item;
  const t = i?.track;
  if (!i?.isPlaying || !t?.name || !i.date) return null;
  return {
    observed_at: i.date,
    track_id: t.externalIds?.spotify?.[0] ?? null,
    track_name: t.name,
    artist_names: (t.artists ?? []).map(a => a.name).join(", "),
    progress_ms: Number.isInteger(i.progressMs) ? i.progressMs : null,
    device_name: i.deviceName ?? null,
  };
}

export async function handle(req, env, fetcher = fetch) {
  const api = `${env.SUPABASE_URL}/rest/v1`;
  const auth = { apikey: env.SUPABASE_SERVICE_ROLE_KEY, authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`, "content-type": "application/json" };
  const given = req.headers.get("x-poll-secret") ?? "";
  if (!/^[0-9a-f]{64}$/.test(given)) return new Response("Unauthorized", { status: 401 });
  const check = await fetcher(`${api}/rpc/veyra_verify_poll_secret`, { method: "POST", headers: auth, body: JSON.stringify({ p_secret: given }) });
  if (!check.ok || (await check.json()) !== true) return new Response("Unauthorized", { status: 401 });

  const res = await fetcher(PUBLIC, { signal: AbortSignal.timeout(10000) });
  if (res.status === 204) return Response.json({ recorded: false });
  if (!res.ok) return Response.json({ error: `stats.fm ${res.status}` }, { status: 502 });
  const row = toRow(await res.json());
  if (!row) return Response.json({ recorded: false });
  const saved = await fetcher(`${api}/veyra_playback_observations?on_conflict=observed_at`, {
    method: "POST", headers: { ...auth, prefer: "resolution=ignore-duplicates" }, body: JSON.stringify(row),
  });
  if (!saved.ok) return Response.json({ error: `insert ${saved.status}` }, { status: 502 });
  return Response.json({ recorded: true });
}
