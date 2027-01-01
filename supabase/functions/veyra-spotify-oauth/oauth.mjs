const SPOTIFY_AUTHORIZE = "https://accounts.spotify.com/authorize";
const SPOTIFY_TOKEN = "https://accounts.spotify.com/api/token";
const SPOTIFY_ME = "https://api.spotify.com/v1/me";
const REDIRECT_URI = "https://vtgulubfqowbbsafpigh.supabase.co/functions/v1/veyra-spotify-oauth/callback";
const SCOPE = "user-read-recently-played";
const MAX_START_BODY_BYTES = 16_384;
const enc = new TextEncoder();
const b64 = bytes => btoa(String.fromCharCode(...bytes));
const digest = async value => new Uint8Array(await crypto.subtle.digest("SHA-256", enc.encode(value)));
const hash = async value => b64(await digest(value));
const aesKey = async secret => crypto.subtle.importKey("raw", await digest(secret), "AES-GCM", false, ["encrypt"]);
const encrypt = async (secret, value) => {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await aesKey(secret);
  const data = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, enc.encode(value));
  return { iv: b64(iv), data: b64(new Uint8Array(data)) };
};
const html = (title, message, status = 200) => new Response(
  `${title}\n\n${message}\n\nYou can close this page and return to Veyra.`,
  { status, headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store", "referrer-policy": "no-referrer" } },
);
const json = (data, status = 200) => Response.json(data, { status, headers: { "cache-control": "no-store" } });

class OAuthError extends Error {
  constructor(code, status = 503) {
    super(code);
    this.code = code;
    this.status = status;
  }
}

function config(env) {
  const required = [
    "SUPABASE_URL",
    "SUPABASE_ANON_KEY",
    "SUPABASE_SERVICE_ROLE_KEY",
    "SPOTIFY_CLIENT_ID",
    "SPOTIFY_CLIENT_SECRET",
    "TOKEN_KEY",
    "SPOTIFY_OWNER_AUTH_USER_ID",
    "SPOTIFY_ALLOWED_ACCOUNT_ID",
    "SPOTIFY_OAUTH_START_ORIGIN",
  ];
  const missing = required.filter(key => !env[key]);
  if (env.TOKEN_KEY && env.TOKEN_KEY.length < 32) missing.push("TOKEN_KEY (at least 32 characters)");
  if (env.SPOTIFY_OAUTH_START_ORIGIN) {
    try {
      const origin = new URL(env.SPOTIFY_OAUTH_START_ORIGIN);
      if (origin.origin !== env.SPOTIFY_OAUTH_START_ORIGIN ||
          (origin.protocol !== "https:" && !["localhost", "127.0.0.1", "[::1]"].includes(origin.hostname)))
        missing.push("SPOTIFY_OAUTH_START_ORIGIN (HTTPS origin)");
    } catch {
      missing.push("SPOTIFY_OAUTH_START_ORIGIN (HTTPS origin)");
    }
  }
  if (missing.length) return { missing };
  return {
    missing: [],
    projectUrl: env.SUPABASE_URL.replace(/\/$/, ""),
    anonKey: env.SUPABASE_ANON_KEY,
    serviceKey: env.SUPABASE_SERVICE_ROLE_KEY,
    clientId: env.SPOTIFY_CLIENT_ID,
    clientSecret: env.SPOTIFY_CLIENT_SECRET,
    tokenKey: env.TOKEN_KEY,
    ownerAuthUserId: env.SPOTIFY_OWNER_AUTH_USER_ID,
    allowedAccountId: env.SPOTIFY_ALLOWED_ACCOUNT_ID,
    startOrigin: env.SPOTIFY_OAUTH_START_ORIGIN,
  };
}

async function requestJson(ctx, url, init) {
  let response;
  try {
    response = await ctx.fetch(url, { ...init, signal: AbortSignal.timeout(10_000) });
  } catch {
    throw new OAuthError("upstream_unavailable");
  }
  const text = await response.text();
  let body = null;
  if (text) {
    try { body = JSON.parse(text); } catch { throw new OAuthError("invalid_upstream_response"); }
  }
  return { response, body };
}

async function db(ctx, cfg, path, init = {}) {
  const { response, body } = await requestJson(ctx, `${cfg.projectUrl}/rest/v1/${path}`, {
    ...init,
    headers: {
      apikey: cfg.serviceKey,
      authorization: `Bearer ${cfg.serviceKey}`,
      "content-type": "application/json",
      ...(init.headers ?? {}),
    },
  });
  if (!response.ok) throw new OAuthError("storage_unavailable");
  return body;
}

async function readStartAccessToken(req) {
  const contentType = (req.headers.get("content-type") ?? "").split(";")[0].trim().toLowerCase();
  if (contentType !== "application/x-www-form-urlencoded") return null;

  const contentLength = Number(req.headers.get("content-length"));
  if (Number.isFinite(contentLength) && contentLength > MAX_START_BODY_BYTES) return null;

  const reader = req.body?.getReader();
  if (!reader) return null;
  const chunks = [];
  let length = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    length += value.byteLength;
    if (length > MAX_START_BODY_BYTES) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }

  const bytes = new Uint8Array(length);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  const fields = new URLSearchParams(new TextDecoder().decode(bytes));
  const tokens = fields.getAll("access_token");
  if (tokens.length !== 1 || Array.from(fields.keys()).length !== 1 || !tokens[0] || /\s/.test(tokens[0]))
    return null;
  return tokens[0];
}

