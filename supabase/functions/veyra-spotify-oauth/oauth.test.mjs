import test from "node:test";
import assert from "node:assert/strict";
import { handle } from "./oauth.mjs";

const ownerId = "00000000-0000-4000-8000-000000000001";
const allowedSpotifyId = "approved-spotify-account";
const env = {
  SUPABASE_URL: "https://db.test",
  SUPABASE_ANON_KEY: "anon-key",
  SUPABASE_SERVICE_ROLE_KEY: "service-key",
  SPOTIFY_CLIENT_ID: "client-id",
  SPOTIFY_CLIENT_SECRET: "client-secret",
  TOKEN_KEY: "a-secure-test-encryption-key-with-at-least-32-characters",
  SPOTIFY_OWNER_AUTH_USER_ID: ownerId,
  SPOTIFY_ALLOWED_ACCOUNT_ID: allowedSpotifyId,
  SPOTIFY_OAUTH_START_ORIGIN: "https://veyra.test",
};
const json = (body, status = 200) => new Response(body === null ? "" : JSON.stringify(body), { status });
const startRequest = (token = "owner-token") => new Request(
  "https://functions.test/functions/v1/veyra-spotify-oauth/start",
  { headers: token ? { authorization: `Bearer ${token}` } : {} },
);
const formStartRequest = (token, origin = env.SPOTIFY_OAUTH_START_ORIGIN) => new Request(
  "https://functions.test/functions/v1/veyra-spotify-oauth/start",
  {
    method: "POST",
    headers: { origin, "content-type": "application/x-www-form-urlencoded" },
    body: token ? new URLSearchParams({ access_token: token }) : "",
  },
);

function world() {
  const w = { states: [], credential: null, spotifyId: allowedSpotifyId, calls: [], nextLease: 0, now: 1_800_000_000_000 };
  w.fetch = async (input, init = {}) => {
    const url = new URL(input);
    const method = init.method ?? "GET";
    w.calls.push(`${method} ${url.host}${url.pathname}`);
    if (url.pathname === "/auth/v1/user") {
      if (init.headers.authorization === "Bearer invalid-token") return json({ error: "invalid_token" }, 401);
      return json({ id: init.headers.authorization === "Bearer owner-token" ? ownerId : "other-user" });
    }
    if (url.host === "accounts.spotify.com") {
      return json({ access_token: "access-token", refresh_token: "refresh-token", scope: "user-read-recently-played" });
    }
    if (url.host === "api.spotify.com") return json({ id: w.spotifyId, display_name: "test" });

    const body = init.body ? JSON.parse(init.body) : null;
    if (url.pathname === "/rest/v1/veyra_spotify_credentials" && method === "GET")
      return json(w.credential ? [structuredClone(w.credential)] : []);
    if (url.pathname === "/rest/v1/veyra_spotify_oauth_states" && method === "POST") {
      w.states.push(body);
      return json(null, 201);
    }
    if (url.pathname === "/rest/v1/veyra_spotify_oauth_states" && method === "DELETE")
      return json(null, 200);
    if (url.pathname === "/rest/v1/veyra_spotify_oauth_states" && method === "PATCH") {
      const stateHash = url.searchParams.get("state_hash")?.slice(3);
      const state = w.states.find(row => row.state_hash === stateHash && !row.consumed_at && Date.parse(row.expires_at) > w.now);
      if (!state) return json([]);
      state.consumed_at = body.consumed_at;
      return json([{
        owner_user_id: state.owner_user_id,
        expected_credential_revision: state.expected_credential_revision,
        expected_spotify_user_id: state.expected_spotify_user_id,
      }]);
    }
    if (url.pathname === "/rest/v1/rpc/veyra_acquire_capture_lease") {
      w.nextLease++;
      return json(w.busy ? null : w.nextLease);
    }
    if (url.pathname === "/rest/v1/rpc/veyra_release_capture_lease") return json(true);
    if (url.pathname === "/rest/v1/rpc/veyra_enroll_spotify_credential") {
      const expected = body.p_expected_revision;
      if (expected === null ? w.credential !== null
        : !w.credential || w.credential.credential_revision !== expected ||
          w.credential.spotify_user_id !== body.p_expected_spotify_user_id) return json(false);
      w.credential = {
        singleton: true,
        encrypted_refresh_token: body.p_encrypted_refresh_token,
        spotify_user_id: body.p_spotify_user_id,
        spotify_display_name: body.p_spotify_display_name,
        granted_scope: body.p_granted_scope,
        authorized_at: body.p_authorized_at,
        updated_at: body.p_updated_at,
        credential_revision: expected === null ? 1 : expected + 1,
      };
      if (w.captureState) delete w.captureState.needs_reauth;
      return json(true);
    }
    throw new Error(`Unhandled test request: ${method} ${url.pathname}`);
  };
  w.begin = async (accessToken = "owner-token") => {
    const response = await handle(startRequest(accessToken), env, { fetch: w.fetch, now: () => w.now });
    const redirect = new URL(response.headers.get("location") ?? "https://invalid.test");
    const cookie = response.headers.get("set-cookie")?.split(";")[0];
    return { response, state: redirect.searchParams.get("state"), cookie };
  };
  w.beginForm = async (accessToken = "owner-token", origin = env.SPOTIFY_OAUTH_START_ORIGIN) => {
    const response = await handle(formStartRequest(accessToken, origin), env, { fetch: w.fetch, now: () => w.now });
    const redirect = new URL(response.headers.get("location") ?? "https://invalid.test");
    const cookie = response.headers.get("set-cookie")?.split(";")[0];
    return { response, state: redirect.searchParams.get("state"), cookie };
  };
  w.callback = (state, cookie) => handle(
    new Request(`https://functions.test/functions/v1/veyra-spotify-oauth/callback?code=auth-code&state=${encodeURIComponent(state)}`, {
      headers: { cookie },
    }),
    env,
    { fetch: w.fetch, now: () => w.now },
  );
  return w;
}

