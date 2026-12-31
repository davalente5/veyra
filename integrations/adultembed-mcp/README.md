# AdultEmbed read-only MCP server

A standalone Model Context Protocol (MCP) stdio server exposing six bounded, read-only AdultEmbed v1 operations. It does not write to AdultEmbed, Veyra, Spotify, Supabase, or any other account.

## Requirements

- Node.js 24+
- An MCP host that supports local stdio servers
- Network access to `https://adultembed.com`

## Install and run

```sh
npm install
npm test
npm start
```

Configure your MCP host to launch `node` with the absolute path to `src/index.js`, using this directory as the working directory. Example:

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
- `adultembed_trending`: retrieve trending entries (max 20 per call).
- `adultembed_categories`: retrieve the category catalogue.

Inputs are bounded. Requests time out after 12 seconds by default; override with `ADULT_EMBED_TIMEOUT_MS` (1,000 to 60,000 ms). Optional `ADULT_EMBED_API_KEY` is sent as `X-API-Key`; no key is required for the public v1 endpoints.

## Safety and scope

- Read-only: no account, upload, publishing, download, or write operations.
- Do not expose the server on a public network without authentication and authorization.
- Adult-only service. The operator must comply with local law, provider terms, age restrictions, consent, and copyright requirements.
- The server returns catalogue metadata and provider embed fields; it does not download, proxy, rehost, or bypass the provider's player or advertisements.
- Never put API keys in source control or MCP arguments. Use environment variables.

## Verification status

Owner-provided Android Termux output on 31 December 2026 confirmed anonymous search, video details, and status requests. The related route has not yet been confirmed by a successful runtime response in this conversation.

A Node built-in test suite now covers request construction, JSON parsing, HTTP error handling, non-JSON handling, and timeout validation. GitHub Actions is configured to run the suite on pushes and pull requests. Runtime installation, CI results, MCP Inspector, remote deployment, and end-to-end Piwi connection remain pending.
