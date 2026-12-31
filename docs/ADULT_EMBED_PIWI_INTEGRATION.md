# AdultEmbed integration research: Piwi, Veyra and Listening Atlas

**Research date:** 31 December 2026  
**Status:** First-party documentation verified; anonymous AdultEmbed search, video-detail and status requests were successfully tested from the owner's Android Termux on 31 December 2026. No Piwi connection, production integration, browser CORS test or playback test has been verified.

## Executive decision

AdultEmbed documents a free, anonymous REST API and iframe player. Piwi's free web workspace is a separate agent experience. Its separately published API explicitly supports OpenAI-compatible `tools` / `tool_calls`, but is pay-as-you-go and requires a minimum USD 5 top-up. This creates a technically plausible tool-calling route through the paid API, not a free route and not proof that the free web-chat UI supports arbitrary MCP servers or GitHub write access. Do not promise a direct Piwi ↔ AdultEmbed connection through the free chat.

For a zero-cost requirement, the simplest architecture is to have the website/application call AdultEmbed's public API directly. Piwi can help author or review the integration manually using a redacted API specification and sample JSON, but it is not required at runtime. Do not buy Piwi API credits or create an intermediary service merely to fetch AdultEmbed's public data.

## 1. AdultEmbed API: corrected endpoints

Official docs: https://adultembed.com/api/docs/  
Recommended versioned base: https://adultembed.com/api/v1/

| Operation | Versioned endpoint |
|---|---|
| Search | GET /api/v1/search |
| One video | GET /api/v1/videos/{video_id} |
| Related | GET /api/v1/videos/{video_id}/related |
| Trending | GET /api/v1/videos/trending |
| Random | GET /api/v1/videos/random |
| Multiple IDs | GET /api/v1/videos?ids=1,2 |
| Removed videos | GET /api/v1/videos/removed |
| Status | GET /api/v1/videos/{video_id}/status |
| Categories | GET /api/v1/categories |

Search supports query, orientation, content_type, tags, categories, performers, studios, duration limits, language, quality, sorting and pagination. The documented page size is up to 100. Search defaults to quality=complete, which is intended to return records with a clean title, duration, description and tags.

**Important correction:** the supplied proposal's GET /v1/watch/{id}, POST /v1/members and GET /v1/search?limit=5 are not the endpoint paths/parameter names documented in the current v1 reference. Use /api/v1/videos/{id}, not /v1/watch/{id}; use per_page, not limit.

The documentation also describes a separate classic API rooted at https://adultembed.com/api/:
- GET /api/database/browse/?page_size=10
- GET /api/videos/{id}/
- POST /api/videos/{id}/get-embed/
- GET /api/oembed/?url=...

Do not mix classic paths and field names with v1 paths. Pick one API family and use it consistently. For a new integration, prefer the documented v1 API.

## 2. Embedding

The v1 search response includes embed information (including embed.url and responsive iframe HTML in the documented examples). The classic API documents this permanent player URL pattern:

`https://adultembed.com/player/embed/{id}/`

Example:

```html
<iframe
  src="https://adultembed.com/player/embed/VIDEO_ID/"
  title="Video player"
  width="100%"
  height="360"
  frameborder="0"
  scrolling="no"
  allow="autoplay; fullscreen"
  allowfullscreen>
</iframe>
```

Use a real ID returned by the API. Treat titles, descriptions and all returned HTML as untrusted external data. Prefer constructing the iframe from the documented player URL and escaping text; do not blindly inject arbitrary HTML from an API response. If using signed embeds from the classic API, POST /api/videos/{id}/get-embed/ returns a domain-bound URL valid for two hours; request it when rendering and do not store it. The signed-embed endpoint is limited to 60 calls per IP per minute. Plain player URLs are permanent and are the simpler option.

The player displays AdultEmbed's own ads. Its terms prohibit covering, overlaying, hiding, cropping or blocking the player or its ads, and prohibit adding pre-rolls or overlays inside it.

