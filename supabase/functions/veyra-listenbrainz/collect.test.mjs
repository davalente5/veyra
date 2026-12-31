import test from "node:test";
import assert from "node:assert/strict";
import { handle, toRows } from "./collect.mjs";

const env = { SUPABASE_URL: "https://x", SUPABASE_SERVICE_ROLE_KEY: "k" };
const req = (s = "a".repeat(64)) => new Request("https://f", { headers: { "x-poll-secret": s } });
const body = { payload: { listens: [{ listened_at: 1798700000, track_metadata: { track_name: "T", artist_name: "A" } }, { track_metadata: {} }] } };
const fake = lb => async url => url.includes("/rpc/") ? Response.json(true) : url.includes("listenbrainz.org") ? lb() : new Response(null, { status: 201 });

test("maps valid listens and drops bad ones", () => assert.equal(toRows(body).length, 1));
test("rejects malformed response", () => assert.throws(() => toRows({})));
test("rejects bad secret", async () => assert.equal((await handle(req("no"), env)).status, 401));
test("missing env", async () => assert.equal((await handle(req(), {})).status, 500));
test("stores listens", async () => assert.deepEqual(await (await handle(req(), env, fake(() => Response.json(body)))).json(), { fetched: 1 }));
test("upstream failure", async () => assert.equal((await handle(req(), env, fake(() => new Response("", { status: 429 })))).status, 502));
