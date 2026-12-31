// Supplementary second record from the official Last.fm API (user.getRecentTracks).
// Stored apart from listening_events; a scrobble is not merged into the canonical archive.
const API = "https://ws.audioscrobbler.com/2.0/";
const PAGES = 5, LIMIT = 200, OVERLAP = 3600, FIRST_LOOKBACK = 14 * 86400;
const TIMEOUT = 10000;

export function toRows(body) {
  const list = [body?.recenttracks?.track ?? []].flat();
  return list.flatMap(t => {
    const uts = Number(t?.date?.uts);
    const track = t?.name, artist = t?.artist?.["#text"];
    // the now-playing item has no date and is not a scrobble
    if (t?.["@attr"]?.nowplaying === "true" || !Number.isInteger(uts) || uts <= 0 || !track || !artist) return [];
    return [{ scrobbled_at: new Date(uts * 1000).toISOString(), track_name: String(track).slice(0, 500),
      artist_name: String(artist).slice(0, 500), album_name: t.album?.["#text"]?.slice(0, 500) || null }];
  });
}

export async function handle(req, env, fetcher = fetch, now = Date.now) {
  const given = req.headers.get("x-poll-secret") ?? "";
  if (!/^[0-9a-f]{64}$/.test(given)) return new Response("Unauthorized", { status: 401 });
  const { SUPABASE_URL: url, SUPABASE_SERVICE_ROLE_KEY: key, LASTFM_USER: user, LASTFM_API_KEY: apiKey } = env;
  if (!url || !key || !user || !apiKey) return Response.json({ error: "server not configured" }, { status: 500 });
  const api = `${url}/rest/v1`;
  const auth = { apikey: key, authorization: `Bearer ${key}`, "content-type": "application/json" };
  const call = (u, init = {}) => fetcher(u, { ...init, signal: AbortSignal.timeout(TIMEOUT) });
  const fail = what => Response.json({ error: what }, { status: 502 });
  try {
    const check = await call(`${api}/rpc/veyra_verify_poll_secret`, { method: "POST", headers: auth, body: JSON.stringify({ p_secret: given }) });
    if (!check.ok) return fail(`secret check ${check.status}`);
    if ((await check.json()) !== true) return new Response("Unauthorized", { status: 401 });

    const last = await call(`${api}/veyra_lastfm_scrobbles?select=scrobbled_at&order=scrobbled_at.desc&limit=1`, { headers: auth });
    if (!last.ok) return fail(`checkpoint ${last.status}`);
    const [latest] = await last.json();
    const from = latest ? Math.floor(Date.parse(latest.scrobbled_at) / 1000) - OVERLAP : Math.floor(now() / 1000) - FIRST_LOOKBACK;
    const to = Math.floor(now() / 1000);

    const page = async n => {
      const q = new URLSearchParams({ method: "user.getrecenttracks", user, api_key: apiKey, format: "json", limit: LIMIT, from, to, page: n });
      const res = await call(`${API}?${q}`);
      if (!res.ok) throw new Error("lastfm");
      const body = await res.json();
      if (body.error || !body.recenttracks) throw new Error("lastfm");
      return body;
    };
    const first = await page(1);
    const total = Number(first.recenttracks["@attr"]?.totalPages ?? 1);
    let saved = 0;
    // Pages are newest first: write oldest first so a capped or failed run never leaves a hole.
    for (let n = total, used = 0; n >= 1 && used < PAGES; n--, used++) {
      const rows = toRows(n === 1 ? first : await page(n)).reverse();
      if (!rows.length) continue;
      const res = await call(`${api}/veyra_lastfm_scrobbles?on_conflict=scrobbled_at,artist_name,track_name`, {
        method: "POST", headers: { ...auth, prefer: "resolution=ignore-duplicates" }, body: JSON.stringify(rows) });
      if (!res.ok) return fail(`insert ${res.status}`);
      saved += rows.length;
    }
    return Response.json({ processed: saved, more: total > PAGES });
  } catch {
    return fail("upstream timeout or bad response");
  }
}
