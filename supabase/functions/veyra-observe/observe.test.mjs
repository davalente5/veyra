import { test } from "node:test";
import assert from "node:assert/strict";
import { handle, toRow } from "./observe.mjs";

const body = { item: { date: "2026-12-31T12:42:10.418Z", isPlaying: true, progressMs: 5, deviceName: "P", track: { name: "S", artists: [{ name: "A" }], externalIds: { spotify: ["x"] } } } };
const env = { SUPABASE_URL: "https://db", SUPABASE_SERVICE_ROLE_KEY: "k" };
const req = s => new Request("https://f", { method: "POST", headers: { "x-poll-secret": s } });

test("maps a playing item and ignores a paused one", () => {
  assert.equal(toRow(body).track_id, "x");
  assert.equal(toRow({ item: { ...body.item, isPlaying: false } }), null);
});
test("rejects a bad secret without calling out", async () => {
  const r = await handle(req("nope"), env, () => assert.fail("called"));
  assert.equal(r.status, 401);
});
test("writes only to the observations table", async () => {
  const urls = [];
  const fake = async url => { urls.push(url); return url.includes("/rpc/") ? Response.json(true) : url.includes("stats.fm") ? Response.json(body) : new Response(null, { status: 201 }); };
  const r = await handle(req("a".repeat(64)), env, fake);
  assert.deepEqual(await r.json(), { recorded: true });
  assert.ok(!urls.some(u => u.includes("listening_events")));
});

const ok = url => url.includes("/rpc/") ? Response.json(true) : url.includes("stats.fm") ? Response.json(body) : new Response(null, { status: 201 });
const run = (override, e = env) => handle(req("a".repeat(64)), e, async url => override(url) ?? ok(url));

test("fails closed without configuration", async () => {
  const r = await handle(req("a".repeat(64)), {}, () => assert.fail("called"));
  assert.equal(r.status, 500);
});
test("reports RPC, stats.fm, insert and timeout failures", async () => {
  const fail = part => url => url.includes(part) ? new Response("x", { status: 500 }) : null;
  assert.equal((await run(fail("/rpc/"))).status, 502);
  assert.equal((await run(fail("stats.fm"))).status, 502);
  assert.equal((await run(fail("observations"))).status, 502);
  assert.equal((await run(() => { throw new DOMException("t", "TimeoutError"); })).status, 502);
  assert.equal((await run(url => url.includes("stats.fm") ? new Response("<html>") : null)).status, 502);
});
test("ignores malformed payloads", () => {
  assert.equal(toRow(null), null);
  assert.equal(toRow({ item: { ...body.item, date: "yesterday" } }), null);
  assert.equal(toRow({ item: { ...body.item, track: { name: 5 } } }), null);
});
test("repeated polls of one play are each recorded", async () => {
  const sent = [];
  const fake = async (url, init) => { if (url.includes("observations")) sent.push(JSON.parse(init.body)); return ok(url); };
  await handle(req("a".repeat(64)), env, fake);
  await handle(req("a".repeat(64)), env, fake);
  assert.equal(sent.length, 2);
  assert.ok(!("observed_at" in sent[0]));
});
test("rejects non-POST without calling out", async () => {
  const r = await handle(new Request("https://f"), env, () => assert.fail("called"));
  assert.equal(r.status, 405);
});