## 3. Authentication and cost

AdultEmbed's documentation says content/search/embed endpoints are anonymously accessible without a key. A free X-API-Key is optional for per-key statistics and is required for account features such as stats, channels and webhook deliveries. X-Site-URL is optional and helps attribute signed embeds to a site. The docs state no quota for ordinary endpoints; signed embed generation has the separate 60/IP/minute limit.

Do not create an AdultEmbed key just to read public catalogue data. Do not put any key or private credential in browser code, Git, a public prompt or a public report.

## 4. Piwi: what can and cannot be claimed

Piwi's public website describes a free web workspace with an agent, web search, file writing/packaging and an isolated code sandbox. Its API page documents an OpenAI-compatible API with standard `tools`, `tool_choice` and `tool_calls`, plus `role: tool` results. The API is raw model access, separately metered and pay-as-you-go; the published minimum top-up is USD 5. This is technically suitable for a custom tool loop if the owner chooses to pay and operate the relay, but it is not the free website agent and should not be purchased under the user's $0 preference.

Current verification distinguishes these capabilities:
- Piwi's paid API: OpenAI-compatible function/tool calling is explicitly documented.
- Piwi's free web-chat UI: no verified public documentation establishes a custom remote-MCP connection flow, arbitrary external REST connector, or authenticated GitHub push/PR connection.
- GitHub MCP: GitHub publishes a hosted remote MCP endpoint, but a client must support remote MCP and the user must authorize it. This does not establish Piwi free-chat compatibility.

Consequently, Piwi should be treated as a manual reviewer/helper unless the user can demonstrate a current first-party connector in their own account. Do not ask for or paste Piwi passwords, session cookies, API keys, or GitHub tokens into prompts.

## 5. Zero-cost integration architecture

Recommended flow:

1. Website frontend requests a small server-side endpoint owned by the site (or directly calls AdultEmbed if browser CORS is confirmed).
2. That endpoint calls AdultEmbed's public search endpoint, with bounded query and page-size parameters.
3. The application validates the response shape and stores only the metadata it actually needs.
4. The UI renders title/thumbnail as escaped text/image and loads the player iframe only after a visitor explicitly opens a video.
5. A periodic sync, if ever needed, consumes the documented changelog and unpublishes removed/unavailable IDs. It must not repeatedly crawl the whole catalogue.

A direct browser fetch may be possible because AdultEmbed advertises CORS, but verify CORS from the actual deployment origin before choosing it. A server-side proxy avoids exposing implementation details and gives the application control over caching, validation and age gating. Do not introduce a paid Piwi API hop.

Minimal request examples:

```bash
# Versioned API search
curl -sG 'https://adultembed.com/api/v1/search' \
  --data-urlencode 'query=YOUR_SEARCH_TERM' \
  --data-urlencode 'per_page=5'

# Fetch a known video
curl -s 'https://adultembed.com/api/v1/videos/VIDEO_ID'
```

The exact response fields should be checked against a real response before writing a parser. Do not assume an empty query or a limit parameter is valid.

## 6. Veyra and Listening Atlas boundaries

Do not add AdultEmbed records to Spotify listening_events, listen_history, playlist snapshots or any other listening-history table. These are different domains and must not be conflated with plays of Spotify tracks.

Do not modify Veyra production tables, Supabase schema, credentials, Make scenarios, scheduled workers or deployment as part of this research. If a future product requirement exists, keep the adult-video catalogue in a separately scoped feature/database or a separate project with its own access controls.

Listening Atlas remains separate from Veyra. Do not expose its private repository or reuse Veyra production credentials. A public research document in Veyra is not permission to publish private Atlas data.

## 7. Safety, compliance and reliability

AdultEmbed's terms (last updated 3 December 2026) require users to be at least 18 and of legal age where they live; prohibit showing content to minors; and place responsibility for local publishing law and age-verification requirements on the site operator. Add a clear 18+ notice and appropriate age controls before any public launch, and obtain jurisdiction-specific legal review. A checkbox alone may not satisfy local age-verification law.

