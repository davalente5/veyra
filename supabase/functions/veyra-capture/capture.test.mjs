import test from "node:test";
import assert from "node:assert/strict";
import { handle, normalise, seal, open } from "./capture.mjs";

const env = { POLL_SECRET: "poll-s3cret", SUPABASE_URL: "https://db.test", SUPABASE_SERVICE_ROLE_KEY: "service-s3cret", SPOTIFY_CLIENT_ID: "cid", SPOTIFY_CLIENT_SECRET: "client-s3cret", SPOTIFY_REFRESH_TOKEN: "refresh-1", TOKEN_KEY: "token-key" };
const T0 = Date.parse("2026-12-29T00:00:00.801Z");
const item = n => ({ played_at: new Date(T0 + n * 60_000).toISOString(), context: null, track: { type: "track", uri: `spotify:track:${n}`, name: `t${n}`, duration_ms: 200000, album: { name: "a" }, artists: [{ name: "A" }, { name: "B" }] } });
const range = (a, b) => Array.from({ length: b - a }, (_, i) => item(a + i));
const request = (secret = env.POLL_SECRET) => new Request("https://f.test", { method: "POST", headers: { "x-poll-secret": secret } });

// In-memory Spotify + PostgREST with the two unique keys the real table has.
function world() {
  const w = { events: [], runs: [], state: null, legacyState: null, credential: null, plays: [], clock: T0 + 10 * 3600_000, sleeps: [], calls: [], faults: [], validRefresh: "refresh-1", rotate: false, onToken: null, transferLeaseAfterRenew: false, renewCount: 0, rotationArgs: null, pageSize: 50, paging: false, lease: null, fencingToken: 0, acquireGate: null, expireAfterRecent: false, expireAfterInsert: false, window: Infinity, recentLatencyMs: 0 };
  const json = (body, status = 200, headers) => new Response(body === null ? "" : JSON.stringify(body), { status, headers });
  w.fetch = async (url, init = {}) => {
    const u = new URL(url), method = init.method ?? "GET", table = u.pathname.split("/").pop();
    const name = u.host === "accounts.spotify.com" ? "token" : u.host === "api.spotify.com" ? "recent" : `${method} ${table}`;
    w.calls.push(name);
    const fault = w.faults.find(f => f.name === name && f.times > 0);
    if (fault) {
      fault.times--;
      if (fault.throw) throw new Error("socket refresh-1 service-s3cret");
      return json(fault.body !== undefined ? fault.body : { error: "x", detail: "leaky-body" }, fault.status, fault.headers);
    }
    if (name === "token") {
      const sent = new URLSearchParams(init.body).get("refresh_token");
      if (sent !== w.validRefresh) return json({ error: "invalid_grant" }, 400);
      if (w.rotate) w.validRefresh = `refresh-${Number(w.validRefresh.split("-")[1]) + 1}`;
      if (w.onToken) await w.onToken();
      return json({ access_token: "access", ...(w.rotate && { refresh_token: w.validRefresh }) });
    }
    if (name === "recent") {
      const before = Number(u.searchParams.get("before") ?? Infinity);
      const all = [...w.plays].sort((a, b) => Date.parse(b.played_at) - Date.parse(a.played_at)).slice(0, w.window).filter(p => !(Date.parse(p.played_at) >= before));
      const page = all.slice(0, w.pageSize);
      const next = w.paging && all.length > page.length ? `https://api.spotify.com/v1/me/player/recently-played?limit=50&before=${Date.parse(page.at(-1).played_at)}` : null;
      const response = json({ items: page, next });
      w.clock += w.recentLatencyMs;
      if (w.expireAfterRecent) {
        w.lease.expiresAt = w.clock - 1;
        w.expireAfterRecent = false;
      }
      return response;
    }
    const body = init.body ? JSON.parse(init.body) : null;
    const q = u.searchParams;
    if (name === "POST veyra_acquire_capture_lease") {
      if (w.acquireGate) {
        const gate = w.acquireGate;
        gate.count++;
        if (gate.count === 2) gate.release();
        await gate.promise;
      }
      const ownerId = body.p_owner_id;
      const expired = !w.lease || w.lease.expiresAt <= w.clock;
      if (expired || w.lease.ownerId === ownerId) {
        if (expired) w.fencingToken++;
        w.lease = { ownerId, token: w.fencingToken, expiresAt: w.clock + body.p_ttl_seconds * 1000 };
        return json(w.lease.token);
      }
      return json(null);
    }
    if (name === "POST veyra_renew_capture_lease") {
      w.renewCount++;
      const ok = Boolean(w.lease && w.lease.ownerId === body.p_owner_id && w.lease.token === body.p_fencing_token && w.lease.expiresAt > w.clock);
      if (ok) w.lease.expiresAt = w.clock + body.p_ttl_seconds * 1000;
      if (ok && w.transferLeaseAfterRenew && w.renewCount === 2) {
        w.transferLeaseAfterRenew = false;
        w.fencingToken++;
        w.lease = { ownerId: "next-owner", token: w.fencingToken, expiresAt: w.clock + body.p_ttl_seconds * 1000 };
      }
      return json(ok);
    }
    if (name === "POST veyra_commit_capture_state") {
      const ok = Boolean(w.lease && w.lease.ownerId === body.p_owner_id && w.lease.token === body.p_fencing_token && w.lease.expiresAt > w.clock && body.p_state_key === "veyra_capture");
      if (ok) w.state = structuredClone(body.p_state_value);
      return json(ok);
    }
    if (name === "POST veyra_release_capture_lease") {
      const ok = Boolean(w.lease && w.lease.ownerId === body.p_owner_id && w.lease.token === body.p_fencing_token);
      if (ok) w.lease.expiresAt = w.clock;
      return json(ok);
    }
    if (name === "GET listening_events") {
      let rows = w.events.filter(e => e.source === q.get("source").slice(3));
      for (const c of q.getAll("played_at")) {
        const t = Date.parse(c.slice(4));
        rows = rows.filter(r => c.startsWith("gte.") ? Date.parse(r.played_at) >= t : Date.parse(r.played_at) <= t);
      }
      if (q.get("order")?.startsWith("played_at.desc")) rows = [...rows].sort((a, b) => Date.parse(b.played_at) - Date.parse(a.played_at)).slice(0, 1);
      return json(rows);
    }
    if (name === "GET veyra_spotify_credentials") {
      if (!w.credential) w.credential = { singleton: true, encrypted_refresh_token: await seal(env.TOKEN_KEY, w.validRefresh), spotify_user_id: "test-user", granted_scope: "user-read-recently-played", credential_revision: 1 };
      if (!w.credential.credential_revision) w.credential.credential_revision = 1;
      return json([structuredClone(w.credential)]);
    }
    if (name === "POST veyra_rotate_spotify_refresh_token") {
      w.rotationArgs = structuredClone(body);
      if (!w.lease || w.lease.ownerId !== body.p_lease_owner_id || w.lease.token !== body.p_fencing_token || w.lease.expiresAt <= w.clock ||
          w.credential.credential_revision !== body.p_expected_revision || w.credential.spotify_user_id !== body.p_spotify_user_id)
        return json(false);
      w.credential.encrypted_refresh_token = body.p_encrypted_refresh_token;
      w.credential.updated_at = body.p_updated_at;
      w.credential.credential_revision++;
      return json(true);
    }
    if (name === "POST listening_events") {
      if (body.some(r => r.track_name === "poison")) return json({}, 400);
      const added = [];
      for (const r of body) {
        if (w.events.some(e => e.event_key === r.event_key)) continue;
        if (w.events.some(e => e.dedupe_key === r.dedupe_key)) return json({}, 409);
        w.events.push(r); added.push(r);
      }
      if (w.expireAfterInsert) { w.lease.expiresAt = w.clock - 1; w.expireAfterInsert = false; }
      return json(added, 201);
    }
    if (name === "GET flowforge_sync_state") {
      if (q.get("state_key") === "eq.spotify_recently_played") return json(w.legacyState ? [{ state_value: structuredClone(w.legacyState) }] : []);
      return json(w.state ? [{ state_value: structuredClone(w.state) }] : []);
    }
    if (name === "POST flowforge_sync_state") { w.state = structuredClone(body.state_value); return json(null, 201); }
    if (name === "GET flowforge_sync_runs") return json(w.runs.filter(r => r.status === "running"));
    if (name === "POST flowforge_sync_runs") { const row = { id: w.runs.length + 1, ...body }; w.runs.push(row); return json([row], 201); }
    if (name === "PATCH flowforge_sync_runs") {
      for (const r of w.runs) {
        if (q.has("id") && String(r.id) !== q.get("id").slice(3)) continue;
        if (q.has("status") && r.status !== q.get("status").slice(3)) continue;
        if (q.has("started_at") && !(Date.parse(r.started_at) < Date.parse(q.get("started_at").slice(3)))) continue;
        Object.assign(r, body);
      }
      return json(null, 200);
    }
    throw new Error(`unhandled ${name}`);
  };
  w.run = async (overrides = {}, advance = true) => {
    if (advance) w.clock += 600_000;
    const res = await handle(request(), { ...env, ...overrides }, { fetch: w.fetch, now: () => w.clock, sleep: async ms => { w.sleeps.push(ms); } });
    return { code: res.status, ...(await res.json()) };
  };
  return w;
}