test("OAuth start requires the configured Supabase owner identity", async () => {
  const w = world();
  assert.equal((await handle(startRequest(null), env, { fetch: w.fetch })).status, 401);
  assert.equal((await handle(startRequest("invalid-token"), env, { fetch: w.fetch })).status, 401);
  assert.equal((await handle(startRequest("other-token"), env, { fetch: w.fetch })).status, 401);
  assert.equal(w.states.length, 0);
  assert.equal(w.calls.some(call => call.includes("accounts.spotify.com")), false);
});

test("OAuth start fails closed until owner and Spotify account allowlists are configured", async () => {
  const w = world();
  const missingOwner = { ...env, SPOTIFY_OWNER_AUTH_USER_ID: "" };
  const response = await handle(startRequest(), missingOwner, { fetch: w.fetch });
  assert.equal(response.status, 503);
  assert.equal(w.states.length, 0);

  const missingOrigin = { ...env, SPOTIFY_OAUTH_START_ORIGIN: "" };
  const formResponse = await handle(formStartRequest("owner-token"), missingOrigin, { fetch: w.fetch });
  assert.equal(formResponse.status, 503);
  assert.equal(w.states.length, 0);
});

test("top-level form start verifies owner and redirects without CORS or putting the token in the URL", async () => {
  const w = world();
  const flow = await w.beginForm();
  const authorize = new URL(flow.response.headers.get("location"));
  assert.equal(flow.response.status, 302);
  assert.equal(authorize.origin, "https://accounts.spotify.com");
  assert.equal(authorize.searchParams.has("access_token"), false);
  assert.match(flow.response.headers.get("set-cookie"), /SameSite=Lax/);
  assert.match(flow.response.headers.get("set-cookie"), /HttpOnly/);
  assert.equal(flow.response.headers.get("access-control-allow-origin"), null);
  assert.equal(w.states.length, 1);
});

test("form start rejects missing, invalid, non-owner, and unapproved-origin requests", async () => {
  const w = world();
  assert.equal((await handle(formStartRequest(), env, { fetch: w.fetch })).status, 400);
  assert.equal((await handle(formStartRequest("invalid-token"), env, { fetch: w.fetch })).status, 401);
  assert.equal((await handle(formStartRequest("other-token"), env, { fetch: w.fetch })).status, 401);
  assert.equal((await handle(formStartRequest("owner-token", "https://attacker.test"), env, { fetch: w.fetch })).status, 403);
  assert.equal(w.calls.filter(call => call === "GET db.test/auth/v1/user").length, 2);
  assert.equal(w.states.length, 0);
});

