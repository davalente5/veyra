# Connect Veyra to Google Antigravity

This is the recommended Gemini-family agent setup for Veyra as of 2026-12-29.

## Important product change

For individual free and Google AI Pro/Ultra accounts, Google's Gemini CLI stopped serving requests on 2026-06-18. Google directs those users to **Antigravity CLI**. Gemini CLI remains supported for qualifying enterprise Code Assist and paid API/Vertex users. Use Antigravity CLI unless you have one of those supported Gemini CLI entitlements.

Official references:
- https://developers.googleblog.com/an-important-update-transitioning-gemini-cli-to-antigravity-cli/
- https://antigravity.google/docs/mcp/
- https://antigravity.google/docs/cli/gcli-migration/

## What Veyra already exposes

The deployed Veyra MCP service is active and speaks MCP over Streamable HTTP:

- Endpoint: `https://vtgulubfqowbbsafpigh.supabase.co/functions/v1/veyra-mcp`
- Health check: append `/health`
- Authentication: send the Veyra MCP API key in the `Authorization: Bearer <key>` HTTP header. This was verified by Antigravity's live connection test on 2026-12-30.
- The server exposes allowlisted Veyra tools for health, listening history, analytics, playlists/snapshots, import/sync status, project map, and durable task queue operations.

The server does **not** expose arbitrary SQL, raw listening-history export, credential management, Make scenario mutation, or production deployment. Connect other services separately only when needed.

## Bring over an existing Claude Code setup

If Claude Code was configured on the same computer, Antigravity can import its MCP servers, skills, slash commands, custom subagents and `CLAUDE.md` instructions. In the Antigravity App, use the built-in **Bring over my setup from other Agentic Developer Tools** / Claude Code import flow. Google's migration is designed to be reversible and leaves the original Claude configuration in place.

This imports local Claude Code configuration only. It does not transfer a Claude web conversation, a Claude artifact, or credentials that were never saved in the local Claude Code setup.

Official guide: https://antigravity.google/docs/migration/claude-code/

## Connect from Antigravity App (easiest)

1. Install and open Antigravity: https://antigravity.google/
2. Sign in with the Google account you want to use.
3. Open **Plugins → Installed → MCP Servers**. If MCP Servers is hidden, switch **Settings → General → Interface Layout** to **Software Engineering**.
4. Choose **Add MCP Server (+) → + Custom**.
5. Server URL:
   `https://vtgulubfqowbbsafpigh.supabase.co/functions/v1/veyra-mcp`
6. Name it `veyra`.
7. Add an extra HTTP header:
   - Name: `Authorization`
   - Value: `Bearer ` followed by your Veyra MCP API key
8. Save, then confirm the server shows connected and its tools are available.

Never paste the API key into a chat, issue, pull request, source file, or shared screenshot. If you cannot locate the existing plaintext key, do not try to recover it from the database: Veyra stores only hashes. Ask the Veyra maintainer to provision a fresh key through a secure one-time delivery path.

## Connect from Antigravity CLI

Install Antigravity CLI using Google's official installation instructions: https://antigravity.google/docs/cli/

The global MCP configuration file is:

`~/.gemini/config/mcp_config.json`

Add this entry, preserving any existing `mcpServers` entries:

```json
{
  "mcpServers": {
    "veyra": {
      "serverUrl": "https://vtgulubfqowbbsafpigh.supabase.co/functions/v1/veyra-mcp",
      "headers": {
        "Authorization": "Bearer PASTE_YOUR_VEYRA_MCP_KEY_HERE"
      },
      "timeoutSeconds": 600
    }
  }
}
```

Keep this file on your own device only. Do not commit it. Restrict its file permissions where your operating system supports that.

Start Antigravity CLI, run `/mcp`, and verify that `veyra` is connected. Then ask it to call the Veyra health tool and project-map tool. A successful connection should return live counts and the tool list.

## Connect GitHub separately

The Veyra MCP endpoint does not grant GitHub repository access. In Antigravity, use the official GitHub MCP server/plugin from the Antigravity Marketplace if available. Otherwise follow the official GitHub MCP server setup and create a fine-grained token limited to the `davalente5/veyra` repository and only the permissions needed for the task. Prefer read-only first; enable contents/pull-request write access only if you want the agent to create branches and draft PRs. Never grant organization-wide access unnecessarily.

Official server: https://github.com/github/github-mcp-server

## Connect Make safely

Make provides two MCP options. Prefer a **Make MCP Toolbox**, not the unrestricted Make MCP server:

- The full Make MCP server can expose scenario execution and management tools across the account.
- A toolbox exposes only the scenarios you deliberately add, supports separate keys, and lets you mark each tool read-only or read-write.

To set it up:

1. In Make, open **MCP Toolboxes** and choose **Create toolbox**.
2. Give it a Veyra-specific name, such as `Veyra Agent Tools`.
3. Add only the on-demand scenarios you intentionally want the agent to run. Only active on-demand scenarios with declared inputs/outputs can be added.
4. Keep the live hourly Spotify capture scenario out of the toolbox. It is a polling scenario and should continue running independently.
5. Treat the existing Spotify Gap Backfill scenario as **read-write**, because it inserts listening events into the production archive. Do not expose it until you are comfortable authorizing the agent to run that workflow.
6. Mark a scenario **read-only** only if it truly performs no writes. Do not mislabel a write-capable scenario.
7. Create a dedicated toolbox API key, store it securely, and connect the toolbox to Antigravity as a remote MCP server using its generated URL and `Authorization: Bearer <toolbox-key>` header. Use Streamable HTTP/stateless transport where the client asks for a transport path.

Make's toolbox scenarios have a 40-second execution limit. Do not use them for long-running backfills.

Official guide: https://help.make.com/mcp-toolboxes

## Connect Supabase separately only if needed

Veyra's custom MCP is the safer starting point for Veyra work. It already exposes a limited, purpose-built interface. Do not give a second agent the Supabase service-role key.

If direct Supabase project administration is genuinely needed, use the official Supabase MCP OAuth flow from the Antigravity Marketplace or Supabase's official MCP documentation. Grant only the project and scopes required. Do not disable RLS or expose private tables to make the integration work.

Official docs: https://supabase.com/docs/guides/getting-started/mcp

## Make, Dropbox, Spotify, Floot, Lovable, Vercel and Replit

ChatGPT's existing app connections do not automatically transfer to Google Antigravity. Each external service needs its own supported Antigravity Marketplace plugin, official MCP server, or explicitly scoped API connection and authorization.

Connect services incrementally, not all at once:
1. Veyra MCP first.
2. GitHub read access.
3. Dropbox read access for project handoff/archive files if needed.
4. Make read access to inspect scenarios and operations.
5. Spotify only through an authorized integration with the minimum required scopes.
6. Supabase direct administration only if the limited Veyra MCP cannot perform the needed read.
7. Floot/Lovable/Vercel/Replit only when a concrete project task requires them.

Do not paste any API tokens, refresh tokens, service-role keys, passwords, or OAuth secrets into this repository or into an AI chat.

## First verification prompt

After connecting Veyra, paste this into Antigravity:

> You are continuing the existing Veyra project, not starting a new one. Read GEMINI.md and docs/GEMINI_SETUP.md. Connect to the configured Veyra MCP server, call its health and project-map tools, list the durable task queue, and inspect the current GitHub pull requests. Do not deploy, publish, change production Make schedules, change credentials, delete data, spend money, merge PRs, or alter security settings. Report verified facts, identify the next highest-value reversible task, and save a durable checkpoint before any long operation. Preserve unknown listening durations as null and distinguish playback observations from confirmed completed streams.

## Antigravity Web credential-card workaround

Some Antigravity Web / Remote Agents environments may not expose the native **Add MCP Server** flow or allow custom HTTP headers in a native MCP registration. If your Web interface instead offers a secure credential card that injects a saved secret into outbound HTTPS requests, you can use it as a limited workaround:

1. In the secure credential card, set the environment-variable name to `VEYRA_MCP_API_KEY`.
2. Paste the existing active Veyra MCP key into the secret-value field. Do this only inside the secure credential UI, never in a chat prompt.
3. Restrict the credential to the Veyra Supabase hostname `vtgulubfqowbbsafpigh.supabase.co` if the card offers destination restrictions.
4. Ensure the actual MCP HTTP request sends the secret as `Authorization: Bearer <key>`. The environment-variable name by itself does not authenticate a request; the header must be present on the request to:
   `https://vtgulubfqowbbsafpigh.supabase.co/functions/v1/veyra-mcp`
5. Ask the Web agent to make a minimal health/tool-list request and report the HTTP status and available MCP tools. Do not ask it to print, echo, log, or reveal the credential.

**Important:** Saving a credential card is not proof that an MCP server has been registered or connected. A successful authenticated MCP handshake and tool listing are the verification. If the Web environment cannot attach the `Authorization: Bearer` header to MCP requests, stop there and use the native Antigravity App or CLI configuration above instead. Do not send the key in a normal prompt, URL, query string, or request body.

The existing key labelled `Claude Web MCP v5` can technically authenticate another client while it remains active. Reusing it means Claude and Antigravity share one key record, so their use cannot be distinguished in Veyra's key audit metadata. A separately labelled Antigravity key is preferable for long-term separation, but is not required for this initial connection.


## Connect Spotify to Antigravity through the existing Make account

The ChatGPT Spotify connection does not transfer to Antigravity. The Veyra MCP server also does not expose direct Spotify account controls. The existing Make account already has a healthy Spotify OAuth connection used by the Veyra capture scenarios, so the preferred next step is a **restricted Make MCP Toolbox** rather than giving Antigravity a raw Spotify refresh token.

Current verified Make state (2026-12-30):
- Spotify connection: healthy.
- Supabase connection: healthy.
- `FlowForge | Live Spotify Capture` (7632594): active hourly polling scenario. Keep it out of any agent toolbox.
- `FlowForge | Spotify Gap Backfill` (7635142): active on-demand scenario, but it writes listening events to production. Do not expose it to an agent until explicitly approved.
- No Make MCP Toolbox currently exists.