test("key matches what Make stored; ms_played is never set", () => {
  const { rows } = normalise([{ played_at: "2026-12-29T18:06:26.801Z", track: { uri: "spotify:track:x", artists: [] } }]);
  assert.equal(rows[0].event_key, "2026-12-29T18:06:26.801Z|spotify:track:x");
  assert.equal("ms_played" in rows[0], false);
});

test("episodes and broken items are counted as skipped", async () => {
  const w = world();
  w.plays = [item(1), { played_at: item(2).played_at, track: { type: "episode", uri: "spotify:episode:e" } }, { played_at: "bad", track: { uri: "spotify:track:z" } }];
  const r = await w.run();
  assert.deepEqual([r.fetched_count, r.inserted_count, r.metadata.unsupported, r.metadata.invalid, r.metadata.skipped], [3, 1, 1, 1, 2]);
});

test("rejects a bad secret or missing configuration without outbound calls", async () => {
  const w = world();
  for (const secret of ["", "nope"]) assert.equal((await handle(request(secret), env, { fetch: w.fetch })).status, 401);
  assert.equal((await handle(request(), { ...env, TOKEN_KEY: "" }, { fetch: w.fetch })).status, 500);
  assert.equal(w.calls.length, 0);
});

test("overlapping runs are idempotent", async () => {
  const w = world();
  w.plays = range(0, 20);
  assert.equal((await w.run()).inserted_count, 20);
  w.plays = range(0, 25);
  const r = await w.run();
  assert.deepEqual([r.fetched_count, r.inserted_count, r.duplicate_count, w.events.length], [25, 5, 20, 25]);
});

