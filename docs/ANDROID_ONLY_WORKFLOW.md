# Veyra on Android only

This guide is for an owner who has an Android phone and Termux, with no desktop computer. It separates what can run locally on Android from what can be connected to Piwi or another hosted agent.

## What works from Android

- Termux can install Node.js LTS. The current Termux package build uses Node.js 24.24.0, which satisfies this package's `node >=24` requirement. Package versions can change; verify with `node --version`.
- The Veyra AdultEmbed MCP server can be installed and its test suite run in Termux.
- ChatGPT's already-connected GitHub integration can inspect the repository, make scoped feature-branch changes, check GitHub Actions, and maintain the shared issue without a desktop.
- Piwi AI's free website can review public repository content and return downloadable reports or patches. Its public documentation does not establish a GitHub OAuth connector or an MCP-client setting, so it cannot currently be treated as a direct MCP host for this server.
- DeepSeek Harness is a separate developer workspace. Its official installation path does not document Android/Termux as a supported host. Do not spend time trying to force it onto this phone.

## Install and test the MCP server in Termux

Use the official Termux app distribution, then run:

```sh
pkg update && pkg upgrade -y
pkg install nodejs-lts git -y
node --version
npm --version
git clone https://github.com/davalente5/veyra.git
cd veyra
git checkout docs/piwi-ai-handoff
cd integrations/adultembed-mcp
npm install --ignore-scripts
npm test
```

The Node version must be 24 or newer. If you already cloned Veyra, do not clone it again; enter the existing checkout and fetch the latest branch before switching to it.

To start the MCP server locally:

```sh
npm start
```

It uses standard input/output (stdio), so it will wait for an MCP host. Seeing the process start is not proof that an agent is connected. Stop it with Ctrl+C.

## Can Piwi connect directly?

Not on the evidence currently available. Piwi AI's free website is useful as a researcher/reviewer, but no first-party MCP-client configuration or GitHub repository connection has been documented. A local Termux process is not reachable by a hosted website. Do not expose it through a public tunnel or paste credentials into Piwi as a workaround.

Use this safe handoff instead:

1. Give Piwi the public Veyra repository URL, branch and exact commit.
2. Ask it for a report and a patch only if justified.
3. Download the files before its temporary session closes.
4. Upload them in this ChatGPT conversation.
5. ChatGPT verifies the patch against the actual repository, applies justified changes on a feature branch, and checks GitHub Actions.
6. Keep the PR unmerged until the owner reviews and approves it.

## Can the free DeepSeek Android app connect to Veyra?