Recommended setup:
1. In Make, open the existing team `My Team` and go to **MCP Toolboxes**.
2. Create a toolbox named `Veyra Agent Tools`.
3. Do not add the live capture or gap-backfill scenario.
4. First create narrow, on-demand Spotify wrapper scenarios with declared inputs and outputs. Start with read-only actions: current playback, available devices, queue, recently played, playlist library, playlist contents, and catalog search.
5. Add playback and playlist write actions only as separate, clearly labelled tools after read-only validation. Before any playlist edit, call Veyra's before-edit snapshot workflow and verify that the snapshot completed.
6. Do not expose a generic arbitrary-URL Spotify API shell with unrestricted methods. Use endpoint-specific wrappers and validate playlist IDs, track URIs, paging, and allowed methods.
7. Add only the approved scenarios to the toolbox, mark each read/write correctly, create a dedicated toolbox API key, and connect the toolbox to Antigravity as a remote Streamable HTTP MCP server using the generated URL and `Authorization: Bearer <toolbox-key>` header.
8. In Antigravity, keep tool permissions in Ask mode initially. Do not set a global `mcp(*)` full-access rule.

If Make's toolbox feature is unavailable for this organization, use a dedicated Spotify MCP server with Spotify OAuth Authorization Code with PKCE. Do not put Spotify client secrets or refresh tokens in prompts, GitHub, or browser-visible code.

Spotify scopes should be the minimum needed for the chosen tools. For the desired read and control workflow, likely scopes include:
- Read playback: `user-read-playback-state`, `user-read-currently-playing`
- Control playback: `user-modify-playback-state`
- Read listening history: `user-read-recently-played`
- Read playlists: `playlist-read-private`, `playlist-read-collaborative`
- Edit playlists: `playlist-modify-private`, `playlist-modify-public`
- Optional library and top-list analytics: `user-library-read`, `user-library-modify`, `user-top-read`

Do not request email/profile scopes unless a concrete feature needs them. Spotify's Authorization Code with PKCE flow is designed for browser, desktop, and mobile clients that cannot safely hold a client secret. See:
- https://developer.spotify.com/documentation/web-api/concepts/authorization
- https://developer.spotify.com/documentation/web-api/concepts/authorization-code-pkce
- https://developer.spotify.com/documentation/web-api/concepts/scopes

## Connect stats.fm as a separate read-only data source

stats.fm is not the same service as Spotify and its profile data is not automatically part of Veyra. The known public profile is:
- Username: `demavid`
- Profile: https://stats.fm/demavid

Use stats.fm's public API only for profile/stream data that the account's privacy settings make public. No stats.fm password, Spotify token, or private session cookie should be supplied to an agent. The stats.fm API documents user profile and stream endpoints at https://prod-api-k8s.stats.fm/swagger/.

Ask the agent to:
1. Resolve the public profile for `demavid` and verify the returned profile identity before reading streams.
2. Retrieve the profile's lifetime totals and the stream pages around the Extended Streaming History export boundary (2026-12-27 23:13:14 UTC).
3. Compare records by stable track identity and timestamps, not only lifetime totals.
4. Explain the 3,696-event difference previously observed between stats.fm and Veyra's over-30-second count. Separate definition/filter differences from missing events.
5. Treat stats.fm duration values as a separate metric unless their provenance is proven. Never copy inferred timestamp gaps into Veyra's `ms_played`.
6. Record rate limits, pagination, privacy restrictions, and any API route that fails. Do not scrape private account data or bypass access controls.

## Other Veyra service connections

Connect only services that add a concrete capability:
- **GitHub:** repository-scoped access to `davalente5/veyra`; read first, then branch/PR write permissions if needed. Never grant unrelated repositories or organization-wide access.
- **Dropbox:** read access to `/Veyra` for the canonical archive and project files. Do not allow deletion, overwrite, or sharing by default.
- **Supabase:** keep Veyra MCP as the primary agent interface. Direct Supabase MCP is optional and should be project-scoped; never give agents a service-role key.
- **Floot:** connect only for the existing unpublished Veyra dashboard project and only when a concrete task requires it. Keep it unpublished until authentication and real-data tests pass.
- **Vercel / Replit / Lovable:** do not create duplicate deployments or databases. Connect only when a deliberate source/deployment path is selected. Preserve the existing Supabase project.

Antigravity's official MCP guide supports custom remote Streamable HTTP servers and custom `Authorization: Bearer` headers. Keep the agent's per-tool approval prompts enabled for write operations:
https://antigravity.google/docs/mcp/

## Troubleshooting

- `401 Unauthorized`: the API key is missing, incorrect, revoked, or sent under the wrong header. Use `Authorization: Bearer <key>`. Antigravity's live test on 2026-12-30 found `x-api-key` returned HTTP 401 while `Authorization: Bearer` returned HTTP 200.
- No tools listed: verify the exact endpoint, Streamable HTTP transport, and that the health endpoint returns the Veyra service status.
- Do not share the key in chat to troubleshoot. Rotate/provision it through a secure channel instead.