test("callback rejects a Spotify account outside the server-side allowlist", async () => {
  const w = world();
  w.credential = {
    singleton: true,
    encrypted_refresh_token: { iv: "old-iv", data: "old-data" },
    spotify_user_id: allowedSpotifyId,
    granted_scope: "user-read-recently-played",
    credential_revision: 3,
  };
  const previous = structuredClone(w.credential);
  const flow = await w.begin();
  assert.equal(flow.response.status, 302);
  w.spotifyId = "different-account";
  const response = await w.callback(flow.state, flow.cookie);
  assert.equal(response.status, 403);
  assert.deepEqual(w.credential, previous);
});

test("callback stores only an approved account with an initial CAS", async () => {
  const w = world();
  w.captureState = { cursor: "preserve", needs_reauth: "stale-token-hash" };
  const flow = await w.begin();
  const response = await w.callback(flow.state, flow.cookie);
  assert.equal(response.status, 200);
  assert.equal(w.credential.spotify_user_id, allowedSpotifyId);
  assert.equal(w.credential.credential_revision, 1);
  assert.deepEqual(w.captureState, { cursor: "preserve" });
  assert.doesNotMatch(JSON.stringify(w.credential), /refresh-token/);
});

test("authorized reconnect advances the observed credential revision", async () => {
  const w = world();
  w.credential = {
    singleton: true,
    encrypted_refresh_token: { iv: "old-iv", data: "old-data" },
    spotify_user_id: allowedSpotifyId,
    granted_scope: "user-read-recently-played",
    credential_revision: 3,
  };
  const flow = await w.begin();
  const response = await w.callback(flow.state, flow.cookie);
  assert.equal(response.status, 200);
  assert.equal(w.credential.credential_revision, 4);
  assert.equal(w.credential.spotify_user_id, allowedSpotifyId);
});

test("stale OAuth state cannot replace a newer credential", async () => {
  const w = world();
  w.credential = {
    singleton: true,
    encrypted_refresh_token: { iv: "old-iv", data: "old-data" },
    spotify_user_id: allowedSpotifyId,
    granted_scope: "user-read-recently-played",
    credential_revision: 3,
  };
  const flow = await w.begin();
  w.credential = { ...w.credential, credential_revision: 4, encrypted_refresh_token: { iv: "new-iv", data: "new-data" } };
  const response = await w.callback(flow.state, flow.cookie);
  assert.equal(response.status, 409);
  assert.deepEqual(w.credential.encrypted_refresh_token, { iv: "new-iv", data: "new-data" });
  assert.equal(w.credential.credential_revision, 4);
});

test("callback rejects a mismatched browser cookie without consuming state", async () => {
  const w = world();
  const flow = await w.begin();
  const consumedBefore = w.states[0].consumed_at;
  const response = await w.callback(flow.state, "veyra_oauth_state=other-state");
  assert.equal(response.status, 400);
  assert.equal(w.states[0].consumed_at, consumedBefore);
  assert.equal(w.credential, null);
});

test("callback rejects state bound to a different owner identity", async () => {
  const w = world();
  const flow = await w.begin();
  w.states[0].owner_user_id = "different-user";
  const response = await w.callback(flow.state, flow.cookie);
  assert.equal(response.status, 400);
  assert.equal(w.credential, null);
});

test("callback state is one-time and a replay cannot replace the credential", async () => {
  const w = world();
  const flow = await w.begin();
  const first = await w.callback(flow.state, flow.cookie);
  const credential = structuredClone(w.credential);
  const tokenCalls = w.calls.filter(call => call === "POST accounts.spotify.com/api/token").length;
  const replay = await w.callback(flow.state, flow.cookie);
  assert.equal(first.status, 200);
  assert.equal(replay.status, 400);
  assert.deepEqual(w.credential, credential);
  assert.equal(w.calls.filter(call => call === "POST accounts.spotify.com/api/token").length, tokenCalls);
});

test("expired callback state cannot be consumed or authorize a credential write", async () => {
  const w = world();
  const flow = await w.begin();
  w.now += 11 * 60_000;
  const response = await w.callback(flow.state, flow.cookie);
  assert.equal(response.status, 400);
  assert.equal(w.credential, null);
  assert.equal(w.calls.some(call => call === "POST accounts.spotify.com/api/token"), false);
});

test("callback does not update credentials while capture owns the lease", async () => {
  const w = world();
  const flow = await w.begin();
  w.busy = true;
  const response = await w.callback(flow.state, flow.cookie);
  assert.equal(response.status, 409);
  assert.equal(w.credential, null);
});
