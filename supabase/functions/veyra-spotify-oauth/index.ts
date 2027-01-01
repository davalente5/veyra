import { handle } from "./oauth.mjs";

const env = {
  SUPABASE_URL: Deno.env.get("SUPABASE_URL") ?? "",
  SUPABASE_ANON_KEY: Deno.env.get("SUPABASE_ANON_KEY") ?? "",
  SUPABASE_SERVICE_ROLE_KEY: Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "",
  SPOTIFY_CLIENT_ID: Deno.env.get("SPOTIFY_CLIENT_ID") ?? "",
  SPOTIFY_CLIENT_SECRET: Deno.env.get("SPOTIFY_CLIENT_SECRET") ?? "",
  TOKEN_KEY: Deno.env.get("TOKEN_KEY") ?? "",
  SPOTIFY_OWNER_AUTH_USER_ID: Deno.env.get("SPOTIFY_OWNER_AUTH_USER_ID") ?? "",
  SPOTIFY_ALLOWED_ACCOUNT_ID: Deno.env.get("SPOTIFY_ALLOWED_ACCOUNT_ID") ?? "",
  SPOTIFY_OAUTH_START_ORIGIN: Deno.env.get("SPOTIFY_OAUTH_START_ORIGIN") ?? "",
};

Deno.serve(async req => {
  try {
    return await handle(req, env);
  } catch {
    return new Response("OAuth service unavailable", { status: 503, headers: { "cache-control": "no-store" } });
  }
});
