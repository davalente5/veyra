import test from "node:test";
import assert from "node:assert/strict";
import { apiGet } from "../src/index.js";

test("apiGet builds a GET request and parses JSON", async (t) => {
  const originalFetch = globalThis.fetch;
  let seen;
  globalThis.fetch = async (url, options) => {
    seen = { url: String(url), options };
    return new Response(JSON.stringify({ ok: true }), { status: 200 });
  };
  t.after(() => { globalThis.fetch = originalFetch; });

  const data = await apiGet("/search", { query: "test term", per_page: 2 }, {});
  assert.deepEqual(data, { ok: true });
  assert.match(seen.url, /^https:\/\/adultembed\.com\/api\/v1\/search\?/);
  assert.match(seen.url, /query=test\+term/);
  assert.match(seen.url, /per_page=2/);
  assert.equal(seen.options.headers.Accept, "application/json");
});

test("apiGet rejects non-success HTTP responses", async (t) => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response("unavailable", { status: 503 });
  t.after(() => { globalThis.fetch = originalFetch; });
  await assert.rejects(() => apiGet("/videos/1", {}, {}), /HTTP 503/);
});

test("apiGet rejects non-JSON responses", async (t) => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response("not json", { status: 200 });
  t.after(() => { globalThis.fetch = originalFetch; });
  await assert.rejects(() => apiGet("/videos/1", {}, {}), /non-JSON/);
});

test("apiGet validates timeout configuration", async () => {
  await assert.rejects(
    () => apiGet("/search", {}, { ADULT_EMBED_TIMEOUT_MS: "5" }),
    /between 1000 and 60000/,
  );
});

test("related-video requests use the documented v1 route and limit parameter", async (t) => {
  const originalFetch = globalThis.fetch;
  let requestedUrl;
  globalThis.fetch = async (url) => {
    requestedUrl = new URL(String(url));
    return new Response(JSON.stringify({ results: [{ id: 2 }] }), { status: 200 });
  };
  t.after(() => { globalThis.fetch = originalFetch; });

  const data = await apiGet("/videos/7261403/related", { limit: 2 }, {});
  assert.deepEqual(data, { results: [{ id: 2 }] });
  assert.equal(requestedUrl.pathname, "/api/v1/videos/7261403/related");
  assert.equal(requestedUrl.searchParams.get("limit"), "2");
});
