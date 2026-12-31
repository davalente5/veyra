import { test } from "node:test";
import assert from "node:assert/strict";
import { handle, toRow } from "./observe.mjs";

const body = { item: { date: "2026-12-31T12:42:10.418Z", isPlaying: true, progressMs: 5, deviceName: "P", track: { name: "S", artists: [{ name: "A" }], externalIds: { spotify: ["x"] } } } };
const env = { SUPABASE_URL: "https://db", SUPABASE_SERVICE_ROLE_KEY: "k" };
const req = s => new Request("https://f", { headers: { "x-poll-secret": s } });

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
