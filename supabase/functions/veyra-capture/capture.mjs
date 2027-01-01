// Spotify Recently Played -> listening_events.
// Never updates or deletes a listening row and never fills ms_played.
export const SOURCE = "spotify_recently_played";
export const STATE_KEY = "veyra_capture";
const RUNNER = "veyra-capture";
const API = "https://api.spotify.com/v1/me/player/recently-played";
const TOKEN_URL = "https://accounts.spotify.com/api/token";
const PAGE = 50;
const MAX_PAGES = 5;
const CAPTURE_BUDGET_MS = 90_000; // Spotify polling budget
const FUNCTION_DEADLINE_MS = 140_000; // reserve 10 s of the 150 s Edge Function allowance for cleanup
const ATTEMPTS = 3;
const SHORT_WAIT_S = 10; // longer Retry-After values are deferred to a later run
const STALE_MS = 5 * 60_000;
const LEASE_TTL_S = 120;

export class CaptureError extends Error {
  constructor(code, message, extra = {}) { super(message); this.code = code; Object.assign(this, extra); }
}

const enc = new TextEncoder();
const b64 = bytes => btoa(String.fromCharCode(...new Uint8Array(bytes)));
const unb64 = text => Uint8Array.from(atob(text), c => c.charCodeAt(0));
const sha = async text => b64(await crypto.subtle.digest("SHA-256", enc.encode(text)));
const aesKey = async secret => crypto.subtle.importKey("raw", await crypto.subtle.digest("SHA-256", enc.encode(secret)), "AES-GCM", false, ["encrypt", "decrypt"]);
export async function seal(secret, text) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  return { iv: b64(iv), data: b64(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, await aesKey(secret), enc.encode(text))) };
}
export async function open(secret, box) {
  return new TextDecoder().decode(await crypto.subtle.decrypt({ name: "AES-GCM", iv: unb64(box.iv) }, await aesKey(secret), unb64(box.data)));
}
async function sameSecret(a, b) {
  const [x, y] = await Promise.all([sha(a), sha(b)]);
  let diff = 0;
  for (let i = 0; i < x.length; i++) diff |= x.charCodeAt(i) ^ y.charCodeAt(i);
  return diff === 0;
}

// Retries network errors, timeouts and 5xx. Errors never include response bodies or headers.
async function request(ctx, label, url, init = {}, { attempts = ATTEMPTS, deadlineAt = ctx.captureDeadlineAt } = {}) {
  for (let n = 1; ; n++) {
    let res;
    try {
      const remaining = deadlineAt == null ? ctx.timeoutMs : deadlineAt - ctx.now();
      if (remaining <= 0) throw new CaptureError("time_budget_exhausted", `${label}: execution budget exhausted`);
      const timeoutMs = Math.max(1, Math.min(ctx.timeoutMs, remaining));
      res = await ctx.fetch(url, { ...init, signal: AbortSignal.timeout(timeoutMs) });
      const text = await res.text();
      let body = null;
      try { body = text ? JSON.parse(text) : null; } catch { if (res.ok) throw new CaptureError("bad_response", `${label}: invalid JSON`); }
      if (res.ok) return body;
      if (res.status === 429) {
        const wait = Number(res.headers.get("retry-after")) || 60;
        const quota = body?.reason === "QUOTA_EXCEEDED" || body?.error?.reason === "QUOTA_EXCEEDED";
        if (!quota && wait <= SHORT_WAIT_S && n < attempts) {
          if (deadlineAt != null && deadlineAt - ctx.now() <= wait * 1000)
            throw new CaptureError("time_budget_exhausted", `${label}: execution budget exhausted`);
          await ctx.sleep(wait * 1000);
          continue;
        }
        throw new CaptureError(quota ? "quota_exceeded" : "rate_limited", `${label}: HTTP 429`, { retryAfter: wait });
      }
      if (res.status >= 500 && n < attempts) {
        const backoff = 500 * 2 ** n;
        if (deadlineAt != null && deadlineAt - ctx.now() <= backoff)
          throw new CaptureError("time_budget_exhausted", `${label}: execution budget exhausted`);
        await ctx.sleep(backoff);
        continue;
      }
      const oauth = ["invalid_grant", "invalid_client"].includes(body?.error) ? body.error : null;
      throw new CaptureError(oauth ?? `http_${res.status}`, `${label}: HTTP ${res.status}${oauth ? ` ${oauth}` : ""}`, { status: res.status });
    } catch (e) {
      if (e instanceof CaptureError) throw e;
      if (n >= attempts) throw new CaptureError("network", `${label}: network error or timeout`);
      const backoff = 500 * 2 ** n;
      if (deadlineAt != null && deadlineAt - ctx.now() <= backoff)
        throw new CaptureError("time_budget_exhausted", `${label}: execution budget exhausted`);
      await ctx.sleep(backoff);
    }
  }
}