The terms say the original sources host/stream the videos, not AdultEmbed; videos can disappear; removals are reported through the changelog; and the service is provided as-is without an availability guarantee. The terms also state that performers were adults at production, but the integrator should still maintain reporting/takedown handling and remove records that become unavailable.

Never assume an embed grants rights to download, rehost, redistribute or alter the underlying video. Use only the provider's permitted player and comply with its terms and applicable copyright law.

## 8. Verification status and next actions

Verified from published first-party documentation:
- AdultEmbed v1 endpoint names and query parameters.
- Classic API endpoint family and permanent iframe pattern.
- Anonymous access claims, optional API key scope, caching and signed-embed rate limit.
- Piwi's separately priced API and advertised free web workspace.
- AdultEmbed's age, player-ad and takedown terms.

### Live verification performed from Android Termux (owner-provided terminal output, 31 December 2026)

The owner installed curl 8.24.0 and ran anonymous GET requests from their Android device. The pasted terminal output establishes:

- `GET /api/v1/search?per_page=1`: HTTP/2 200; JSON contained pagination (`page`, `per_page`, `total`, `pages`, `next_page`), result metadata and an `embed` object with `url`, `iframe` and `responsive_iframe` fields. One observed result ID was 7261403.
- `GET /api/v1/videos/7261403`: HTTP 200; returned structured video metadata and the embed object.
- `GET /api/v1/videos/7261403/status`: HTTP 200; response was `{"id":7261403,"active":true,"complete":true,"removed_at":null}`.
- `GET /api/v1/videos/7261403/related?limit=2`: owner-provided Android Termux output returned HTTP 200 with two JSON records. This verifies the related-video route and `limit` parameter from that phone.

These are owner-reported live tests, not tests executed by GitHub Actions or independently repeated from this environment. They prove API reachability and JSON responses from that phone at that time, not browser CORS, iframe playback, continued availability, licensing rights, or Piwi connectivity.

Still not verified:
- Browser CORS from a real Veyra/Atlas deployment origin.
- A custom MCP or GitHub connector in the user's Piwi free-chat account.
- Any end-to-end Piwi tool call, public deployment or actual player playback.
- Runtime startup and MCP handshake in a supported host, including the six-tool listing and one successful read-only catalogue call.

Next safe validation step: run the existing read-only stdio MCP server in a supported GitHub Copilot cloud sandbox or personal-MCP host, then verify dependency startup, the MCP handshake, all six advertised tools, and one small read-only catalogue call. Keep it separate from Spotify listening data and Veyra's production schema. Do not deploy a remote endpoint or spend on Piwi's API merely to bypass an unverified host connection. Do not deploy or publish adult content until jurisdictional compliance and age controls are confirmed.

## First-party references

- https://adultembed.com/api/docs/
- https://adultembed.com/api/v1/
- https://adultembed.com/terms/
- https://piwiai.com/
- https://piwiai.com/api


## 9. Piwi API tool-calling example and cost boundary

The official Piwi API page documents `POST https://api.piwiai.com/v1/chat/completions` with a Bearer API key, OpenAI-compatible `tools` definitions, `tool_calls` in assistant responses, and tool-result messages using `role: "tool"` plus `tool_call_id`. The page currently lists Piwi Sibyl 3.5 and Piwi Nova 3.5, token-based billing, and a minimum USD 5 crypto top-up. A custom client could implement the usual loop: send tool schemas, receive a tool call, execute the local AdultEmbed wrapper, append the tool result, and send the conversation back to Piwi. This is a paid API integration and is not the same as attaching an MCP server to the free Piwi website. No Piwi key was requested, created or used.

Official live references checked 31 December 2026:
- https://piwiai.com/api
- https://adultembed.com/api/v1/
- https://adultembed.com/api/docs/