test("a play stored earlier under another time format is not doubled", async () => {
  const w = world();
  const p = item(5);
  const other = p.played_at.replace(".801Z", ".801+00:00");
  w.events.push({ event_key: `${other}|${p.track.uri}`, dedupe_key: `${other}|${p.track.uri}`, played_at: other, track_uri: p.track.uri, source: "spotify_recently_played" });
  w.plays = [p];
  const r = await w.run();
  assert.deepEqual([r.inserted_count, r.duplicate_count, w.events.length], [0, 1, 1]);
});

test("plays covered by the imported history are skipped", async () => {
  const w = world();
  w.events.push({ event_key: "archive:1", played_at: item(2).played_at, track_uri: item(2).track.uri, source: "spotify_extended_history" });
  w.plays = range(0, 5);
  const r = await w.run();
  assert.deepEqual([r.inserted_count, r.metadata.before_cutoff], [2, 3]);
});

test("second-precision archive cutoff does not duplicate a same-track millisecond play", async () => {
  const w = world();
  const p = item(5);
  const archiveTime = p.played_at.replace(".801Z", ".000Z");
  w.events.push({ event_key: "archive:cutoff", played_at: archiveTime, track_uri: p.track.uri, source: "spotify_extended_history" });
  w.plays = [p];
  const r = await w.run();
  assert.deepEqual([r.inserted_count, r.metadata.before_cutoff, w.events.length], [0, 1, 1]);
});

test("a different track in the archive cutoff second is not discarded", async () => {
  const w = world();
  const archived = item(5);
  const archiveTime = archived.played_at.replace(".801Z", ".000Z");
  w.events.push({ event_key: "archive:cutoff", played_at: archiveTime, track_uri: archived.track.uri, source: "spotify_extended_history" });
  const different = { ...item(5), track: { ...item(5).track, uri: "spotify:track:different", name: "Different Track" } };
  w.plays = [different];
  const r = await w.run();
  assert.deepEqual([r.inserted_count, r.metadata.before_cutoff, w.events.length], [1, 0, 2]);
});

