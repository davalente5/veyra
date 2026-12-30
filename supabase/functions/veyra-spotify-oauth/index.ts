const PROJECT_URL = Deno.env.get("SUPABASE_URL") ?? "";
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
const SPOTIFY_AUTHORIZE = "https://accounts.spotify.com/authorize";
const SPOTIFY_TOKEN = "https://accounts.spotify.com/api/token";
const SPOTIFY_ME = "https://api.spotify.com/v1/me";
const REDIRECT_URI = "https://vtgulubfqowbbsafpigh.supabase.co/functions/v1/veyra-spotify-oauth/callback";
const SCOPE = "user-read-recently-played";
const enc = new TextEncoder();
const b64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes));
const unb64 = (value: string) => Uint8Array.from(atob(value), c => c.charCodeAt(0));
const digest = async (value: string) => new Uint8Array(await crypto.subtle.digest("SHA-256", enc.encode(value)));
const hash = async (value: string) => b64(await digest(value));
const aesKey = async (secret: string) => crypto.subtle.importKey("raw", await digest(secret), "AES-GCM", false, ["encrypt"]);
const encrypt = async (secret: string, value: string) => {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await aesKey(secret);
  const data = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, enc.encode(value));
  return { iv: b64(iv), data: b64(new Uint8Array(data)) };
};
const html = (title: string, message: string, status = 200) => new Response(
  `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title></head><body style="font:16px system-ui;max-width:38rem;margin:12vh auto;padding:1.5rem;background:#111;color:#fff"><h1>${title}</h1><p>${message}</p><p>You can close this page and return to Veyra.</p></body></html>`,
  { status, headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "referrer-policy": "no-referrer" } },
);
const json = (data: unknown, status = 200) => Response.json(data, { status, headers: { "cache-control": "no-store" } });
async function db(path: string, init: RequestInit = {}) {
  if (!PROJECT_URL || !SERVICE_KEY) throw new Error("storage_unavailable");
  const response = await fetch(`${PROJECT_URL}/rest/v1/${path}`, {
    ...init,
    headers: {
      apikey: SERVICE_KEY,
      authorization: `Bearer ${SERVICE_KEY}`,
      "content-type": "application/json",
      ...(init.headers ?? {}),
    },
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) throw new Error("storage_unavailable");
  const text = await response.text();
  return text ? JSON.parse(text) : null;
}
function config() {
  const clientId = Deno.env.get("SPOTIFY_CLIENT_ID");
  const clientSecret = Deno.env.get("SPOTIFY_CLIENT_SECRET");
  const tokenKey = Deno.env.get("TOKEN_KEY");
  if (!clientId || !clientSecret || !tokenKey || tokenKey.length < 32) return null;
  return { clientId, clientSecret, tokenKey };
}
Deno.serve(async (req: Request) => {
  const url = new URL(req.url);
  if (url.pathname.endsWith("/start")) {
    const cfg = config();
    if (!cfg) return json({ error: "oauth_not_configured", required: ["SPOTIFY_CLIENT_ID", "SPOTIFY_CLIENT_SECRET", "TOKEN_KEY"] }, 503);
    if (req.method === "GET") {
      const csrf = b64(crypto.getRandomValues(new Uint8Array(32))).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
      const page = new Response(
        `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><title>Connect Spotify to Veyra</title></head><body style="font:16px system-ui;max-width:38rem;margin:12vh auto;padding:1.5rem;background:#111;color:#fff"><h1>Connect Spotify to Veyra</h1><p>Veyra will be allowed to read your recently played tracks. Your refresh token is encrypted before storage and is never shown on this page.</p><form method="post"><input type="hidden" name="csrf" value="${csrf}"><button style="padding:1rem 1.5rem">Continue to Spotify</button></form></body></html>`,
        { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "referrer-policy": "no-referrer", "set-cookie": `veyra_oauth_csrf=${csrf}; HttpOnly; Secure; SameSite=Lax; Path=/functions/v1/veyra-spotify-oauth/start; Max-Age=600` } },
      );
      return page;
    }
    if (req.method !== "POST") return new Response("Method not allowed", { status: 405 });
    const form = await req.formData();
    const submitted = String(form.get("csrf") ?? "");
    const cookie = req.headers.get("cookie") ?? "";
    const browserCsrf = cookie.split(";").map(v => v.trim()).find(v => v.startsWith("veyra_oauth_csrf="))?.slice("veyra_oauth_csrf=".length);
    if (!submitted || !browserCsrf || submitted !== browserCsrf)
      return html("Could not verify request", "Reload this page and try again.", 403);
    const state = b64(crypto.getRandomValues(new Uint8Array(32))).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
    const stateHash = await hash(state);
    const expiresAt = new Date(Date.now() + 10 * 60_000).toISOString();
    await db("veyra_spotify_oauth_states", {
      method: "POST",
      headers: { prefer: "return=minimal" },
      body: JSON.stringify({ state_hash: stateHash, expires_at: expiresAt }),
    });
    await db("veyra_spotify_oauth_states?or=(expires_at.lt.${encodeURIComponent(new Date().toISOString())},consumed_at.not.is.null)", {
      method: "DELETE",
      headers: { prefer: "return=minimal" },
    }).catch(() => null);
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
    const cfg = config();
    if (!cfg) return html("Veyra is not configured", "The OAuth service is not ready yet. No Spotify credentials were changed.", 503);
    const error = url.searchParams.get("error");
    if (error) return html("Spotify authorisation cancelled", "Spotify did not grant permission. No credentials were stored.", 400);
    const code = url.searchParams.get("code");
    const state = url.searchParams.get("state");
    const cookie = req.headers.get("cookie") ?? "";
    const browserState = cookie.split(";").map(v => v.trim()).find(v => v.startsWith("veyra_oauth_state="))?.slice("veyra_oauth_state=".length);
    if (!code || !state || state.length > 256 || !browserState || browserState !== state)
      return html("Invalid authorisation response", "The browser session could not be verified. Start again from Veyra.", 400);
    const stateHash = await hash(state);
    const consumed = await db(`veyra_spotify_oauth_states?state_hash=eq.${encodeURIComponent(stateHash)}&consumed_at=is.null&expires_at=gt.${encodeURIComponent(new Date().toISOString())}`, {
      method: "PATCH",
      headers: { prefer: "return=representation" },
      body: JSON.stringify({ consumed_at: new Date().toISOString() }),
    });
    if (!Array.isArray(consumed) || consumed.length !== 1)
      return html("Authorisation link expired", "This one-time authorisation request was already used or expired. Start again from Veyra.", 400);

    const tokenResponse = await fetch(SPOTIFY_TOKEN, {
      method: "POST",
      headers: {
        authorization: "Basic " + btoa(`${cfg.clientId}:${cfg.clientSecret}`),
        "content-type": "application/x-www-form-urlencoded",
      },
      body: new URLSearchParams({ grant_type: "authorization_code", code, redirect_uri: REDIRECT_URI }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!tokenResponse.ok) return html("Spotify token exchange failed", "Spotify did not complete authorisation. Start again. No token was stored.", 502);
    const tokens = await tokenResponse.json();
    if (!tokens.access_token || !tokens.refresh_token || !String(tokens.scope ?? "").split(" ").includes(SCOPE))
      return html("Required permission missing", "Veyra needs permission to read your recently played tracks. Start again and approve that permission.", 403);
    const meResponse = await fetch(SPOTIFY_ME, {
      headers: { authorization: `Bearer ${tokens.access_token}` },
      signal: AbortSignal.timeout(10_000),
    });
    if (!meResponse.ok) return html("Spotify account check failed", "The account could not be verified. Start again.", 502);
    const me = await meResponse.json();
    const encrypted = await encrypt(cfg.tokenKey, tokens.refresh_token);
    await db("veyra_spotify_credentials?on_conflict=singleton", {
      method: "POST",
      headers: { prefer: "resolution=merge-duplicates,return=minimal" },
      body: JSON.stringify({
        singleton: true,
        encrypted_refresh_token: encrypted,
        spotify_user_id: me.id,
        spotify_display_name: me.display_name ?? null,
        granted_scope: tokens.scope,
        authorized_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      }),
    });
    const response = html("Veyra connected to Spotify", "Your Spotify account was verified and the refresh token was encrypted before storage. You may close this page.");
    response.headers.append("set-cookie", "veyra_oauth_state=; HttpOnly; Secure; SameSite=Lax; Path=/functions/v1/veyra-spotify-oauth; Max-Age=0");
    return response;
  }
  if (url.pathname.endsWith("/health") && req.method === "GET") return json({ ok: true, configured: Boolean(config()) });
  return new Response("Not found", { status: 404 });
});
