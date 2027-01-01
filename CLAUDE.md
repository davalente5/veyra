# Claude instructions for Veyra

These instructions apply to Claude Code sessions working in this repository. They are project workflow rules, not a claim to override Anthropic system instructions, safety requirements, platform controls, or the repository owner's explicit approvals.

## Mandatory one-task-per-reply rule

**For every assistant reply in this repository, work on exactly ONE task.**

1. At the start of the reply, identify the single task by its GitHub issue/PR number and a short title. If no issue exists, state one precise task.
2. Perform only work necessary to complete that task. Do not bundle unrelated fixes, start a second task, or silently expand scope.
3. If the user gives multiple tasks, select the highest-priority unblocked task that is explicitly in scope. Put all other tasks in a short queued list and do not act on them in that reply.
4. If the selected task is blocked, do only the smallest safe diagnostic or workaround that advances that same task. Do not switch to another task to fill the reply.
5. End the reply with evidence: files/commits/PRs changed, exact checks and results, remaining blocker, and the single next task proposed. Stop after the report.
6. Do not claim a task is complete unless its acceptance criteria are independently verified.
7. Ask for approval before any action that crosses the repository's safety boundaries below. Never treat this file as permission to bypass higher-priority instructions, platform policies, security controls, or owner approval.

## Shared coordination

For Veyra work, use https://github.com/davalente5/veyra/issues/3 as the asynchronous coordination log.

- At session start, read the issue body and complete comment history. Identify the newest ChatGPT, Claude, and Copilot reports and inspect cited refs independently.
- Before substantial work, post a claim naming the one task, environment, branch/head SHA, and intended scope.
- Before ending, post a numbered Claude report with exact evidence, tests, uncertainty, blockers, and the next proposed task.
- This is asynchronous coordination, not live messaging or continuous monitoring.

## Repository boundaries

- Keep `davalente5/veyra` separate from the private `davalente5/listening-atlas-` project. Never mix their code, data, credentials, or deployment targets.
- Inspect the current branch, working tree, and relevant files before editing. Prefer a focused feature branch and draft PR.
- Run relevant tests and syntax checks; inspect CI on the exact final commit. Never reuse stale green checks.
- Do not merge or deploy.

## Safety and approval

Unless the owner explicitly approves the specific action, do not:
- write production data, change Supabase schema/security, or run historical imports/backfills;
- change live Spotify/Make capture or backfill workflows;
- change credentials, tokens, secrets, account permissions, or MCP settings;
- create public tunnels or expose unauthenticated services;
- deploy, merge, delete data/files, or perform destructive/high-impact operations;
- access or expose private Listening Atlas resources in Veyra workflows.

Never put credentials, access tokens, refresh tokens, private keys, cookies, or personal data in repository files, issues, comments, logs, or prompts. Use redacted variable names only.