test("stores what is available and records the gap when the checkpoint is outside the window", async () => {
  const w = world();
  w.plays = range(0, 10); await w.run();
  const previous = w.state.cursor;
  w.plays = range(0, 90); // the endpoint exposes only the newest 50 plays
  const r = await w.run();
  assert.equal(r.status, "failed");
  assert.equal(r.metadata.error_code, "history_gap");
  assert.equal(r.metadata.pages, 1);
  assert.equal(r.inserted_count, 50);
  assert.equal(w.state.cursor, item(89).played_at);
  assert.equal(w.state.gaps[0].after, previous);
  assert.deepEqual(r.metadata.gap, { after: item(9).played_at, before: item(40).played_at });
});

test("short page without next is a gap, not proof that the checkpoint was reached", async () => {
  const w = world();
  w.plays = range(0, 5); await w.run();
  const previous = w.state.cursor;
  w.pageSize = 10;
  w.plays = range(0, 30);
  const r = await w.run();
  assert.equal(r.metadata.error_code, "history_gap");
  assert.equal(w.state.gaps[0].after, previous);
});

test("first Veyra run migrates the existing Make last_played_at checkpoint", async () => {
  const w = world();
  w.legacyState = { last_played_at: item(2).played_at };
  w.events.push(...normalise([item(2)]).rows); // Make's checkpoint event is already stored
  w.plays = range(0, 10);
  const r = await w.run();
  assert.equal(r.status, "completed");
  assert.equal(r.inserted_count, 9); // the fetched window also repairs missing pre-checkpoint rows
  assert.equal(r.duplicate_count, 1);
  assert.equal(w.state.cursor, item(9).played_at);
  assert.ok(w.events.filter(e => Date.parse(e.played_at) > Date.parse(item(2).played_at)).length === 7);
  assert.equal(w.events.length, 10);
});

test("keeps a different track at the exact checkpoint timestamp", async () => {
  const w = world();
  w.plays = range(0, 5);
  await w.run();
  const boundary = item(4);
  const sameTimeOtherTrack = {
    ...boundary,
    track: { ...boundary.track, uri: "spotify:track:same-time-other", name: "same-time-other" },
  };
  w.plays = [...range(0, 5), sameTimeOtherTrack, item(5)];
  const r = await w.run();
  assert.equal(r.status, "completed");
  assert.equal(r.inserted_count, 2);
  assert.equal(w.events.filter(e => Date.parse(e.played_at) === Date.parse(boundary.played_at)).length, 2);
});

test("a run killed after inserting is marked interrupted and recovered without duplicates", async () => {
  const w = world();
  w.plays = range(0, 5); await w.run();
  const cursor = w.state.cursor;
  w.plays = range(0, 8);
  w.events.push(...normalise([item(5)]).rows); // inserted, then the worker died
  w.runs.push({ id: 99, source: "spotify_recently_played", status: "running", started_at: new Date(w.clock).toISOString(), metadata: { runner: "veyra-capture" } });
  assert.equal(w.state.cursor, cursor);
  const r = await w.run();
  assert.deepEqual([r.inserted_count, w.events.length, w.runs.find(x => x.id === 99).error_message], [2, 8, "interrupted"]);
});

test("an unexpired lease prevents a second run", async () => {
  const w = world();
  w.lease = { ownerId: "00000000-0000-4000-8000-000000000001", token: 1, expiresAt: w.clock + 120_000 };
  assert.equal((await w.run({}, false)).reason, "run_in_progress");
  assert.ok(!w.calls.includes("token"));
});

test("two simultaneous pollers cannot both acquire the capture lease", async () => {
  const w = world();
  w.plays = range(0, 4);
  let release;
  const promise = new Promise(resolve => { release = resolve; });
  w.acquireGate = { count: 0, promise, release };
  const [a, b] = await Promise.all([w.run({}, false), w.run({}, false)]);
  const results = [a, b];
  assert.equal(results.filter(r => r.status === "completed").length, 1);
  assert.equal(results.filter(r => r.reason === "run_in_progress").length, 1);
  assert.equal(w.runs.length, 1);
  assert.equal(w.events.length, 4);
});

test("lease expiry during a Spotify request prevents event and cursor commits", async () => {
  const w = world();
  w.plays = range(0, 3);
  w.expireAfterRecent = true;
  const r = await w.run();
  assert.equal(r.status, "failed");
  assert.equal(r.metadata.error_code, "lease_lost");
  assert.equal(w.events.length, 0);
  assert.equal(w.state, null);
});

