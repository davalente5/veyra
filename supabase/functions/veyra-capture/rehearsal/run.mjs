// Runs the real handler against local Postgres + PostgREST. Spotify is faked.
// Usage: PGRST_URL=http://127.0.0.1:3000 SERVICE_JWT=... node run.mjs   (empty database loaded with schema.sql)
import assert from "node:assert/strict";
import { handle, seal, open } from "../capture.mjs";

const base = process.env.PGRST_URL;
assert.match(base ?? "", /^http:\/\/(127\.0\.0\.1|localhost):\d+$/, "local PostgREST only");
const env = { POLL_SECRET: "p", SUPABASE_URL: base, SUPABASE_SERVICE_ROLE_KEY: process.env.SERVICE_JWT, SPOTIFY_CLIENT_ID: "i", SPOTIFY_CLIENT_SECRET: "c", TOKEN_KEY: "k" };
const T0 = Date.parse("2026-12-29T00:00:00.801Z");
const item = n => ({ played_at: new Date(T0 + n * 60_000).toISOString(), track: { type: "track", uri: `spotify:track:${n}`, name: `t${n}`, duration_ms: 1000, artists: [{ name: "A" }] } });
let plays = [], rotate = false, validRefresh = "r1", clock = Date.now() - 3600_000;
const fake = (url, init) => {
  if (url.startsWith("https://accounts.spotify.com/")) { const sent = new URLSearchParams(init.body).get("refresh_token"); if (sent !== validRefresh) return Response.json({ error: "invalid_grant" }, { status: 400 }); if (rotate) validRefresh = "r2"; return Response.json({ access_token: "a", ...(rotate && { refresh_token: validRefresh }) }); }
  if (url.startsWith("https://api.spotify.com/")) return Response.json({ items: [...plays].reverse().slice(0, 50), next: null });
  return fetch(url.replace(`${base}/rest/v1`, base), init);
};
const run = async () => {
  clock += 60_000;
  const res = await handle(new Request("http://f", { method: "POST", headers: { "x-poll-secret": "p" } }), env, { fetch: fake, now: () => clock });
  return res.json();
};
const get = async path => (await fetch(`${base}/${path}`, { headers: { authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}` } })).json();
const step = name => console.log("ok -", name);\nawait fetch(`${base}/veyra_spotify_credentials`, { method: "POST", headers: { authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`, "content-type": "application/json", prefer: "resolution=merge-duplicates" }, body: JSON.stringify({ singleton: true, encrypted_refresh_token: await seal("k", "r1"), spotify_user_id: "test-user", granted_scope: "user-read-recently-played" }) });

plays = Array.from({ length: 20 }, (_, n) => item(n));
let r = await run();
assert.deepEqual([r.status, r.inserted_count], ["completed", 20], JSON.stringify(r)); step("first run inserts 20");
r = await run();
assert.deepEqual([r.inserted_count, r.duplicate_count], [0, 20]); step("overlap inserts nothing");
rotate = true; plays.push(item(20));
r = await run();
assert.equal(r.inserted_count, 1);
const credential = (await get("veyra_spotify_credentials?singleton=eq.true"))[0]; assert.equal(await open("k", credential.encrypted_refresh_token), "r2"); step("rotated token persisted encrypted in credential vault");
rotate = false;
await fetch(`${base}/flowforge_sync_runs`, { method: "POST", headers: { authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`, "content-type": "application/json" }, body: JSON.stringify({ source: "spotify_recently_played", started_at: new Date(clock - 3600_000).toISOString(), metadata: { runner: "veyra-capture" } }) });
r = await run();
assert.equal((await get("flowforge_sync_runs?error_message=eq.interrupted")).length, 1); step("stale run marked interrupted via JSON filter");
plays = Array.from({ length: 90 }, (_, n) => item(n));
r = await run();
assert.deepEqual([r.inserted_count, r.metadata.possible_gap], [50, true]); step("gap flagged");
assert.equal((await get("listening_events?select=id&ms_played=is.null")).length, 71);
assert.equal((await get("flowforge_sync_runs?status=eq.running")).length, 0); step("71 rows, no durations, no open runs");
