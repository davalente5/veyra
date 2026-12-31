// Copies recent listens from ListenBrainz (free, public read, no token) into their own
// table. A second record only: never written to listening_events. ListenBrainz's
// Spotify import reads Spotify too, so it can share Spotify's gaps.
const PUBLIC = "https://api.listenbrainz.org/1/user/Demavid/listens?count=100";
const TIMEOUT = 10000;
const text = v => (typeof v === "string" && v.trim() ? v.slice(0, 500) : null);

export function toRows(body) {
  const list = body?.payload?.listens;
  if (!Array.isArray(list)) throw new Error("unexpected response");
  return list.flatMap(l => {
    const m = l?.track_metadata;
    const track = text(m?.track_name);
    const artist = text(m?.artist_name);
    const at = l?.listened_at;
    if (!track || !artist || !Number.isInteger(at) || at <= 0 || at > 4102444800) return [];
    return [{
      listened_at: new Date(at * 1000).toISOString(),
      track_name: track,
      artist_name: artist,
      spotify_url: text(m.additional_info?.spotify_id),
    }];
  });
}

export async function handle(req, env, fetcher = fetch) {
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
    if (!res.ok) return Response.json({ error: `listenbrainz ${res.status}` }, { status: 502 });
    const rows = toRows(await res.json());
    if (!rows.length) return Response.json({ fetched: 0 });
    const saved = await call(`${api}/veyra_listenbrainz_listens?on_conflict=listened_at,track_name,artist_name`, {
      method: "POST", headers: { ...auth, prefer: "resolution=ignore-duplicates" }, body: JSON.stringify(rows),
    });
    if (!saved.ok) return Response.json({ error: `insert ${saved.status}` }, { status: 502 });
    return Response.json({ fetched: rows.length });
  } catch {
    return Response.json({ error: "upstream timeout or bad response" }, { status: 502 });
  }
}