function store(ctx) {
  const rest = `${ctx.env.SUPABASE_URL}/rest/v1`;
  const key = ctx.env.SUPABASE_SERVICE_ROLE_KEY;
  const headers = prefer => ({ apikey: key, authorization: `Bearer ${key}`, "content-type": "application/json", ...(prefer && { prefer }) });
  const call = (label, path, init, opts) => request(ctx, label, `${rest}/${path}`, init, opts);
  return {
    get: (label, path) => call(label, path, { headers: headers() }),
    acquireLease: ownerId => call("Acquire capture lease", "rpc/veyra_acquire_capture_lease", { method: "POST", headers: headers(), body: JSON.stringify({ p_lease_key: RUNNER, p_owner_id: ownerId, p_ttl_seconds: LEASE_TTL_S }) }),
    renewLease: lease => call("Renew capture lease", "rpc/veyra_renew_capture_lease", { method: "POST", headers: headers(), body: JSON.stringify({ p_lease_key: RUNNER, p_owner_id: lease.ownerId, p_fencing_token: lease.token, p_ttl_seconds: LEASE_TTL_S }) }),
    releaseLease: lease => call("Release capture lease", "rpc/veyra_release_capture_lease", { method: "POST", headers: headers(), body: JSON.stringify({ p_lease_key: RUNNER, p_owner_id: lease.ownerId, p_fencing_token: lease.token }) }, { attempts: 1 }),
    saveState: (value, lease) => call("Save fenced state", "rpc/veyra_commit_capture_state", { method: "POST", headers: headers(), body: JSON.stringify({ p_lease_key: RUNNER, p_owner_id: lease.ownerId, p_fencing_token: lease.token, p_state_key: STATE_KEY, p_state_value: value }) }),
    getSpotifyCredential: () => call("Load Spotify credential", "veyra_spotify_credentials?select=encrypted_refresh_token,spotify_user_id,spotify_display_name,granted_scope,authorized_at,credential_revision&singleton=eq.true"),
    saveSpotifyCredential: (value, lease) => call("Save rotated Spotify credential", "rpc/veyra_rotate_spotify_refresh_token", {
      method: "POST",
      headers: headers(),
      body: JSON.stringify({
        p_lease_owner_id: lease.ownerId,
        p_fencing_token: lease.token,
        p_expected_revision: value.credential_revision,
        p_spotify_user_id: value.spotify_user_id,
        p_encrypted_refresh_token: value.encrypted_refresh_token,
        p_updated_at: value.updated_at,
      }),
    }),
    insertEvents: rows => call("Insert", "listening_events?on_conflict=event_key", { method: "POST", headers: headers("resolution=ignore-duplicates,return=representation"), body: JSON.stringify(rows) }),
    // Not retried: a lost response would create a second run row.
    startRun: row => call("Start run", "flowforge_sync_runs", { method: "POST", headers: headers("return=representation"), body: JSON.stringify(row) }, { attempts: 1 }),
    patchRuns: (filter, patch) => call("Update run", `flowforge_sync_runs?source=eq.${SOURCE}&metadata->>runner=eq.${RUNNER}&${filter}`, { method: "PATCH", headers: headers("return=minimal"), body: JSON.stringify(patch) }),
  };
}