The official DeepSeek Android app is free and its published features include synced chat history, web search, Deep-Think mode, file upload, and text extraction ([official app announcement](https://www.deepseek.com/en/news/deepseek-app/)). Those are useful for reviewing information that you manually share with it.

However, the consumer Android app's published feature set does not include custom MCP servers, GitHub connectors, or access to your ChatGPT-connected Spotify, Make, Supabase, Dropbox, GitHub, Floot, Lovable, Replit, Vercel, or Cloudflare accounts. Treat its **direct live connection to Veyra as 0%**. You can manually paste a handoff, upload selected project files, or share a report, but that is a one-way manual transfer, not an integration or live sync.

DeepSeek Harness is a separate desktop agent product. Its official download page lists macOS, Windows, and Linux desktop builds, while the consumer app is a separate Android download ([DeepSeek downloads](https://www.deepseek.com/en/download/)). Harness has a real MCP client and supports configured stdio and Streamable HTTP servers ([Harness MCP documentation](https://github.com/deepseek-ai/deepseek-harness/blob/master/docs/subsystems/mcp.md)), but that does not add MCP support to the ordinary Android app. The official download page does not offer an Android Harness build.

Do not install hypothetical packages such as `deepseek-harness` or `@deep-seek/harness`; they are not verified dependencies for this Node.js MCP server. Also do not create a DeepSeek API key as a workaround: the API is a separate developer service, not the free consumer-app entitlement, and its Responses API documents function tools while ignoring built-in `mcp` tool types ([API tool compatibility](https://api-docs.deepseek.com/guides/responses_api/)).

## GitHub Mobile and Copilot MCP: current research

GitHub's official documentation confirms a mobile cloud-agent workflow: in GitHub Mobile, open **New Session**, choose the Veyra repository and branch, and start a cloud session. Cloud sandbox sessions run on GitHub's infrastructure, not on the phone, and can be resumed across mobile and web.

The current GitHub Mobile how-to says Copilot in the cloud is enabled by default for all Copilot plans. An older October 28 launch announcement described the launch as paid-plan availability; for current eligibility, prefer the live how-to, while recognizing that repository exclusions and organization policy can still disable access. Check whether **New Session** appears in the installed app.

Important environment distinction:
- **Cloud sandbox:** mobile-continuable; supports repository-level and personal MCP servers and GitHub-verified connectors. It does not run GitHub Actions setup steps. GitHub's repository MCP configuration does support a local/stdio command, so a startup wrapper can install dependencies before launching this server. A candidate bootstrap configuration is documented in `integrations/adultembed-mcp/README.md`; it assumes the MCP process starts inside the repository checkout and Node.js 24+ is available. That command has not yet been runtime-tested.
- **GitHub Actions-based session:** supports repository-level MCP settings and the included setup workflow that installs Node 24 dependencies. GitHub's environment comparison says Actions-based sessions are only available on the GitHub website, so this is not the best mobile-continuity route.

Repository MCP settings require administrator access and configured tools may be called autonomously. Keep the six-tool read-only allowlist. No settings have been changed. This is a promising mobile path, not a verified connection yet. It is optional; ChatGPT's connected GitHub tools remain available for continuing Veyra without a computer.

### Personal MCP alternative

GitHub also documents user-specific **personal MCP servers** at `github.com/copilot` → **Customize** → **Add** → **MCP server**. They are available in every cloud sandbox session and do not require changing the Veyra repository's shared MCP settings. GitHub-verified connectors should be preferred when one already covers the required service.

Personal MCP authentication is key-based, not OAuth. Any personal secret must be named with the `COPILOT_MCP_` prefix and referenced by the configuration. Custom HTTP/SSE servers cannot use query parameters in their URL; use request headers instead. Personal MCP servers are automatically present in every cloud session and cannot currently be switched on/off per individual session.

Important correction from GitHub's current documentation: a personal MCP server can be configured with a URL **or a startup command**, so local/stdio launch is supported and a remote HTTP endpoint is not automatically necessary. The AdultEmbed wrapper uses anonymous read-only GET requests, so no API secret is required for its current catalogue tools. But the package is repo-local, Node.js 24+ is required, and personal servers are enabled in every cloud session. GitHub does not document a guaranteed Veyra checkout path for the startup command. Treat this as a promising route only after the command is guarded to run inside the Veyra checkout and a real session verifies startup, all six tools, and one read-only call. Do not deploy a remote service or create secrets just for this stdio server. Official guide: [GitHub MCP concepts](https://docs.github.com/en/copilot/concepts/customizations/mcp).

## Safety boundaries

- Keep the AdultEmbed server read-only. It returns catalogue metadata and provider embed fields; it does not download, proxy, rehost, or modify media.
- Do not expose a local stdio server to the public internet without a separately designed authenticated transport.
- Never paste GitHub tokens, Supabase keys, Spotify tokens, cookies, or other secrets into Piwi, DeepSeek, issue comments, or source files.
- Keep Listening Atlas private and separate from Veyra production data.
- Do not change production databases, Make scenarios, Spotify account data, deployments, or credentials as part of this setup.
- Do not merge or deploy without explicit owner approval.

## Verification status

Owner-provided Android Termux output on 31 December 2026 confirmed anonymous search, video details, status, and related-video requests. The related request for video ID `7261403` with `limit=2` returned HTTP 200 and two JSON records. This confirms the live route used by the MCP wrapper.

A regression test checks that the wrapper constructs `/api/v1/videos/7261403/related?limit=2` correctly. GitHub Actions verification is complete for the implementation commit `7750fc13ff0425241ce51ee4b41fd8a735dfea1f`: push run **#65** and pull-request run **#66** both completed successfully. Both runs passed dependency installation, all 5 tests, and `node --check src/index.js`; all substantive workflow steps were independently rechecked.

No further phone-side API request is needed for this related-route check. An MCP host connection and end-to-end Piwi connection remain unverified. Continue repository work from Android through ChatGPT's connected GitHub tools; no computer is required.