test("stores a rotated refresh token encrypted and uses it next time", async () => {
  const w = world();
  w.rotate = true; w.plays = range(0, 3);
  assert.equal((await w.run()).status, "completed");
  assert.equal((await w.run()).status, "completed");
  assert.equal((await w.run()).status, "completed");
  assert.doesNotMatch(JSON.stringify(w.credential), /refresh-/);
  assert.equal(await open(env.TOKEN_KEY, w.credential.encrypted_refresh_token), "refresh-4");
});

test("rotated token survives a failure later in the same run", async () => {
  const w = world();
  w.rotate = true; w.plays = range(0, 3);
  w.faults.push({ name: "recent", times: 3, status: 503 });
  assert.equal((await w.run()).status, "failed");
  assert.equal((await w.run()).status, "completed");
});

test("failed refresh-token persistence blocks another use of the stale token", async () => {
  const w = world();
  w.rotate = true;
  w.faults.push({ name: "POST veyra_rotate_spotify_refresh_token", times: 3, status: 503 });
  assert.equal((await w.run()).metadata.error_code, "reauthorization_required");
  assert.equal(w.credential.credential_revision, 1);
  w.calls.length = 0;
  assert.equal((await w.run()).metadata.error_code, "reauthorization_required");
  assert.equal(w.calls.includes("token"), false);
});

test("stale refresh CAS cannot overwrite a concurrent Spotify reconnect", async () => {
  const w = world();
  w.rotate = true;
  w.onToken = async () => {
    w.credential = {
      ...w.credential,
      encrypted_refresh_token: await seal(env.TOKEN_KEY, "new-owner-token"),
      spotify_user_id: "new-owner",
      credential_revision: 2,
    };
  };
  assert.equal((await w.run()).metadata.error_code, "reauthorization_required");
  assert.equal(w.credential.spotify_user_id, "new-owner");
  assert.equal(w.credential.credential_revision, 2);
});

test("refresh-token CAS rejects persistence after its lease is transferred", async () => {
  const w = world();
  w.rotate = true;
  w.transferLeaseAfterRenew = true;
  const result = await w.run();
  assert.notEqual(result.status, "completed");
  assert.equal(w.rotationArgs.p_lease_owner_id === w.lease.ownerId, false);
  assert.equal(w.credential.credential_revision, 1);
  assert.equal(await open(env.TOKEN_KEY, w.credential.encrypted_refresh_token), "refresh-1");
});

test("invalid_grant stops retrying until the owner supplies a new token", async () => {
  const w = world();
  w.validRefresh = "refresh-9"; w.credential = { singleton: true, encrypted_refresh_token: await seal(env.TOKEN_KEY, "refresh-1"), spotify_user_id: "test-user", granted_scope: "user-read-recently-played" }; w.plays = range(0, 2);
  assert.equal((await w.run()).metadata.error_code, "reauthorization_required");
  w.calls.length = 0;
  assert.equal((await w.run()).metadata.error_code, "reauthorization_required");
  assert.ok(!w.calls.includes("token"));
  w.credential.encrypted_refresh_token = await seal(env.TOKEN_KEY, "refresh-9");
  assert.equal((await w.run()).inserted_count, 2);
});

test("the encrypted OAuth credential is the source of truth for Spotify refresh", async () => {
  const w = world();
  w.credential = { singleton: true, encrypted_refresh_token: await seal(env.TOKEN_KEY, "refresh-1"), spotify_user_id: "test-user", granted_scope: "user-read-recently-played" };
  w.plays = range(0, 1);
  assert.equal((await w.run()).status, "completed");
});

test("401 refreshes once, then fails", async () => {
  const w = world();
  w.plays = range(0, 2);
  w.faults.push({ name: "recent", times: 1, status: 401 });
  assert.equal((await w.run()).status, "completed");
  w.faults.push({ name: "recent", times: 9, status: 401 });
  w.calls.length = 0;
  assert.equal((await w.run()).metadata.error_code, "http_401");
  assert.equal(w.calls.filter(c => c === "recent").length, 2);
});

test("429: short wait retries, long wait and quota defer later runs", async () => {
  const w = world();
  w.plays = range(0, 2);
  w.faults.push({ name: "recent", times: 1, status: 429, headers: { "retry-after": "3" } });
  assert.equal((await w.run()).status, "completed");
  assert.deepEqual(w.sleeps, [3000]);
  w.faults.push({ name: "recent", times: 1, status: 429, headers: { "retry-after": "3600" } });
  assert.equal((await w.run()).metadata.error_code, "rate_limited");
  w.calls.length = 0;
  assert.equal((await w.run()).reason, "rate_limited");
  assert.ok(!w.calls.includes("recent"));
  w.clock += 3600_000;
  w.faults.push({ name: "recent", times: 1, status: 429, headers: { "retry-after": "2" }, body: { reason: "QUOTA_EXCEEDED" } });
  assert.equal((await w.run()).metadata.error_code, "quota_exceeded");
});

