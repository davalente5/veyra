# Deployed Veyra Claude Bridge snapshot

**Status: source-control snapshot of the currently deployed Edge Function v1. Not a deployment proposal.**

This directory tracks the exact source returned by Supabase for `veyra-claude-bridge` so the deployed runtime is reviewable and version-controlled.

## Verified runtime configuration

- Function: `veyra-claude-bridge`, version 1, ACTIVE.
- Supabase gateway JWT verification is disabled. The handler independently requires an exact `Authorization: Bearer <token>` value from the `VEYRA_MCP_TOKEN` Edge Function secret before processing MCP POST requests.
- The source contains no literal API key, service-role key, refresh token, or bearer-token value. The actual `VEYRA_MCP_TOKEN`, `SUPABASE_SERVICE_ROLE_KEY`, and `SUPABASE_URL` are read from Edge Function environment secrets.
- GET returns a public status response; OPTIONS handles CORS. MCP POST calls require the custom bearer token.
- Exposed tools are limited to a read-only Veyra overview, stats.fm username lookup, and read-only stats.fm endpoint probes. There is no arbitrary SQL or database-write tool.
- The Veyra overview reads counts from four fixed table names and one latest-event record using the service-role key. Keep the service-role key server-side; never put it in browser code or client-visible configuration.
- The stats.fm probe accepts a validated user ID and calls three fixed read-only endpoints. It does not bypass stats.fm authentication or privacy restrictions and must not be represented as proof of private-history access.

## Review notes

- CORS allows all origins. This does not remove the bearer-token requirement, but clients must keep the token in a trusted server-side secret store and must never embed it in a public browser bundle.
- Token comparison is a direct string comparison after a length check. If this bridge becomes a higher-risk public service, consider a constant-time comparison, rate limiting, and request-size limits in a separately tested revision.
- Do not add write tools or arbitrary query capabilities to this bridge without a separate authorization and threat-model review.

## Safety boundary

This is a source snapshot and documentation only. No Supabase function, secret, database, Make scenario, Spotify account, or deployment was changed.
