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

**Mobile eligibility (rechecked 31 December 2026):** GitHub's current Mobile how-to says Copilot in the cloud is enabled by default for all Copilot plans. An older October 28 launch announcement described the launch as paid-plan availability; use the current how-to for present eligibility. Repository exclusions and organization policy can still disable access, so confirm that **New Session** is available in the owner's GitHub Mobile app.

GitHub Mobile starts cloud sessions in a **cloud sandbox** by default. Cloud sandbox sessions can be resumed across mobile and web and support repository-level and personal MCP servers plus GitHub-verified connectors. Cloud sandboxes do **not** run GitHub Actions setup steps such as `.github/workflows/copilot-setup-steps.yml`.

**A possible cloud-sandbox workaround (not yet runtime-verified):** GitHub's repository MCP configuration supports local/stdio servers with a command and arguments. Instead of relying on the Actions-only setup workflow, a local MCP launch command can install this package's dependencies and then start the server. If the MCP process starts with the repository checkout as its working directory and Node.js 24+ is available, this is the candidate configuration to test:

```json
{
  "mcpServers": {
    "adultembed": {
      "type": "local",
      "command": "bash",
      "args": [
        "-lc",
        "cd \"$(git rev-parse --show-toplevel)\" && npm install --prefix integrations/adultembed-mcp --ignore-scripts --no-audit --no-fund && npm start --prefix integrations/adultembed-mcp"
      ],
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

This installs the declared dependencies when the MCP server starts, then launches the stdio process. It is a bootstrap candidate, not a verified connection: the sandbox's startup directory, Node.js version, dependency installation, and MCP handshake still need to be checked in a real session. Do not call it connected until the session's MCP startup logs list all six tools and one read-only tool call succeeds.

A **GitHub Actions-based** session supports the repository MCP configuration and the setup workflow that installs Node 24 dependencies. GitHub's current environment comparison says Actions-based sessions are only available on the GitHub website, while cloud sandbox sessions are resumable across mobile and other clients. Choose Actions only when the setup workflow is required and accept that mobile session continuity is limited.

**Important:** GitHub warns that repository-configured MCP tools can be called autonomously without asking for approval. Keep the allowlist restricted to these read-only tools. Copilot cloud agent and code review currently do not support remote OAuth MCP servers in repository settings, so this local stdio design avoids that blocker. No repository MCP setting has been changed by this project update; an administrator must enable it after reviewing the PR.

### GitHub Copilot personal MCP alternative

GitHub's current MCP documentation also describes **personal MCP servers** configured at `github.com/copilot` → **Customize** → **Add** → **MCP server**. They are user-specific and available in every Copilot cloud sandbox session, so they avoid sharing a repository-level MCP configuration with collaborators. GitHub-verified connectors should be checked first because GitHub manages their setup and authentication.

Personal MCP servers support key-based authentication, not OAuth. Personal secrets must use the `COPILOT_MCP_` prefix (for example, `COPILOT_MCP_API_KEY`) and be referenced by the server configuration. Custom HTTP/SSE servers cannot use query parameters in their URL; pass such values as request headers instead. Personal servers are automatically available in every cloud session and cannot currently be toggled per session.

GitHub's current personal-server flow accepts either a URL or a **startup command**, so a remote HTTP endpoint is not inherently required: a local/stdio launch is a documented configuration option. For this public, read-only AdultEmbed API wrapper, no API secret is required for the anonymous catalogue calls. However, the package currently lives inside this repository and its launch command assumes the Veyra checkout and Node.js 24+; personal servers are automatically available in every cloud session, and GitHub does not document a guaranteed repository working directory for this package. Therefore this is a promising route, not a verified connection. Before configuring it, confirm how the personal-server command is launched in a Veyra cloud session and ensure it fails closed outside the Veyra checkout. Do not create a remote endpoint or secrets merely to make the current stdio server work. See [GitHub's MCP concepts and personal-server instructions](https://docs.github.com/en/copilot/concepts/customizations/mcp).

### Host compatibility notes

- These instructions are for the Copilot CLI and VS Code Copilot agent, not the GitHub website's ordinary code-search/chat box.
- GitHub Actions-based Copilot sessions can launch this stdio server through repository-level MCP settings. The setup workflow installs Node 24 dependencies in that environment. This route is not the same as a cloud sandbox session.
- GitHub Mobile cloud sandbox sessions support repository-level and personal MCP settings, but they do not run this repository's Actions setup workflow. Personal MCP accepts a startup command as well as a URL, so a remote HTTP endpoint is not mandatory. The current package's personal-command startup, checkout path and dependency bootstrap remain unverified; personal servers are enabled in every cloud session, so validate the command's working-directory guard before enabling it. Do not claim a working mobile MCP connection until a real session lists and calls the tools.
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

Owner-provided Android Termux output on 31 December 2026 confirmed anonymous search, video details, status, and related-video requests. The related request for video ID `7261403` with `limit=2` returned HTTP 200 and two JSON records. This confirms the live endpoint route and parameter used by `adultembed_related`; it does not test the MCP handshake or an agent host.

The Node built-in test suite covers request construction, JSON parsing, HTTP error handling, non-JSON handling, timeout validation, and the exact related-video route/limit query. GitHub Actions verification is complete for the implementation commit `7750fc13ff0425241ce51ee4b41fd8a735dfea1f`: push run **#65** and pull-request run **#66** both completed successfully. Both runs passed dependency installation, all 5 tests, and `node --check src/index.js`. The run jobs were re-fetched and all six substantive workflow steps completed successfully.

Still pending: a genuine Android-compatible MCP-host connection, an end-to-end Piwi connection, and any authenticated remote deployment. No repository MCP setting has been changed; an administrator must review and enable it separately.