test("5xx and network errors are retried and then reported without secrets", async () => {
  const w = world();
  w.plays = range(0, 2);
  w.faults.push({ name: "recent", times: 2, status: 502 });
  assert.equal((await w.run()).status, "completed");
  w.faults.push({ name: "recent", times: 3, throw: true });
  const r = await w.run();
  assert.equal(r.metadata.error_code, "network");
  assert.doesNotMatch(JSON.stringify([r, w.runs, w.state]), /s3cret|refresh-1|leaky/);
});

test("a hung request times out", async () => {
  const w = world();
  const hang = (url, init) => String(url).includes("api.spotify.com")
    ? new Promise((_, reject) => { const t = setTimeout(() => {}, 1000); init.signal.addEventListener("abort", () => { clearTimeout(t); reject(init.signal.reason); }); })
    : w.fetch(url, init);
  const res = await handle(request(), env, { fetch: hang, now: () => w.clock, sleep: async () => {}, timeoutMs: 20 });
  assert.equal((await res.json()).metadata.error_code, "network");
});

test("one rejected row does not lose the batch or move the cursor", async () => {
  const w = world();
  w.plays = range(0, 4);
  w.plays[2].track.name = "poison";
  const r = await w.run();
  assert.deepEqual([r.status, r.inserted_count, r.metadata.failed, w.state.cursor], ["failed", 3, 1, undefined]);
  w.plays[2].track.name = "fine";
  assert.deepEqual([(await w.run()).inserted_count, w.events.length], [1, 4]);
});

test("database outage during insert keeps the cursor for the next run", async () => {
  const w = world();
  w.plays = range(0, 4);
  w.faults.push({ name: "POST listening_events", times: 3, status: 503 });
  assert.equal((await w.run()).status, "failed");
  assert.equal(w.state.cursor, undefined);
  assert.equal((await w.run()).inserted_count, 4);
});

test("a window of only skipped items still advances the cursor", async () => {
  const w = world();
  w.plays = [{ played_at: item(1).played_at, track: { type: "episode", uri: "spotify:episode:e" } }];
  const r = await w.run();
  assert.deepEqual([r.status, r.inserted_count, w.state.cursor], ["completed", 0, item(1).played_at]);
});

const twin = n => ({ ...item(n), track: { ...item(n).track, uri: `spotify:track:${n}-twin`, name: `twin${n}` } });
const stored = w => w.events.map(e => e.track_uri);

test("multi-page run that reaches the saved checkpoint succeeds", async () => {
  const w = world();
  w.plays = range(0, 5); await w.run();
  w.paging = true; w.pageSize = 10;
  w.plays = range(0, 30);
  const r = await w.run();
  assert.deepEqual([r.status, r.inserted_count, w.events.length, w.state.cursor], ["completed", 25, 30, item(29).played_at]);
  assert.ok(r.metadata.pages > 1);
});

test("plays sharing a timestamp across a page boundary are both captured", async () => {
  const w = world();
  w.plays = range(0, 3); await w.run();
  w.paging = true; w.pageSize = 4;
  w.plays = [...range(0, 8), twin(4)]; // page 1 is 7,6,5,4; the twin of 4 is on the far side
  const r = await w.run();
  assert.equal(r.status, "completed");
  assert.ok(stored(w).includes("spotify:track:4-twin"));
  assert.equal(w.events.length, 9);
  assert.equal(r.fetched_count, 9); // the deliberate page overlap is not counted twice
});

test("a tie at the checkpoint split across pages is still captured", async () => {
  const w = world();
  w.plays = range(0, 5); await w.run(); // cursor = item 4
  w.paging = true; w.pageSize = 4;
  w.plays = [...range(0, 8), twin(4)]; // page 1 ends exactly on the cursor
  const r = await w.run();
  assert.equal(r.status, "completed");
  assert.ok(stored(w).includes("spotify:track:4-twin"));
});

