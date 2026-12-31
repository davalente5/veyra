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

## Can DeepSeek connect on Android?

DeepSeek's ordinary chat website does not provide a verified custom MCP configuration flow. DeepSeek Harness has MCP support, but its official documentation does not establish Android/Termux as a supported installation environment. Do not install hypothetical packages such as `deepseek-harness` or `@deep-seek/harness`; they are not verified dependencies for this Node.js MCP server.

## Optional GitHub Mobile route

GitHub documents a cloud-based Copilot workflow that can be started and reviewed on GitHub Mobile, without running the agent on the phone. The newer Copilot cloud experience requires a paid Copilot plan. Repository-level MCP settings also require repository administrator access and must be configured deliberately. This is optional, not a prerequisite for continuing Veyra through ChatGPT's connected GitHub tools.

## Safety boundaries

- Keep the AdultEmbed server read-only. It returns catalogue metadata and provider embed fields; it does not download, proxy, rehost, or modify media.
- Do not expose a local stdio server to the public internet without a separately designed authenticated transport.
- Never paste GitHub tokens, Supabase keys, Spotify tokens, cookies, or other secrets into Piwi, DeepSeek, issue comments, or source files.
- Keep Listening Atlas private and separate from Veyra production data.
- Do not change production databases, Make scenarios, Spotify account data, deployments, or credentials as part of this setup.
- Do not merge or deploy without explicit owner approval.

## Verification status

The Veyra repository's GitHub Actions checks for commit `0f23fb8a076e0c39bd9bfbcd3aee408e66767055` completed successfully for both push and pull-request events (runs #32 and #33). Each run completed dependency installation, `npm test`, and `node --check src/index.js`.

This confirms the repository CI checks, not a fresh run on the owner's Android phone. The phone-side commands above still need to be run in Termux if local verification is wanted.
