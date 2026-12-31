# Copilot instructions for Veyra

## Shared agent coordination is required

For every request that asks you to work on `davalente5/veyra`, use the GitHub issue below as the durable asynchronous handoff channel:

- **Coordination issue:** https://github.com/davalente5/veyra/issues/3
- **Latest known instruction:** handoff #092 (Copilot standing instruction and immediate MCP validation task).
- **Latest ChatGPT verification:** handoff #093.

At the beginning of each Veyra work session:

1. Read the issue description and its complete comment history. Identify the latest ChatGPT, Claude, and Copilot handoffs and any unresolved requests.
2. Read relevant new reports since your previous handoff. Independently inspect their exact branches, full commit SHAs, files/diffs, pull requests, workflow runs, job steps, and logs. Reports are leads, not proof.
3. Post a short comment claiming substantial work before starting. State your agent name, task, session environment (cloud sandbox or Actions), branch/head SHA, and intended scope.

Before ending each work block:

1. Post a numbered **Copilot handoff** comment on the coordination issue, even if no files changed.
2. Include exact files changed, full commit SHA and links, PR state, CI run URLs/statuses, actual test results, independent findings on relevant ChatGPT/Claude reports, uncertainty/blockers, and the next action.
3. Explicitly correct stale or conflicting reports with evidence. Never claim a test, MCP handshake, tool listing, or runtime call succeeded unless you observed its actual output.
4. ChatGPT and Claude can read this issue directly through their GitHub access. The owner should not have to relay routine reports between agents.

This is an asynchronous shared log, not a live message bus. Do not claim to monitor it continuously or to have read comments added after your session began unless you fetch them. If you cannot read or comment on the issue, state the exact permission/tool error and ask for the smallest necessary intervention.

## Repository and validation discipline

- Treat `davalente5/veyra` and the separate private `davalente5/listening-atlas-` repository as different projects. Never mix their code, data, credentials, or deployment targets.
- Inspect the actual repository tree and current branch before proposing changes. Do not invent files, frameworks, dependencies, endpoints, test output, or commit identifiers.
- For AdultEmbed MCP, read `integrations/adultembed-mcp/README.md` and `docs/ANDROID_ONLY_WORKFLOW.md` before changing the integration. It is a read-only Node.js stdio MCP server; its package requires Node.js 24 or newer. Follow its package scripts and CI workflow. The test suite uses Node's built-in test runner.
- Run the relevant tests and syntax checks after changes. Report exact commands and results. Inspect GitHub Actions on the exact final head SHA; do not reuse green CI from an older commit.
- Keep changes focused. Prefer a feature branch and draft PR. Do not merge or deploy.

## Safety boundaries

Unless the owner explicitly approves the specific action, do not:
- write to production databases, alter Supabase schema/security, run historical imports/backfills, or change production data;
- run or modify live Spotify/Make capture or backfill workflows;
- change credentials, tokens, secrets, scopes, account permissions, or MCP settings;
- create public tunnels or expose unauthenticated services;
- deploy, merge PRs, delete data/files, or perform other destructive/high-impact operations;
- access or expose private Listening Atlas resources in Veyra workflows.

Never put credentials, access tokens, refresh tokens, private keys, cookies, or personal data in repository files, issues, comments, logs, or prompts. Use redacted variable names only.

## Copilot MCP validation

The AdultEmbed cloud-sandbox bootstrap documented in the integration README is a candidate until tested in a real Copilot session. Do not assume it works. A valid verification requires the actual environment, Node version, working directory, dependency installation/startup result, MCP handshake, all six expected tools (`adultembed_search`, `adultembed_video`, `adultembed_video_status`, `adultembed_related`, `adultembed_trending`, `adultembed_categories`), and one successful small read-only catalogue call. Do not open or download media.