test("a page holding only one timestamp does not stall pagination", async () => {
  const w = world();
  w.plays = range(0, 2); await w.run();
  w.paging = true; w.pageSize = 2;
  w.plays = [...range(0, 4), twin(3)]; // page 1 is entirely the timestamp of item 3
  const r = await w.run();
  assert.equal(r.status, "completed");
  assert.equal(w.events.length, 5);
});

test("the page overlap never turns an unreachable checkpoint into success", async () => {
  const w = world();
  w.plays = range(0, 10); await w.run();
  const previous = w.state.cursor;
  w.paging = true; w.window = 50;
  w.plays = range(0, 90);
  const r = await w.run();
  assert.deepEqual([r.metadata.error_code, r.inserted_count, w.state.cursor], ["history_gap", 50, item(89).played_at]);
  assert.equal(w.state.gaps[0].after, previous);
});

test("captures a late event from the cursor boundary page", async () => {
  const w = world();
  w.plays = range(0, 5);
  await w.run();
  const cursor = w.state.cursor;
  const late = item(3);
  late.track = { ...late.track, uri: "spotify:track:late-unique" };
  w.plays = [...range(0, 5), late];
  const result = await w.run();
  assert.equal(result.status, "completed");
  assert.equal(result.inserted_count, 1);
  assert.ok(stored(w).includes("spotify:track:late-unique"));
  assert.equal(w.state.cursor, cursor);
});

test("lease lost after insert: cursor held, next run deduplicates and advances", async () => {
  const w = world();
  w.plays = range(0, 3); await w.run();
  const previous = w.state.cursor;
  w.plays = range(0, 6);
  w.expireAfterInsert = true;
  const lost = await w.run();
  assert.deepEqual([lost.status, lost.metadata.error_code, w.events.length, w.state.cursor], ["failed", "lease_lost", 6, previous]);
  const next = await w.run();
  assert.deepEqual([next.status, next.inserted_count, w.events.length, w.state.cursor], ["completed", 0, 6, item(5).played_at]);
});

test("a stale worker only reports failure on its own run row", async () => {
  const w = world();
  w.plays = range(0, 3);
  w.runs.push({ id: 99, source: "spotify_recently_played", status: "completed", metadata: { runner: "veyra-capture" } });
  w.expireAfterInsert = true;
  await w.run();
  assert.deepEqual(w.runs.map(r => r.status), ["completed", "failed"]);
});

test("lease lost while isolating a rejected row is reported as lease_lost", async () => {
  const w = world();
  w.plays = range(0, 4);
  w.plays[0].track.name = "poison"; // batch is rejected, rows are retried one by one
  w.expireAfterInsert = true; // expires after the first good single-row insert
  const r = await w.run();
  assert.deepEqual([r.metadata.error_code, r.metadata.failed, w.state], ["lease_lost", 1, null]);
});

for (const body of [false, 0, -1, 1.5, "1", {}, []]) {
  test(`malformed acquire response ${JSON.stringify(body)} is an error, not contention`, async () => {
    const w = world();
    w.faults.push({ name: "POST veyra_acquire_capture_lease", times: 1, status: 200, body });
    const r = await w.run();
    assert.deepEqual([r.code, r.status], [502, "failed"]);
    assert.ok(!w.calls.includes("token"));
  });
}

test("null acquire response means another run holds the lease", async () => {
  const w = world();
  w.faults.push({ name: "POST veyra_acquire_capture_lease", times: 1, status: 200, body: null });
  assert.equal((await w.run()).reason, "run_in_progress");
});

for (const rpc of ["renew", "commit"]) for (const body of [false, null, "true", 1, {}, [true]]) {
  test(`${rpc} response ${JSON.stringify(body)} fails closed`, async () => {
    const w = world();
    w.plays = range(0, 2);
    w.faults.push({ name: rpc === "renew" ? "POST veyra_renew_capture_lease" : "POST veyra_commit_capture_state", times: 99, status: 200, body });
    const r = await w.run();
    assert.deepEqual([r.status, r.metadata.error_code, w.state?.cursor, w.events.length], ["failed", "lease_lost", undefined, rpc === "renew" ? 0 : 2]);
  });
}

