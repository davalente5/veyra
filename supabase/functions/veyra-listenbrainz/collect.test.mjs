import { test } from "node:test";
import assert from "node:assert/strict";
import { handle, toRows } from "./collect.mjs";

const NOW = 2_000_000_000_000, S = NOW / 1000;
const l = (ts, name = "S") => ({ listened_at: ts, track_metadata: { artist_name: "A", track_name: name } });
const env = { SUPABASE_URL: "https://db", SUPABASE_SERVICE_ROLE_KEY: "k" };
const good = "a".repeat(64);
const req = (body = {}, s = good) => new Request("https://f", { method: "POST", headers: { "x-poll-secret": s }, body: JSON.stringify(body) });
const run = (r, reply, log = []) => handle(r, env, async (url, init = {}) => url.includes("/rpc/") ? Response.json(true)
  : url.includes("listenbrainz.org") ? reply(new URL(url))
  : (log.push(JSON.parse(init.body)), new Response(null, { status: 201 })), () => NOW);
const ok = listens => Response.json({ payload: { listens } });

test("keeps repeats, drops undated rows", () => {
  assert.equal(toRows([l(100), l(200), { track_metadata: {} }]).length, 2);
});
test("inserts only the window, oldest first", async () => {
  const log = [];
  const res = await run(req(), () => ok([l(S - 10), l(S - 20), l(S - 10 * 86400)]), log);
  assert.deepEqual(await res.json(), { seen: 2, more: false, next_max_ts: null });
  assert.ok(log[0][0].listened_at < log[0][1].listened_at);
});
test("pages backwards and stops at the cap", async () => {
  let calls = 0;
  const res = await run(req(), u => { calls++; const top = Number(u.searchParams.get("max_ts") ?? S);
    return ok(Array.from({ length: 1000 }, (_, i) => l(top - 1 - i))); });
  assert.equal(calls, 5);
  assert.equal((await res.json()).more, true);
});
test("rejects method and secret without calling ListenBrainz", async () => {
  const none = () => assert.fail("called");
  assert.equal((await handle(new Request("https://f"), env, none)).status, 405);
  assert.equal((await handle(req(undefined, "x"), env, none)).status, 401);
});
test("rate limit and bad replies write nothing", async () => {
  for (const [reply, status] of [[() => new Response("", { status: 429 }), 429], [() => new Response("", { status: 404 }), 502], [() => new Response("", { status: 503 }), 502], [() => Response.json({}), 502], [() => { throw new Error(); }, 502]]) {
    const log = [];
    assert.equal((await run(req(), reply, log)).status, status);
    assert.equal(log.length, 0);
  }
});
test("keeps the Spotify track link and source", () => {
  const [row] = toRows([{ listened_at: 100, track_metadata: { artist_name: "A", track_name: "S",
    additional_info: { spotify_id: "https://open.spotify.com/track/x", submission_client: "listenbrainz", music_service: "spotify.com" } } }]);
  assert.deepEqual([row.spotify_url, row.client, row.service], ["https://open.spotify.com/track/x", "listenbrainz", "spotify.com"]);
});
test("a second run continues from next_max_ts and reaches the end of the window", async () => {
  const all = Array.from({ length: 7000 }, (_, i) => l(S - 1 - i, `t${i}`));
  const reply = u => { const top = Number(u.searchParams.get("max_ts") ?? Infinity);
    return ok(all.filter(x => x.listened_at < top).slice(0, 1000)); };
  const log = [];
  const first = await (await run(req(), reply, log)).json();
  assert.equal(first.more, true);
  const second = await (await run(req({ max_ts: first.next_max_ts }), reply, log)).json();
  assert.deepEqual([second.more, second.next_max_ts], [false, null]);
  assert.equal(new Set(log.flat().map(r => r.track_name)).size, 7000);
});
