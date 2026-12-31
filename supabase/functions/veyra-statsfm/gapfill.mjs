// Gap filler: public stats.fm recent streams -> listening_events.
// Needs no Spotify app and no Make credits. Insert-only; never fills ms_played.
export const SOURCE = "statsfm_public";
const API = "https://prod-api-k8s.stats.fm/api/v1/users";
const TOLERANCE_MS = 2000;
const MIN_AGE_MS = 3 * 3600_000; // give the primary capture time to store it first

export function normalise(items) {
  const rows = [];
  let invalid = 0;
  for (const item of items) {
    const at = Date.parse(item?.endTime);
    const t = item?.track;
    const id = t?.externalIds?.spotify?.[0];
    if (item?.platform !== "SPOTIFY" || Number.isNaN(at) || !/^[A-Za-z0-9]{22}$/.test(id ?? "")) { invalid++; continue; }
    const playedAt = new Date(at).toISOString();
    const uri = `spotify:track:${id}`;
    const key = `${playedAt}|${uri}`;
    rows.push({
      event_key: key, dedupe_key: key, played_at: playedAt, source: SOURCE, track_uri: uri,
      track_name: t.name ?? null, album_name: t.albums?.[0]?.name ?? null,
      artist_name: (t.artists ?? []).map(a => a.name).join(", ") || null,
      raw_event: { captured_by: "veyra-statsfm", statsfm_duration_ms: item.durationMs ?? null, context_uri: item.contextId ?? null },
    });
  }
  return { rows: rows.sort((a, b) => a.played_at.localeCompare(b.played_at)), invalid };
}

// Suppress a cross-source duplicate only when both track identity and time agree.
// A time-only match can discard a different song played in the same two-second window.
export function select(rows, storedEvents, archiveMaxMs, now, archiveBoundaryEvents = []) {
  const sameTrackNear = (row, events) => events.some(event =>
    event?.track_uri === row.track_uri &&
    Number.isFinite(Date.parse(event?.played_at)) &&
    Math.abs(Date.parse(event.played_at) - Date.parse(row.played_at)) <= TOLERANCE_MS
  );
  return rows.filter(row => {
    const at = Date.parse(row.played_at);
    if (at <= archiveMaxMs || at > now - MIN_AGE_MS) return false;
    if (sameTrackNear(row, archiveBoundaryEvents)) return false;
    if (sameTrackNear(row, storedEvents)) return false;
    return true;
  });
}

export async function handle(req, env, deps = {}) {
  const f = deps.fetch ?? fetch;
  const now = (deps.now ?? Date.now)();
  if (req.method !== "POST") return new Response("Use POST", { status: 405 });
  if (!env.POLL_SECRET || req.headers.get("x-poll-secret") !== env.POLL_SECRET) return new Response("Unauthorized", { status: 401 });
  const missing = ["SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY", "STATSFM_USER_ID"].filter(k => !env[k]);
  if (missing.length) return Response.json({ error: "missing configuration", missing }, { status: 500 });

  const key = env.SUPABASE_SERVICE_ROLE_KEY;
  const call = async (url, init = {}) => {
    const res = await f(url, { ...init, signal: AbortSignal.timeout(15_000) });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return res.json();
  };
  const db = (path, init = {}) => call(`${env.SUPABASE_URL}/rest/v1/${path}`, {
    ...init, headers: { apikey: key, authorization: `Bearer ${key}`, "content-type": "application/json", ...init.headers },
  });

  try {
    const data = await call(`${API}/${encodeURIComponent(env.STATSFM_USER_ID)}/streams/recent`);
    if (!Array.isArray(data?.items)) throw new Error("unexpected stats.fm response");
    const { rows, invalid } = normalise(data.items);
    const result = { fetched: data.items.length, invalid, inserted: 0, possible_gap: false };
    if (!rows.length) return Response.json(result);

    const archive = await db("listening_events?select=played_at&source=eq.spotify_extended_history&order=played_at.desc&limit=1");
    const from = new Date(Date.parse(rows[0].played_at) - TOLERANCE_MS).toISOString();
    const to = new Date(Date.parse(rows.at(-1).played_at) + TOLERANCE_MS).toISOString();
    const stored = await db(`listening_events?select=played_at,track_uri&played_at=gte.${encodeURIComponent(from)}&played_at=lte.${encodeURIComponent(to)}&limit=1000`);
    const before = await db(`listening_events?select=played_at&played_at=lt.${encodeURIComponent(from)}&order=played_at.desc&limit=1`);
    // Nothing overlaps although older plays exist: plays may have scrolled out of the stats.fm window.
    result.possible_gap = stored.length === 0 && before.length > 0;

    const archiveMaxMs = archive[0] ? Date.parse(archive[0].played_at) : 0;
    let archiveBoundaryEvents = [];
    if (archiveMaxMs > 0) {
      const boundaryFrom = new Date(archiveMaxMs - TOLERANCE_MS).toISOString();
      const boundaryTo = new Date(archiveMaxMs + TOLERANCE_MS).toISOString();
      archiveBoundaryEvents = await db(
        `listening_events?select=played_at,track_uri&source=eq.spotify_extended_history&played_at=gte.${encodeURIComponent(boundaryFrom)}&played_at=lte.${encodeURIComponent(boundaryTo)}&limit=1000`
      );
    }

    const fresh = select(rows, stored, archiveMaxMs, now, archiveBoundaryEvents);
    if (fresh.length) {
      const done = await db("listening_events?on_conflict=event_key", {
        method: "POST", headers: { prefer: "resolution=ignore-duplicates,return=representation" }, body: JSON.stringify(fresh),
      });
      result.inserted = done.length;
    }
    return Response.json(result);
  } catch (e) {
    console.error("veyra-statsfm:", e.message);
    return Response.json({ error: "gap fill failed" }, { status: 502 });
  }
}