async function isOwner(ctx, cfg, req, accessToken) {
  const authorization = accessToken ? `Bearer ${accessToken}` : req.headers.get("authorization") ?? "";
  const match = /^Bearer ([^\s]+)$/.exec(authorization);
  if (!match) return false;
  const { response, body } = await requestJson(ctx, `${cfg.projectUrl}/auth/v1/user`, {
    headers: { apikey: cfg.anonKey, authorization: `Bearer ${match[1]}` },
  });
  if (response.status === 401 || response.status === 403) return false;
  if (!response.ok) throw new OAuthError("owner_auth_unavailable");
  return body?.id === cfg.ownerAuthUserId;
}

async function acquireCaptureLease(ctx, cfg) {
  const ownerId = crypto.randomUUID();
  const token = await db(ctx, cfg, "rpc/veyra_acquire_capture_lease", {
    method: "POST",
    body: JSON.stringify({ p_lease_key: "veyra-capture", p_owner_id: ownerId, p_ttl_seconds: 120 }),
  });
  if (token === null) return null;
  if (!Number.isSafeInteger(token) || token <= 0) throw new OAuthError("storage_unavailable");
  return { ownerId, token };
}

async function releaseCaptureLease(ctx, cfg, lease) {
  await db(ctx, cfg, "rpc/veyra_release_capture_lease", {
    method: "POST",
    body: JSON.stringify({ p_lease_key: "veyra-capture", p_owner_id: lease.ownerId, p_fencing_token: lease.token }),
  });
}

