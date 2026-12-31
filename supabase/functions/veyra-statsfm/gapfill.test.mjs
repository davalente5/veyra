import test from "node:test";
import assert from "node:assert/strict";
import { handle, normalise, select } from "./gapfill.mjs";

const item = (endTime, id = "6dOoNq2InmdP57QnF6HdBU") => ({
  platform: "SPOTIFY", endTime, durationMs: 196977, contextId: null,
  track: { name: "PETTING ZOO", albums: [{ name: "SWAG II" }], artists: [{ name: "Justin Bieber" }], externalIds: { spotify: [id] } },
});
const uri = id => `spotify:track:${id}`;
const ID_A = "6dOoNq2InmdP57QnF6HdBU";
const ID_B = "2up3OPMp9Tb4dAKM2erWXQ";
const NOW = Date.parse("2026-12-30T20:00:00Z");
const env = { POLL_SECRET: "s", SUPABASE_URL: "http://db", SUPABASE_SERVICE_ROLE_KEY: "k", STATSFM_USER_ID: "u" };
const req = secret => new Request("http://x", { method: "POST", headers: { "x-poll-secret": secret } });

test("builds the same event key as the Spotify capture and never sets ms_played", () => {
  const [row] = normalise([item("2026-12-30T12:51:50.248Z")]).rows;
  assert.equal(row.event_key, "2026-12-30T12:51:50.248Z|spotify:track:6dOoNq2InmdP57QnF6HdBU");
  assert.equal("ms_played" in row, false);
});

test("rejects rows without a usable Spotify id or time", () => {
  assert.equal(normalise([item("bad"), item("2026-12-30T12:00:00Z", "x"), {}]).invalid, 3);
});

test("skips exact archived coverage and too-recent plays", () => {
  const { rows } = normalise([
    item("2026-12-27T23:13:14.000Z", ID_A), // archive max
    item("2026-12-30T13:00:00Z", ID_A),     // missing
    item("2026-12-30T19:00:00Z", ID_A),     // too recent
  ]);
  const fresh = select(rows, [], Date.parse("2026-12-27T23:13:14Z"), NOW);
  assert.deepEqual(fresh.map(r => r.played_at), ["2026-12-30T13:00:00.000Z"]);
});

test("same track within two seconds is suppressed as a cross-source duplicate", () => {
  const { rows } = normalise([item("2026-12-30T13:00:00.900Z", ID_A)]);
  const fresh = select(rows, [{ played_at: "2026-12-30T13:00:00.000Z", track_uri: uri(ID_A) }], 0, NOW);
  assert.equal(fresh.length, 0);
});

test("different track within two seconds is preserved", () => {
  const { rows } = normalise([item("2026-12-30T13:00:00.900Z", ID_B)]);
  const fresh = select(rows, [{ played_at: "2026-12-30T13:00:00.000Z", track_uri: uri(ID_A) }], 0, NOW);
  assert.equal(fresh.length, 1);
});

test("archive boundary suppresses only same track within tolerance", () => {
  const { rows } = normalise([
    item("2026-12-27T23:13:15.000Z", ID_A),
    item("2026-12-27T23:13:15.000Z", ID_B),
  ]);
  const fresh = select(rows, [], Date.parse("2026-12-27T23:13:14.000Z"), NOW, [
    { played_at: "2026-12-27T23:13:14.000Z", track_uri: uri(ID_A) },
  ]);
  assert.deepEqual(fresh.map(r => r.track_uri), [uri(ID_B)]);
});

function fake(stored, older = [{ played_at: "2026-12-29T00:00:00Z" }]) {
  const posts = [];
  const fetch = async (url, init = {}) => {
    if (url.includes("stats.fm")) return Response.json({ items: [item("2026-12-30T13:00:00Z")] });
    if (init.method === "POST") { posts.push(JSON.parse(init.body)); return Response.json(posts.at(-1)); }
    if (url.includes("spotify_extended_history")) return Response.json([]);
    return Response.json(url.includes("played_at=lt.") ? older : stored);
  };
  return { posts, fetch };
}

test("inserts a missing play and flags a possible gap", async () => {
  const x = fake([]);
  const body = await (await handle(req("s"), env, { fetch: x.fetch, now: () => NOW })).json();
  assert.equal(body.inserted, 1);
  assert.equal(body.possible_gap, true);
});

test("a second run writes nothing", async () => {
  const x = fake([{ played_at: "2026-12-30T13:00:00+00:00", track_uri: uri(ID_A) }]);
  const body = await (await handle(req("s"), env, { fetch: x.fetch, now: () => NOW })).json();
  assert.equal(body.inserted, 0);
  assert.equal(x.posts.length, 0);
});

test("wrong secret is refused before any request", async () => {
  const res = await handle(req("no"), env, { fetch: () => assert.fail("called") });
  assert.equal(res.status, 401);
});
