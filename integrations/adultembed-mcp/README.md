# AdultEmbed read-only MCP server

For the Android-only owner workflow, use [ANDROID_ONLY_WORKFLOW.md](../../docs/ANDROID_ONLY_WORKFLOW.md). For the separate Piwi research handoff and wider agent integration notes, see [PIWI_DEEPSEEK_GITHUB_WORKFLOW.md](../../docs/PIWI_DEEPSEEK_GITHUB_WORKFLOW.md).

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

Configure your MCP host to launch `node` with the absolute path to `src/index.js`, using this directory as the working directory.

### GitHub Copilot CLI

Copilot CLI supports local stdio and remote HTTP/SSE MCP servers. On a supported Linux, macOS, or Windows environment, install Copilot CLI and authenticate with GitHub. From the repository root, add this server (adjust the path if your checkout is elsewhere):

```sh
copilot mcp add adultembed -- node "$PWD/integrations/adultembed-mcp/src/index.js"
copilot mcp list
```

Then start `copilot`, run `/mcp` or `/mcp list`, and confirm that `adultembed` is connected. Ask Copilot to use `adultembed_search` with a small page size to verify a real tool call.

### Visual Studio Code with Copilot

Open the repository in VS Code, select Copilot as the agent, then open **Chat: Open Customizations → MCP Servers → Add Server**. Choose **Command (stdio)**, set the command to `node`, and add the absolute path to `integrations/adultembed-mcp/src/index.js` as its argument. Keep the server in your personal configuration unless you deliberately want to share a project-level configuration. Review the trust prompt, then use **MCP: List Servers** to verify it is connected.

### GitHub Copilot cloud agent and code review

GitHub also supports repository-level MCP servers for Copilot cloud agent, automations, and code review. This is the phone-friendly route because the agent starts the local stdio process inside GitHub's own runner; it does not need to reach a process running on Android.

After this branch is merged, a repository administrator can configure it on GitHub.com:

1. Open repository **Settings → Copilot → MCP servers**.
2. Add this JSON configuration, which allowlists only the six read-only tools:

```json
{
  "mcpServers": {
    "adultembed": {
      "type": "stdio",
      "command": "node",
      "args": ["integrations/adultembed-mcp/src/index.js"],
      "tools": [
        "adultembed_search",
        "adultembed_video",
        "adultembed_video_status",
        "adultembed_related",
        "adultembed_trending",
        "adultembed_categories"
      ]
    }
  }
}
```

3. Save the configuration. The repository's `.github/workflows/copilot-setup-steps.yml` installs Node 24 dependencies for the agent environment.
4. Validate it by assigning a test issue to Copilot and checking the session's **Start MCP Servers** logs for the six tools.

All six tools declare `readOnlyHint: true`, `destructiveHint: false`, and `idempotentHint: true` for MCP clients that inspect tool annotations. The tools still call an external catalogue, so their results must be treated as untrusted external data.

**Plan and environment caveat:** GitHub's newer Copilot in the cloud experience on GitHub.com and GitHub Mobile requires a paid Copilot plan; Copilot Free users continue to have the older Copilot Chat experience. In the newer experience, select a **GitHub Actions-based** environment to use repository-level MCP settings and this setup workflow. Cloud sandbox sessions use personal MCP settings/connectors instead and do not run this repository setup workflow.

**Important:** GitHub warns that repository-configured MCP tools can be called autonomously without asking for approval. Keep the allowlist restricted to these read-only tools. Copilot cloud agent and code review currently do not support remote OAuth MCP servers in repository settings, so this local stdio design avoids that blocker. No repository MCP setting has been changed by this project update; an administrator must enable it after reviewing the PR.

### Host compatibility notes

- These instructions are for the Copilot CLI and VS Code Copilot agent, not the GitHub website's ordinary code-search/chat box.
- GitHub Copilot cloud agent and code review can launch this stdio server inside GitHub's runner through repository-level MCP settings after the branch is merged. A process running locally on your phone is not reachable from the cloud agent.
- Android/Termux can run the Node.js server and test suite when Node.js 24+ is available, but this does not by itself provide an MCP client host. Follow [ANDROID_ONLY_WORKFLOW.md](../../docs/ANDROID_ONLY_WORKFLOW.md) for the phone-only route. Do not install unofficial patched Copilot CLI binaries or expose an unauthenticated server to bypass host limitations.
- A remote MCP deployment is not included here. It needs authenticated access, an approved hosting choice, and a real client-side connection test.

Example generic stdio configuration:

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
- `adultembed_related`: retrieve related entries using AdultEmbed's `limit` parameter (max 20).
- `adultembed_trending`: retrieve trending entries with day/week/month period and bounded filters (max 20 per page).
- `adultembed_categories`: browse categories with bounded pagination and sorting.

Inputs are bounded. Requests time out after 12 seconds by default; override with `ADULT_EMBED_TIMEOUT_MS` (1,000 to 60,000 ms). Optional `ADULT_EMBED_API_KEY` is sent as `X-API-Key`; no key is required for the public v1 endpoints.

## Safety and scope

- Read-only: no account, upload, publishing, download, or write operations.
- Do not expose the server on a public network without authentication and authorization.
- Adult-only service. The operator must comply with local law, provider terms, age restrictions, consent, and copyright requirements.
- The server returns catalogue metadata and provider embed fields; it does not download, proxy, rehost, or bypass the provider's player or advertisements.
- Never put API keys in source control or MCP arguments. Use environment variables.

## Verification status

Owner-provided Android Termux output on 31 December 2026 confirmed anonymous search, video details, and status requests. The related route has not yet been confirmed by a successful runtime response in this conversation. Its documented `limit` parameter is now used by the MCP wrapper.

A Node built-in test suite covers request construction, JSON parsing, HTTP error handling, non-JSON handling, and timeout validation. **GitHub Actions push and pull-request runs #19 and #20 passed on commit `03ed40025b9522e6eefbba5b8f8190ea82f225d0`. The later documentation-only collaboration guide was added in commit `748c86aff26ff3e6fb784ffd29e8114f11d413c2`; its pull-request CI run #21 completed successfully, including dependency installation, unit tests, and syntax validation. The MCP implementation/docs head `1beb2d7150f7b818351aa9ac63e67d258345c154` was verified by GitHub Actions push run #28 and pull-request run #29; both completed successfully. Run #29 completed dependency installation, the Node test suite, and syntax validation. A later README-only commit updates this verification note; no workflow run has yet been returned for that newest documentation commit.

Still pending: a local install on a supported Copilot host, MCP Inspector validation, a successful related-route runtime response, an authenticated remote deployment, and an end-to-end Piwi connection. GitHub documents Copilot CLI on Linux, macOS, and Windows; Android/Termux is not among the supported CLI operating systems.
