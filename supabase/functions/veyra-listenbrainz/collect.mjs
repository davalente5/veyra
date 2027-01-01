// Supplementary second record from the public ListenBrainz API (free, no key needed to read).
// Stored apart from listening_events; listens are never merged into the canonical archive.
const API = "https://api.listenbrainz.org/1/user/Demavid";
const COUNT = 1000, PAGES = 5, DAYS = 3, MAX_DAYS = 30, TIMEOUT = 10000;

export function toRows(listens) {
  return listens.flatMap(l => {
    const ts = l?.listened_at, m = l?.track_metadata ?? {}, info = m.additional_info ?? {};
    if (!Number.isInteger(ts) || ts <= 0 || !m.track_name || !m.artist_name) return [];
    const text = v => typeof v === "string" && v ? v.slice(0, 500) : null;
    return [{ listened_at: new Date(ts * 1000).toISOString(), artist_name: text(String(m.artist_name)),
      track_name: text(String(m.track_name)), album_name: text(m.release_name),
      // ListenBrainz's Spotify import puts a full track URL in spotify_id.
      spotify_url: text(info.spotify_id), client: text(info.submission_client ?? info.media_player),
      service: text(info.music_service_name ?? info.music_service) }];
  });
}

export async function handle(req, env, fetcher = fetch, now = Date.now) {
  if (req.method !== "POST") return new Response("Method not allowed", { status: 405 });
  const given = req.headers.get("x-poll-secret") ?? "";
  if (!/^[0-9a-f]{64}$/.test(given)) return new Response("Unauthorized", { status: 401 });
  const { SUPABASE_URL: url, SUPABASE_SERVICE_ROLE_KEY: key } = env;
  if (!url || !key) return Response.json({ error: "server not configured" }, { status: 500 });
  const api = `${url}/rest/v1`;
  const auth = { apikey: key, authorization: `Bearer ${key}`, "content-type": "application/json" };
  const call = (u, init = {}) => fetcher(u, { ...init, signal: AbortSignal.timeout(TIMEOUT) });
  const fail = (what, status = 502) => Response.json({ error: what }, { status });
  try {
    const check = await call(`${api}/rpc/veyra_verify_poll_secret`, { method: "POST", headers: auth, body: JSON.stringify({ p_secret: given }) });
    if (!check.ok) return fail(`secret check ${check.status}`);
    if ((await check.json()) !== true) return new Response("Unauthorized", { status: 401 });

    const input = await req.json().catch(() => ({}));
    const days = Math.min(Math.max(Math.trunc(Number(input.days)) || DAYS, 1), MAX_DAYS);

    // Re-read a rolling window each run, so late (offline) submissions are still picked up.
    const from = Math.floor(now() / 1000) - days * 86400;
    // Backfill: when a run hits the page cap it returns next_max_ts; pass it back as max_ts to continue.
    const start = Math.trunc(Number(input.max_ts));
    let max = start > 0 ? start : undefined, next = null, more = false;
    const rows = [];
    for (let page = 0; page < PAGES; page++) {
      const res = await call(`${API}/listens?count=${COUNT}${max ? `&max_ts=${max}` : ""}`);
      if (res.status === 429) return fail("rate limited", 429);
      if (!res.ok) return fail(`listenbrainz ${res.status}`);
      const listens = (await res.json())?.payload?.listens;
      if (!Array.isArray(listens)) return fail("bad response");
      rows.push(...toRows(listens.filter(l => l?.listened_at >= from)));
      const oldest = Math.min(...listens.map(l => l?.listened_at).filter(Number.isInteger));
      more = listens.length === COUNT && oldest > from;
      if (!more) break;
      max = oldest + 1; // overlap one second; duplicates are ignored on insert
      if (page === PAGES - 1) next = max;
    }
    if (rows.length) {
      const res = await call(`${api}/veyra_listenbrainz_listens?on_conflict=listened_at,artist_name,track_name`, {
        method: "POST", headers: { ...auth, prefer: "resolution=ignore-duplicates" }, body: JSON.stringify(rows.reverse()) });
      if (!res.ok) return fail(`insert ${res.status}`);
    }
    return Response.json({ seen: rows.length, more, next_max_ts: next });
  } catch {
    return fail("upstream timeout or bad response");
  }
}
