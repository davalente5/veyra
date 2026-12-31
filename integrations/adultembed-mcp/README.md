# AdultEmbed read-only MCP server

A small Model Context Protocol (MCP) stdio server exposing four read-only AdultEmbed v1 operations. It does not write to AdultEmbed, Veyra, Spotify, Supabase, or any other account.

## Requirements

- Node.js 24+
- An MCP host that supports local stdio servers
- Network access to `https://adultembed.com`

## Install and run

```sh
npm install
npm start
```

Configure your MCP host to launch `node` with the absolute path to `src/index.js`, using this directory as the working directory. Example configuration:

```json
{
  "mcpServers": {
    "adultembed": {
      "command": "node",
      "args": ["/absolute/path/to/integrations/adultembed-mcp/src/index.js"]
    }
  }
}
```

## Tools

- `adultembed_search`: search catalogue (max 20 results per call).
- `adultembed_video`: retrieve one video by numeric ID.
- `adultembed_video_status`: check active/complete status.
- `adultembed_related`: retrieve related entries (max 20 per call).

All inputs are bounded. Requests time out after 12 seconds by default; override with `ADULT_EMBED_TIMEOUT_MS`. An optional `ADULT_EMBED_API_KEY` environment variable is sent as `X-API-Key`; no key is required for the public v1 endpoints.

## Safety and scope

- Read-only: no account, upload, publishing, download, or write operations.
- Do not expose the server on a public network without authentication and authorization.
- Adult-only service. The operator must comply with local law, the provider's terms, age restrictions, consent, and copyright requirements.
- The server returns catalogue metadata and official embed URLs; it does not download, proxy, rehost, or bypass the provider's player or advertisements.
- Never put API keys in source control or MCP arguments. Use environment variables.

## Verification status

The owner supplied successful Termux results for anonymous search, video details, and video status on 31 December 2026. The related endpoint has not yet been independently confirmed. This source has not yet been run through npm install, MCP Inspector, or an end-to-end Piwi client.