export function normalise(items) {
  const rows = new Map();
  let invalid = 0, unsupported = 0;
  for (const item of items) {
    const t = item?.track;
    const at = Date.parse(item?.played_at);
    if (!t?.uri || Number.isNaN(at)) { invalid++; continue; }
    if ((t.type && t.type !== "track") || !/^spotify:(track|local):/.test(t.uri)) { unsupported++; continue; }
    const playedAt = new Date(at).toISOString(); // same form as the keys Make stored
    const key = `${playedAt}|${t.uri}`;
    rows.set(key, {
      event_key: key, dedupe_key: key, played_at: playedAt, source: SOURCE,
      track_uri: t.uri, track_name: t.name ?? null, album_name: t.album?.name ?? null,
      artist_name: (t.artists ?? []).map(a => a.name).join(", ") || null,
      // Catalogue length, not listening time.
      raw_event: { captured_by: RUNNER, track_duration_ms: t.duration_ms ?? null, context_uri: item.context?.uri ?? null },
    });
  }
  return { rows: [...rows.values()].sort((a, b) => a.played_at.localeCompare(b.played_at)), invalid, unsupported };
}

async function renewLease(db, lease) {
  const renewed = await db.renewLease(lease);
  if (renewed !== true) throw new CaptureError("lease_lost", "Capture lease expired or was taken by another run");
}