test("a full page of one-millisecond ties stores known plays but holds the cursor", async () => {
  const w = world();
  w.plays = range(0, 2); await w.run();
  const previous = w.state.cursor;
  const tied = Array.from({ length: 51 }, (_, n) => ({
    ...item(1),
    track: { ...item(1).track, uri: `spotify:track:overflow-${n}`, name: `overflow${n}` },
  }));
  w.paging = true;
  w.pageSize = 50;
  w.plays = tied;
  const r = await w.run();
  assert.deepEqual([r.status, r.metadata.error_code, r.inserted_count, w.events.length, w.state.cursor], [
    "failed", "timestamp_tie_overflow", 50, 52, previous,
  ]);

  // Repeated ambiguous polls must be idempotent: the known page is already stored.
  const retry = await w.run();
  assert.deepEqual([retry.status, retry.metadata.error_code, retry.inserted_count, w.events.length, w.state.cursor], [
    "failed", "timestamp_tie_overflow", 0, 52, previous,
  ]);
});

test("capture budget stores fetched pages, records the gap, and leaves time for final commits", async () => {
  const w = world();
  w.plays = range(0, 5);
  await w.run();
  const previous = w.state.cursor;
  w.plays = range(0, 200);
  w.paging = true;
  w.window = 200;
  w.recentLatencyMs = 30_000;
  const r = await w.run();
  assert.equal(r.status, "failed");
  assert.equal(r.metadata.error_code, "time_budget_exhausted");
  assert.equal(r.metadata.pages, 3);
  assert.deepEqual([r.fetched_count, r.inserted_count, r.duplicate_count], [148, 148, 0]); // two overlap-boundary items were deduplicated before counting
  assert.equal(w.state.cursor, item(199).played_at);
  assert.deepEqual([w.state.gaps.at(-1).after, w.state.gaps.at(-1).before], [previous, item(52).played_at]);
  assert.equal(w.runs.at(-1).status, "failed");
  assert.equal(w.lease.expiresAt, w.clock);
});

test("one history gap does not stop all later capture", async () => {
  const w = world();
  w.window = 50;
  w.plays = range(0, 10); await w.run();
  const before = w.state.cursor;
  w.plays = range(0, 90);
  const gap = await w.run();
  assert.deepEqual([gap.status, gap.metadata.error_code, gap.inserted_count, w.state.cursor], ["failed", "history_gap", 50, item(89).played_at]);
  assert.deepEqual(w.state.gaps.map(g => [g.after, g.before]), [[before, item(40).played_at]]);
  w.plays = range(0, 95);
  const next = await w.run();
  assert.deepEqual([next.status, next.inserted_count, w.state.gaps.length], ["completed", 5, 1]);
});

test("a gap is not recorded or skipped if storing its plays fails", async () => {
  const w = world();
  w.window = 50;
  w.plays = range(0, 10); await w.run();
  const previous = w.state.cursor;
  w.plays = range(0, 90);
  w.faults.push({ name: "POST listening_events", times: 3, status: 503 });
  await w.run();
  assert.deepEqual([w.state.cursor, w.state.gaps], [previous, undefined]);
});

test("first run uses the maximum stored play when the legacy trigger checkpoint regressed", async () => {
  const w = world();
  w.legacyState = { last_played_at: item(2).played_at }; // trigger pointer regressed
  w.events.push(...normalise([item(8)]).rows); // actual maximum stored event is later
  w.window = 5; // only items 5..9 are returned
  w.plays = range(0, 10);
  const r = await w.run();
  assert.deepEqual([r.status, r.inserted_count, w.state.cursor], ["completed", 4, item(9).played_at]);
});

// Regression: the first page can contain older events missing from the initial database snapshot.
test("first bootstrap reconciles older missing plays from the newest Spotify page", async () => {
  const w = world();
  w.events.push(...normalise(range(3, 10)).rows); // seven newest plays are already stored
  w.plays = range(0, 10); // Spotify still returns three older plays before the stored maximum
  const r = await w.run();
  assert.deepEqual(
    [r.status, r.inserted_count, r.duplicate_count, r.metadata.late, w.state.cursor, w.events.length],
    ["completed", 3, 7, 3, item(9).played_at, 10],
  );
});

test("a play that appears late, older than the cursor, is captured exactly once", async () => {
  const w = world();
  w.plays = [item(0), item(1), item(3), item(4)]; await w.run();
  w.plays = range(0, 5); // item 2 shows up after the cursor has passed it
  const r = await w.run();
  assert.deepEqual([r.status, r.inserted_count, r.duplicate_count, r.metadata.late, w.state.cursor], ["completed", 1, 4, 1, item(4).played_at]);
  const again = await w.run();
  assert.deepEqual([again.inserted_count, w.events.length], [0, 5]);
});
