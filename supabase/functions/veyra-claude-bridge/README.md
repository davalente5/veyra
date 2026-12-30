# Veyra Claude Bridge

**Status: deployed Supabase Edge Function v1 source snapshot, synced byte-for-byte.** This directory tracks the code returned by the connected Supabase project. Source tracking does not deploy or change the live function.

## Runtime and access

- Deployed function version: 1.
- Platform `verify_jwt`: disabled.
- `GET` returns a minimal health/status response and states that MCP requests require a Bearer token.
- `POST` checks the supplied Bearer token against the server-side `VEYRA_MCP_TOKEN` environment secret before parsing or handling MCP methods.
- The token value is not present in this repository. Never commit it or place it in logs.
- The `veyra_project_status` tool uses the server-side Supabase service-role key for a fixed allowlisted set of read-only counts and the newest stored event. It does not expose arbitrary SQL or write tools.
- The two stats.fm tools make read-only API probes.

## Review notes

- The CORS policy currently allows all origins. The POST route still requires the Bearer token, but browser exposure should be reviewed against the intended client set.
- The token comparison checks length and then uses ordinary string equality. Consider a constant-time comparison in a future reviewed implementation.
- Keep `VEYRA_MCP_TOKEN`, `SUPABASE_SERVICE_ROLE_KEY`, and all other environment values out of GitHub.
- Verify the intended GET health response is acceptable to expose publicly; do not assume the function's POST authentication protects GET metadata.

## Safety

This documentation and source sync do not change Supabase, rotate credentials, change CORS, modify database data/schema, or deploy anything.