async function accessToken(ctx, db, state, lease) {
  const { env } = ctx;
  await renewLease(db, lease);
  if (!env.TOKEN_KEY || !env.SPOTIFY_CLIENT_ID || !env.SPOTIFY_CLIENT_SECRET)
    throw new CaptureError("missing_configuration", "Spotify capture credentials are not configured");
  const rows = await db.getSpotifyCredential();
  const credential = rows?.[0];
  if (!credential?.encrypted_refresh_token)
    throw new CaptureError("reauthorization_required", "Connect Spotify through Veyra's OAuth page before capture");
  if (!Number.isSafeInteger(credential.credential_revision) || credential.credential_revision < 1)
    throw new CaptureError("credential_migration_required", "Apply the Spotify credential revision migration before capture");
  const refresh = await open(env.TOKEN_KEY, credential.encrypted_refresh_token);
  const origin = await sha(refresh);
  if (state.needs_reauth === origin)
    throw new CaptureError("reauthorization_required", "Spotify re-authorisation required: reconnect Spotify through Veyra");
  try {
    const out = await request(ctx, "Spotify token", TOKEN_URL, {
      method: "POST",
      headers: { authorization: "Basic " + btoa(`${env.SPOTIFY_CLIENT_ID}:${env.SPOTIFY_CLIENT_SECRET}`), "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ grant_type: "refresh_token", refresh_token: refresh }).toString(),
    }, { deadlineAt: ctx.spotifyDeadlineAt });
    if (!out?.access_token) throw new CaptureError("bad_response", "Spotify token: no access token");
    delete state.needs_reauth;
    if (out.refresh_token && out.refresh_token !== refresh) {
      credential.encrypted_refresh_token = await seal(env.TOKEN_KEY, out.refresh_token);
      credential.updated_at = new Date(ctx.now()).toISOString();
      try {
        await renewLease(db, lease);
        if (await db.saveSpotifyCredential(credential, lease) !== true)
          throw new CaptureError("credential_conflict", "Spotify credential changed during token refresh");
      } catch {
        state.needs_reauth = origin;
        throw new CaptureError("reauthorization_required", "Spotify rotated its refresh token but Veyra could not safely persist it; reconnect Spotify");
      }
    }
    return out.access_token;
  } catch (e) {
    if (e.code === "invalid_grant") {
      state.needs_reauth = origin;
      throw new CaptureError("reauthorization_required", "Spotify re-authorisation required: reconnect Spotify through Veyra");
    }
    throw e;
  }
}

async function fetchRecent(ctx, db, state, lease) {
  let token = await accessToken(ctx, db, state, lease);
  let refreshed = false;
  let budgetExhausted = false;
  const items = [];
  const since = state.cursor ? Date.parse(state.cursor) : null;
  let url = `${API}?limit=${PAGE}`, pages = 0;
  let fallback = null; // Spotify's own next URL, kept while the overlapping one is tried
  const fetched = new Set();
  const playKey = i => `${i?.played_at}|${i?.track?.uri}`;
  let reachedCursor = since === null;
  while (url && pages < MAX_PAGES) {
    if (ctx.spotifyDeadlineAt != null && ctx.spotifyDeadlineAt <= ctx.now()) {
      budgetExhausted = true;
      break;
    }
    let data;
    try {
      await renewLease(db, lease);
      data = await request(ctx, "Spotify recently-played", url, { headers: { authorization: `Bearer ${token}` } }, { deadlineAt: ctx.spotifyDeadlineAt });
    } catch (e) {
      if (e.code === "time_budget_exhausted") {
        budgetExhausted = true;
        break;
      }
      if (e.status !== 401 || refreshed) throw e;
      refreshed = true;
      token = await accessToken(ctx, db, state, lease);
      continue;
    }
    pages++;
    const page = data?.items ?? [];
    const added = page.filter(i => !fetched.has(playKey(i)));
    const validTimes = page.map(i => Date.parse(i.played_at)).filter(n => !Number.isNaN(n));
    const oldest = validTimes.length ? Math.min(...validTimes) : null;
    if (fallback && !added.length) {
      // A full page containing only one timestamp cannot prove that all plays at
      // that instant were returned: the exclusive timestamp cursor has no offset.
      if (page.length === PAGE && validTimes.length === PAGE && validTimes.every(t => t === oldest))
        return { items, pages, reachedCursor, tieOverflow: true };
      url = fallback;
      fallback = null;
      continue;
    }
    fallback = null;
    for (const i of added) fetched.add(playKey(i));
    items.push(...added);
    if (since !== null && oldest !== null && oldest <= since) {
      reachedCursor = true;
      // Equal is not enough to stop: more plays with that timestamp may be on the next page.
      if (oldest < since) break;
    }
    if (!page.length) break;
    url = typeof data.next === "string" && data.next.startsWith(API) ? data.next : null;
    // `before` is exclusive, so Spotify's next page would skip plays tied with this
    // page's oldest one. Ask for one millisecond *above* it and discard the repeats.
    const overlap = url && oldest !== null ? new URL(url) : null;
    if (overlap?.searchParams.has("before")) {
      overlap.searchParams.set("before", String(oldest + 1));
      fallback = url;
      url = overlap.href;
    }
  }
  return { items, pages, reachedCursor, tieOverflow: false, budgetExhausted };
}

async function capture(ctx, db, state, m, lease) {
  // Migrate the existing Make checkpoint on first run; do not invent a cursor.
  if (!state.cursor) {
    // The legacy AFTER INSERT trigger can move its JSON checkpoint backwards when a late play is inserted.
    // Derive the bootstrap cursor from the actual maximum stored play instead.
    const latest = await db.get("Load latest captured play", "listening_events?select=played_at&source=eq.spotify_recently_played&order=played_at.desc,id.desc&limit=1");
    const baseline = latest?.[0]?.played_at;
    if (baseline && !Number.isNaN(Date.parse(baseline))) state.cursor = new Date(baseline).toISOString();
  }
  const { items, pages, reachedCursor, tieOverflow, budgetExhausted } = await fetchRecent(ctx, db, state, lease);
  m.fetched = items.length;
  m.pages = pages;
  const previous = state.cursor;
  if (!reachedCursor && !tieOverflow) {
    const oldest = items.map(i => Date.parse(i.played_at)).filter(n => !Number.isNaN(n));
    m.gap = { after: previous, before: oldest.length ? new Date(Math.min(...oldest)).toISOString() : null };
  }
  await storePlays(db, items, m, lease, previous);
  if (tieOverflow) throw new CaptureError("timestamp_tie_overflow", "A full Spotify page contains only one timestamp; known plays were processed but completeness cannot be established, so the cursor is held");
  if (budgetExhausted && reachedCursor)
    throw new CaptureError("time_budget_exhausted", "Capture budget exhausted at the checkpoint boundary; cursor held for an idempotent retry");
  // Only reached once everything fetched is stored.
  if (m.newest && (!state.cursor || Date.parse(m.newest) > Date.parse(state.cursor))) state.cursor = m.newest;
  if (m.gap) {
    // Keep what Spotify still has and remember the hole, so later runs carry on.
    // Holding the cursor instead would fail every run from here on and lose more.
    if (state.cursor !== previous) state.gaps = [...(state.gaps ?? []), { ...m.gap, detected_at: new Date(ctx.now()).toISOString() }];
    throw new CaptureError(budgetExhausted ? "time_budget_exhausted" : "history_gap", budgetExhausted
      ? "Capture budget exhausted before the prior checkpoint; available plays stored and the unprocessed interval recorded"
      : "Spotify's available window did not reach the previous checkpoint; available plays stored and gap recorded");
  }
  if (budgetExhausted)
    throw new CaptureError("time_budget_exhausted", "Capture budget exhausted; available plays stored and the cursor advanced");
}

async function storePlays(db, items, m, lease, previousCursor) {
  // Reprocess the boundary timestamp: another track can share that exact instant.
  // Existing-event checks and database unique keys discard the already-stored boundary play.
  const candidates = items; // Reconcile all fetched pages, including late-arriving plays older than the cursor.
  const { rows, invalid, unsupported } = normalise(candidates);
  m.invalid = invalid;
  m.unsupported = unsupported;
  m.duplicate = candidates.length - invalid - unsupported - rows.length;
  const times = items.map(i => Date.parse(i.played_at)).filter(n => !Number.isNaN(n));
  if (times.length) {
    m.oldest = new Date(Math.min(...times)).toISOString();
    m.newest = new Date(Math.max(...times)).toISOString();
  }
  if (!rows.length) return; // every item was deliberately skipped

  // The imported history covers its whole range under other keys.
  await renewLease(db, lease);
  const last = await db.get("History cutoff", `listening_events?select=played_at&source=eq.spotify_extended_history&order=played_at.desc&limit=1`);
  const cutoff = last?.[0] ? Date.parse(last[0].played_at) : 0;
  let archiveBoundaryUris = new Set();
  if (cutoff > 0) {
    const cutoffSecond = Math.floor(cutoff / 1000) * 1000;
    const hasBoundaryCandidates = rows.some(r => Math.floor(Date.parse(r.played_at) / 1000) === Math.floor(cutoff / 1000));
    if (hasBoundaryCandidates) {
      const start = new Date(cutoffSecond).toISOString();
      const end = new Date(cutoffSecond + 999).toISOString();
      const boundaryRows = await db.get(
        "Archive cutoff-second plays",
        `listening_events?select=track_uri&source=eq.spotify_extended_history&played_at=gte.${encodeURIComponent(start)}&played_at=lte.${encodeURIComponent(end)}&limit=1000`,
      );
      archiveBoundaryUris = new Set((boundaryRows ?? []).map(r => r.track_uri).filter(Boolean));
    }
  }
  const recent = rows.filter(r => {
    const playedAt = Date.parse(r.played_at);
    if (cutoff === 0) return true;
    if (Math.floor(playedAt / 1000) === Math.floor(cutoff / 1000))
      return !archiveBoundaryUris.has(r.track_uri);
    return playedAt > cutoff;
  });
  m.before_cutoff = rows.length - recent.length;
  if (!recent.length) return;

  // Match on instant + track, because Make and the backfill RPC may format the same time differently.
  const range = `played_at=gte.${encodeURIComponent(recent[0].played_at)}&played_at=lte.${encodeURIComponent(recent.at(-1).played_at)}`;
  await renewLease(db, lease);
  const stored = await db.get("Existing plays", `listening_events?select=played_at,track_uri&source=eq.${SOURCE}&${range}&limit=1000`);
  const seen = new Set((stored ?? []).map(r => `${Date.parse(r.played_at)}|${r.track_uri}`));
  const fresh = recent.filter(r => !seen.has(`${Date.parse(r.played_at)}|${r.track_uri}`));
  // Count newly observed plays older than the cursor, excluding already-stored duplicates.
  m.late = previousCursor ? fresh.filter(r => Date.parse(r.played_at) < Date.parse(previousCursor)).length : 0;
  m.duplicate += recent.length - fresh.length;

  if (fresh.length) {
    await renewLease(db, lease);
    try {
      const done = await db.insertEvents(fresh);
      m.inserted = done.length;
      m.duplicate += fresh.length - done.length;
    } catch (e) {
      if (!(e.status >= 400 && e.status < 500)) throw e;
      for (const row of fresh) { // isolate the bad row instead of losing the batch
        await renewLease(db, lease); // outside the try: a lost lease is not a bad row
        try {
          const done = await db.insertEvents([row]);
          m.inserted += done.length;
          m.duplicate += 1 - done.length;
        } catch (rowError) {
          if (rowError.status === 409) m.duplicate++;
          else m.failed++;
        }
      }
    }
  }
  if (m.failed) throw new CaptureError("insert_failed", `${m.failed} row(s) rejected by the database`);
}

export async function handle(req, env, deps = {}) {
  const ctx = { env, fetch: deps.fetch ?? fetch, now: deps.now ?? Date.now, sleep: deps.sleep ?? (ms => new Promise(r => setTimeout(r, ms))), timeoutMs: deps.timeoutMs ?? 10_000 };
  if (req.method !== "POST") return new Response("Use POST", { status: 405 });
  if (!env.POLL_SECRET || !(await sameSecret(req.headers.get("x-poll-secret") ?? "", env.POLL_SECRET)))
    return new Response("Unauthorized", { status: 401 });
  const missing = ["SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY", "SPOTIFY_CLIENT_ID", "SPOTIFY_CLIENT_SECRET", "TOKEN_KEY"].filter(k => !env[k]);
  if (missing.length) return Response.json({ error: "missing configuration", missing }, { status: 500 });

  const db = store(ctx);
  const iso = ms => new Date(ms).toISOString();
  const started = ctx.now();
  // Bound the whole worker lifecycle and reserve a shorter Spotify polling window.
  ctx.captureDeadlineAt = started + FUNCTION_DEADLINE_MS;
  ctx.spotifyDeadlineAt = started + CAPTURE_BUDGET_MS;
  const m = { fetched: 0, inserted: 0, duplicate: 0, failed: 0, invalid: 0, unsupported: 0, before_cutoff: 0, late: 0, pages: 0 };
  let lease = null;
  try {
    // The owner ID is stable across safe acquisition retries, so a lost response
    // cannot strand a lease or accidentally increment the fencing token twice.
    const ownerId = crypto.randomUUID();
    const token = await db.acquireLease(ownerId);
    if (token === null) return Response.json({ status: "skipped", reason: "run_in_progress" });
    if (!Number.isSafeInteger(token) || token <= 0)
      throw new CaptureError("bad_response", "Acquire capture lease: unexpected response");
    lease = { ownerId, token };

    try {
      const state = (await db.get("Load state", `flowforge_sync_state?select=state_value&state_key=eq.${STATE_KEY}`))?.[0]?.state_value ?? {};
      // Only the lease owner may recover old run rows or start a new run.
      await db.patchRuns(`status=eq.running&started_at=lt.${encodeURIComponent(iso(started - STALE_MS))}`, { status: "failed", finished_at: iso(started), error_message: "interrupted" });
      if (state.blocked_until && Date.parse(state.blocked_until) > started)
        return Response.json({ status: "skipped", reason: "rate_limited", until: state.blocked_until });

      const [run] = await db.startRun({ source: SOURCE, status: "running", started_at: iso(started), metadata: { runner: RUNNER } });
      let status = "completed", error = null, code = null;
      try {
        await capture(ctx, db, state, m, lease);
        delete state.blocked_until;
      } catch (e) {
        status = "failed";
        code = e instanceof CaptureError ? e.code : "internal";
        error = e instanceof CaptureError ? e.message : "internal error";
        if (e.retryAfter) state.blocked_until = iso(ctx.now() + e.retryAfter * 1000);
      }
      if (status === "completed") state.last_success = iso(ctx.now());

      try {
        if (await db.saveState(state, lease) !== true)
          throw new CaptureError("lease_lost", "Capture lease expired before state could be committed");
      } catch (e) {
        status = "failed";
        code = e instanceof CaptureError ? e.code : "state_commit_failed";
        error = e instanceof CaptureError ? e.message : "Could not commit capture state";
      }

      const { fetched, inserted, duplicate, oldest, newest, ...rest } = m;
      const result = {
        status, finished_at: iso(ctx.now()), fetched_count: fetched, inserted_count: inserted, duplicate_count: duplicate,
        oldest_played_at: oldest ?? null, newest_played_at: newest ?? null, error_message: error,
        metadata: { runner: RUNNER, error_code: code, skipped: rest.invalid + rest.unsupported + rest.before_cutoff, possible_gap: Boolean(rest.gap), ...rest },
      };
      await db.patchRuns(`id=eq.${run.id}`, result);
      return Response.json(result, { status: status === "completed" ? 200 : 502 });
    } finally {
      // A failed release is safe: the lease expires automatically and every state
      // write is fenced, so a later owner cannot be overwritten by this run.
      await db.releaseLease(lease).catch(() => {});
    }
  } catch (e) {
    console.error("veyra-capture:", e instanceof CaptureError ? e.message : "internal error");
    return Response.json({ status: "failed", error: "storage unavailable" }, { status: 502 });
  }
}