export async function handle(req, env, deps = {}) {
  const ctx = { fetch: deps.fetch ?? fetch, now: deps.now ?? Date.now };
  const url = new URL(req.url);
  const cfg = config(env);

  if (url.pathname.endsWith("/health") && req.method === "GET")
    return json({ ok: true, configured: cfg.missing.length === 0 });

  if (url.pathname.endsWith("/start")) {
    if (req.method !== "GET" && req.method !== "POST")
      return json({ error: "method_not_allowed" }, 405);
    if (cfg.missing.length) return json({ error: "oauth_not_configured", required: cfg.missing }, 503);

    let accessToken;
    if (req.method === "POST") {
      if (req.headers.has("authorization") || req.headers.get("origin") !== cfg.startOrigin)
        return json({ error: "owner_origin_required" }, 403);
      accessToken = await readStartAccessToken(req);
      if (!accessToken) return json({ error: "invalid_start_request" }, 400);
    }
    if (!(await isOwner(ctx, cfg, req, accessToken)))
      return json({ error: "owner_auth_required" }, 401);

    const credentials = await db(ctx, cfg, "veyra_spotify_credentials?select=spotify_user_id,credential_revision&singleton=eq.true");
    const current = credentials?.[0] ?? null;
    if (current && (
      current.spotify_user_id !== cfg.allowedAccountId ||
      !Number.isSafeInteger(current.credential_revision) ||
      current.credential_revision < 1
    )) return json({ error: "credential_configuration_conflict" }, 409);

    const state = b64(crypto.getRandomValues(new Uint8Array(32))).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
    const stateHash = await hash(state);
    const expiresAt = new Date(ctx.now() + 10 * 60_000).toISOString();
    await db(ctx, cfg, "veyra_spotify_oauth_states", {
      method: "POST",
      headers: { prefer: "return=minimal" },
      body: JSON.stringify({
        state_hash: stateHash,
        expires_at: expiresAt,
        owner_user_id: cfg.ownerAuthUserId,
        expected_credential_revision: current?.credential_revision ?? null,
        expected_spotify_user_id: current?.spotify_user_id ?? null,
      }),
    });
    await db(ctx, cfg, "veyra_spotify_oauth_states?or=(expires_at.lt." + encodeURIComponent(new Date(ctx.now()).toISOString()) + ",consumed_at.not.is.null)", {
      method: "DELETE",
      headers: { prefer: "return=minimal" },
    });

    const authorize = new URL(SPOTIFY_AUTHORIZE);
    authorize.search = new URLSearchParams({
      client_id: cfg.clientId,
      response_type: "code",
      redirect_uri: REDIRECT_URI,
      scope: SCOPE,
      state,
      show_dialog: "true",
    }).toString();
    return new Response(null, {
      status: 302,
      headers: {
        location: authorize.toString(),
        "set-cookie": `veyra_oauth_state=${state}; HttpOnly; Secure; SameSite=Lax; Path=/functions/v1/veyra-spotify-oauth/callback; Max-Age=600`,
        "cache-control": "no-store",
        "referrer-policy": "no-referrer",
      },
    });
  }

  if (url.pathname.endsWith("/callback")) {
    if (req.method !== "GET") return new Response("Method not allowed", { status: 405 });
    if (cfg.missing.length) return html("Veyra is not configured", "The OAuth service is not ready yet. No Spotify credentials were changed.", 503);
    if (url.searchParams.has("error")) return html("Spotify authorisation cancelled", "Spotify did not grant permission. No credentials were stored.", 400);

    const code = url.searchParams.get("code");
    const state = url.searchParams.get("state");
    const cookie = req.headers.get("cookie") ?? "";
    const browserState = cookie.split(";").map(value => value.trim()).find(value => value.startsWith("veyra_oauth_state="))?.slice("veyra_oauth_state=".length);
    if (!code || !state || state.length > 256 || !browserState || browserState !== state)
      return html("Invalid authorisation response", "The browser session could not be verified. Start again from Veyra.", 400);

    const stateHash = await hash(state);
    const consumed = await db(ctx, cfg,
      `veyra_spotify_oauth_states?state_hash=eq.${encodeURIComponent(stateHash)}&consumed_at=is.null&expires_at=gt.${encodeURIComponent(new Date(ctx.now()).toISOString())}&select=owner_user_id,expected_credential_revision,expected_spotify_user_id`,
      {
        method: "PATCH",
        headers: { prefer: "return=representation" },
        body: JSON.stringify({ consumed_at: new Date(ctx.now()).toISOString() }),
      },
    );
    const flow = Array.isArray(consumed) && consumed.length === 1 ? consumed[0] : null;
    if (!flow || flow.owner_user_id !== cfg.ownerAuthUserId)
      return html("Authorisation link expired", "This one-time owner authorisation was used, expired, or is no longer valid. Start again from Veyra.", 400);

    const tokenResult = await requestJson(ctx, SPOTIFY_TOKEN, {
      method: "POST",
      headers: {
        authorization: "Basic " + btoa(`${cfg.clientId}:${cfg.clientSecret}`),
        "content-type": "application/x-www-form-urlencoded",
      },
      body: new URLSearchParams({ grant_type: "authorization_code", code, redirect_uri: REDIRECT_URI }),
    });
    const tokens = tokenResult.body;
    if (!tokenResult.response.ok) return html("Spotify token exchange failed", "Spotify did not complete authorisation. Start again. No token was stored.", 502);
    if (!tokens?.access_token || !tokens.refresh_token || !String(tokens.scope ?? "").split(" ").includes(SCOPE))
      return html("Required permission missing", "Veyra needs permission to read your recently played tracks. Start again and approve that permission.", 403);

    const meResult = await requestJson(ctx, SPOTIFY_ME, {
      headers: { authorization: `Bearer ${tokens.access_token}` },
    });
    if (!meResult.response.ok) return html("Spotify account check failed", "The account could not be verified. Start again.", 502);
    const me = meResult.body;
    if (!me?.id || me.id !== cfg.allowedAccountId)
      return html("Spotify account not allowed", "This Spotify account is not approved for Veyra. No credentials were stored.", 403);

    const lease = await acquireCaptureLease(ctx, cfg);
    if (!lease) return html("Capture is running", "Wait for the current capture to finish, then start Spotify connection again.", 409);
    try {
      const encrypted = await encrypt(cfg.tokenKey, tokens.refresh_token);
      const saved = await db(ctx, cfg, "rpc/veyra_enroll_spotify_credential", {
        method: "POST",
        body: JSON.stringify({
          p_lease_owner_id: lease.ownerId,
          p_fencing_token: lease.token,
          p_expected_revision: flow.expected_credential_revision,
          p_expected_spotify_user_id: flow.expected_spotify_user_id,
          p_encrypted_refresh_token: encrypted,
          p_spotify_user_id: me.id,
          p_spotify_display_name: me.display_name ?? null,
          p_granted_scope: tokens.scope,
          p_authorized_at: new Date(ctx.now()).toISOString(),
          p_updated_at: new Date(ctx.now()).toISOString(),
        }),
      });
      if (saved !== true)
        return html("Spotify connection changed", "The stored credential changed during authorisation. Start again so Veyra can safely verify it.", 409);
    } finally {
      await releaseCaptureLease(ctx, cfg, lease);
    }

    return json({ ok: true, connected: true, message: "Your approved Spotify account was verified and its refresh token was encrypted before storage. You may close this page." }, 200);
  }

  return new Response("Not found", { status: 404 });
}
