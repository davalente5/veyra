import { test } from "node:test";
import assert from "node:assert/strict";
import { handle, toRows } from "./lastfm.mjs";

const t = (uts, name = "S") => ({ name, artist: { "#text": "A" }, album: { "#text": "" }, date: { uts: String(uts) } });
const env = { SUPABASE_URL: "https://db", SUPABASE_SERVICE_ROLE_KEY: "k", LASTFM_USER: "u", LASTFM_API_KEY: "secretkey" };
const req = s => new Request("https://f", { headers: { "x-poll-secret": s } });
const good = "a".repeat(64);
const pages = (n, total) => Response.json({ recenttracks: { "@attr": { totalPages: String(total) }, track: [t(n * -10 + 1000 + 1), t(n * -10 + 1000)] } });

function fake(total, log, override = () => null) {
  return async (url, init = {}) => override(url) ?? (url.includes("/rpc/") ? Response.json(true)
    : url.includes("select=") ? Response.json([])
    : url.includes("audioscrobbler") ? pages(Number(new URL(url).searchParams.get("page")), total)
    : (log.push(JSON.parse(init.body)), new Response(null, { status: 201 })));
}

test("keeps back-to-back repeats and skips now playing", () => {
  const rows = toRows({ recenttracks: { track: [{ name: "S", artist: { "#text": "A" }, "@attr": { nowplaying: "true" } }, t(200), t(100)] } });
  assert.equal(rows.length, 2);
});
test("accepts a single track returned as an object", () => {
  assert.equal(toRows({ recenttracks: { track: t(100) } }).length, 1);
});
test("writes oldest first, capped, only to the Last.fm table", async () => {
  const log = [];
  const res = await handle(req(good), env, fake(8, log));
  assert.deepEqual(await res.json(), { processed: 10, more: true });
  const times = log.flat().map(r => Date.parse(r.scrobbled_at));
  assert.deepEqual(times, [...times].sort((a, b) => a - b));
});
test("rejects bad secret and missing configuration without calling out", async () => {
  const none = () => assert.fail("called");
  assert.equal((await handle(req("x"), env, none)).status, 401);
  assert.equal((await handle(req(good), {}, none)).status, 500);
});
test("API errors and timeouts do not leak the key or write", async () => {
  for (const bad of [() => Response.json({ error: 29 }), () => new Response("no", { status: 500 }), () => { throw new Error("secretkey"); }]) {
    const log = [];
    const res = await handle(req(good), env, fake(1, log, u => u.includes("audioscrobbler") ? bad() : null));
    assert.equal(res.status, 502);
    assert.ok(!(await res.text()).includes("secretkey"));
    assert.equal(log.length, 0);
  }
});
