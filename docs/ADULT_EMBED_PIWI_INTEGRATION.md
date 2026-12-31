# AdultEmbed integration research: Piwi, Veyra and Listening Atlas

**Research date:** 31 December 2026  
**Status:** Documentation verified; no live API response or production integration has been verified.

## Executive decision

AdultEmbed documents a free, anonymous REST API and iframe player. Piwi's free web workspace is described as a separate agent experience with web search, file-writing and sandbox tools; its published API is separately pay-as-you-go. We found no public documentation establishing that Piwi's free web chat can attach an arbitrary third-party MCP server, call an arbitrary REST API on demand, or push to this GitHub repository. Therefore, do not promise a direct Piwi ↔ AdultEmbed connection.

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

Piwi's public website describes a free web workspace with an agent, web search, file writing/packaging and an isolated code sandbox. Its public API page separately documents an OpenAI-compatible API using a paid, pay-as-you-go balance. That API is raw model access, not the same thing as the website agent.

No verified public Piwi documentation found in this research establishes:
- a free-web-chat custom MCP-server connection flow;
- a supported arbitrary external REST connector in the free chat UI;
- an authenticated GitHub push/PR connection from the free chat UI.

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

Not yet verified:
- A live anonymous API response from this execution environment.
- Browser CORS from a real Veyra/Atlas deployment origin.
- A custom MCP or GitHub connector in the user's Piwi free-chat account.
- Any actual integration, database write, deployment or playback test.

Next safe step: perform a one-record live GET against /api/v1/search?per_page=1 from a neutral test client, inspect the returned JSON keys, then build a read-only proof of concept outside Veyra's production schema. Keep it local or on a disposable preview, and do not deploy or publish adult content until jurisdictional compliance and age controls are confirmed.

## First-party references

- https://adultembed.com/api/docs/
- https://adultembed.com/api/v1/
- https://adultembed.com/terms/
- https://piwiai.com/
- https://piwiai.com/api
