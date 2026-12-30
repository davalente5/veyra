import "jsr:@supabase/functions-js/edge-runtime.d.ts";
const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization,content-type,x-api-key,mcp-session-id,mcp-protocol-version",
  "Access-Control-Allow-Methods": "POST,GET,OPTIONS",
  "Content-Type": "application/json; charset=utf-8",
};
function json(data: unknown, status = 200, extra: Record<string,string> = {}) {
  return new Response(JSON.stringify(data), { status, headers: { ...cors, ...extra } });
}
function rpc(id: unknown, result: unknown) { return { jsonrpc: "2.0", id, result }; }
function rpcError(id: unknown, code: number, message: string) { return { jsonrpc: "2.0", id, error: { code, message } }; }
function config() {
  const url = Deno.env.get("SUPABASE_URL");
  const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !key) throw new Error("Server configuration incomplete.");
  return { url: url.replace(/\/$/, ""), key };
}
async function sha256(value: string) {
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(bytes), x => x.toString(16).padStart(2, "0")).join("");
}
async function authenticate(req: Request) {
  const c = config();
  const header = req.headers.get("authorization") ?? "";
  const token = header.toLowerCase().startsWith("bearer ") ? header.slice(7).trim() : (req.headers.get("x-api-key") ?? "").trim();
  if (!token || token.length < 40) return false;
  const hash = await sha256(token);
  const lookup = await fetch(c.url + "/rest/v1/veyra_mcp_api_keys?key_hash=eq." + encodeURIComponent(hash) + "&revoked_at=is.null&select=id&limit=1", {
    headers: { apikey: c.key, authorization: "Bearer " + c.key },
  });
  if (!lookup.ok) throw new Error("Credential verification failed.");
  const rows = await lookup.json();
  if (!Array.isArray(rows) || rows.length !== 1) return false;
  await fetch(c.url + "/rest/v1/veyra_mcp_api_keys?id=eq." + encodeURIComponent(rows[0].id), {
    method: "PATCH",
    headers: { apikey: c.key, authorization: "Bearer " + c.key, "Content-Type": "application/json", Prefer: "return=minimal" },
    body: JSON.stringify({ last_used_at: new Date().toISOString() }),
  });
  return true;
}
async function dbRequest(path: string, method = "GET") {
  const c = config();
  const response = await fetch(c.url + "/rest/v1/" + path, {
    method,
    headers: { apikey: c.key, authorization: "Bearer " + c.key, Accept: "application/json", Prefer: "count=exact" },
  });
  if (!response.ok) throw new Error("Database request failed (" + response.status + "): " + (await response.text()).slice(0, 400));
  if (method === "HEAD" || response.status === 204) {
    const value = response.headers.get("content-range");
    const total = value ? value.split("/").pop() : null;
    return { count: total && total !== "*" ? Number(total) : null };
  }
  return await response.json();
}
function boundedInt(value: unknown, fallback: number, min: number, max: number) {
  const n = Number(value ?? fallback);
  if (!Number.isInteger(n) || n < min || n > max) throw new Error("Value must be an integer from " + min + " to " + max + ".");
  return n;
}
function safeTerm(value: unknown, label: string) {
  const term = String(value ?? "").trim();
  if (!term) return "";
  if (term.length > 100 || !/^[\p{L}\p{N} _'’.-]+$/u.test(term)) throw new Error(label + " contains unsupported characters or is too long.");
  return term;
}
function isoDate(value: unknown, label: string) {
  if (value === undefined || value === null || value === "") return "";
  const s = String(value);
  if (!/^\d{4}-\d{2}-\d{2}(?:T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2}))?$/.test(s) || Number.isNaN(Date.parse(s))) {
    throw new Error(label + " must be an ISO date or timestamp.");
  }
  return s;
}
function queryPath(table: string, params: URLSearchParams) { return table + "?" + params.toString(); }
async function countTable(table: string, filters: Record<string,string> = {}) {
  const p = new URLSearchParams({ select: "*", limit: "1" });
  for (const [name, value] of Object.entries(filters)) p.set(name, value);
  const result = await dbRequest(queryPath(table, p), "HEAD");
  return result.count;
}
async function latestEvent(order: "asc" | "desc") {
  const p = new URLSearchParams({ select: "played_at,track_uri,track_name,artist_name,album_name,ms_played,source", order: "played_at." + order, limit: "1" });
  const rows = await dbRequest(queryPath("listening_events", p));
  return rows[0] ?? null;
}
async function veyraHealth() {
  const values = await Promise.all([
    countTable("listening_events"), countTable("veyra_playlist_registry"),
    countTable("veyra_playlist_snapshots"), countTable("veyra_playlist_snapshot_items"),
    latestEvent("desc"), latestEvent("asc"),
  ]);
  return {
    service: "Veyra", database: "connected",
    counts: { listening_events: values[0], playlist_registry: values[1], playlist_snapshots: values[2], playlist_snapshot_items: values[3] },
    newest_listening_event: values[4], oldest_listening_event: values[5],
    note: "Live database counts. Playback observations are not automatically confirmed completed streams.",
  };
}
async function historySummary() {
  const p = new URLSearchParams({ select: "*", order: "local_date.desc", limit: "14" });
  const values = await Promise.all([
    countTable("listening_events"),
    countTable("listening_events", { source: "eq.spotify_extended_history" }),
    countTable("listening_events", { source: "eq.spotify_recently_played" }),
    latestEvent("desc"), latestEvent("asc"),
    dbRequest(queryPath("v_flowforge_daily_stats", p)),
  ]);
  return {
    total_events: values[0], extended_history_events: values[1], recently_played_events: values[2],
    newest_event: values[3], oldest_event: values[4], latest_14_local_days: values[5],
    duration_note: "Null ms_played values remain unknown. Do not infer or manufacture listening durations.",
  };
}
async function searchHistory(a: Record<string, unknown>) {
  const limit = boundedInt(a.limit, 50, 1, 100), offset = boundedInt(a.offset, 0, 0, 100000);
  const from = isoDate(a.from, "from"), to = isoDate(a.to, "to");
  const track = safeTerm(a.track, "track"), artist = safeTerm(a.artist, "artist"), album = safeTerm(a.album, "album");
  const source = String(a.source ?? ""), order = a.order === "asc" ? "asc" : "desc";
  if (source && !["spotify_extended_history", "spotify_recently_played", "manual_import", "other"].includes(source)) throw new Error("Unsupported source filter.");
  if (from && to && Date.parse(from) >= Date.parse(to)) throw new Error("from must be earlier than to.");
  const p = new URLSearchParams({
    select: "id,event_key,played_at,track_uri,track_name,artist_name,album_name,ms_played,source,platform,reason_start,reason_end,shuffle,skipped,offline,private_session",
    order: "played_at." + order, limit: String(limit), offset: String(offset),
  });
  if (from && to) p.set("and", "(played_at.gte." + from + ",played_at.lt." + to + ")");
  else if (from) p.set("played_at", "gte." + from);
  else if (to) p.set("played_at", "lt." + to);
  if (track) p.set("track_name", "ilike.*" + track + "*");
  if (artist) p.set("artist_name", "ilike.*" + artist + "*");
  if (album) p.set("album_name", "ilike.*" + album + "*");
  if (source) p.set("source", "eq." + source);
  const rows = await dbRequest(queryPath("listening_events", p));
  return { rows, limit, offset, returned: rows.length, note: "Null ms_played is unknown, not zero." };
}
async function analytics(a: Record<string, unknown>) {
  const views: Record<string, { table: string, order: string }> = {
    daily: { table: "v_flowforge_daily_stats", order: "local_date.desc" },
    monthly: { table: "v_flowforge_monthly_stats", order: "local_month.desc" },
    artists: { table: "v_flowforge_artist_stats", order: "listening_minutes.desc" },
    tracks: { table: "v_flowforge_track_stats", order: "listening_minutes.desc" },
    albums: { table: "v_flowforge_album_stats", order: "listening_minutes.desc" },
    monthly_top_artists: { table: "v_flowforge_monthly_top_artists", order: "local_month.desc,artist_rank.asc" },
  };
  const view = String(a.view ?? "daily");
  if (!views[view]) throw new Error("Unsupported analytics view.");
  const limit = boundedInt(a.limit, 50, 1, 100), offset = boundedInt(a.offset, 0, 0, 100000);
  const p = new URLSearchParams({ select: "*", order: views[view].order, limit: String(limit), offset: String(offset) });
  return { view, rows: await dbRequest(queryPath(views[view].table, p)), limit, offset };
}
async function playlistRegistry(a: Record<string, unknown>) {
  const limit = boundedInt(a.limit, 50, 1, 100), offset = boundedInt(a.offset, 0, 0, 100000), name = safeTerm(a.name, "name");
  const p = new URLSearchParams({
    select: "playlist_uri,playlist_id,playlist_name,description,spotify_snapshot_id,track_count,owner_name,is_public,collaborative,spotify_url,image_url,last_seen_at,metadata",
    order: "last_seen_at.desc", limit: String(limit), offset: String(offset),
  });
  if (name) p.set("playlist_name", "ilike.*" + name + "*");
  return { playlists: await dbRequest(queryPath("veyra_playlist_registry", p)), limit, offset };
}
async function playlistSnapshots(a: Record<string, unknown>) {
  const limit = boundedInt(a.limit, 50, 1, 100), offset = boundedInt(a.offset, 0, 0, 100000), uri = String(a.playlist_uri ?? "").trim();
  if (uri && (!uri.startsWith("spotify:playlist:") || uri.length > 200)) throw new Error("playlist_uri must be a Spotify playlist URI.");
  const p = new URLSearchParams({
    select: "id,playlist_uri,playlist_name,spotify_snapshot_id,captured_at,item_count,content_hash,status,declared_item_count,metadata",
    order: "captured_at.desc", limit: String(limit), offset: String(offset),
  });
  if (uri) p.set("playlist_uri", "eq." + uri);
  return { snapshots: await dbRequest(queryPath("veyra_playlist_snapshots", p)), limit, offset };
}
async function playlistSnapshotItems(a: Record<string, unknown>) {
  const id = String(a.snapshot_id ?? "").trim();
  if (!/^[0-9a-f-]{36}$/i.test(id)) throw new Error("snapshot_id must be a UUID.");
  const limit = boundedInt(a.limit, 60, 1, 100), offset = boundedInt(a.offset, 0, 0, 100000);
  const p = new URLSearchParams({
    select: "snapshot_id,position,item_uri,item_name,artist_name,album_name,duration_ms,added_at,item_type,is_local,raw_item",
    snapshot_id: "eq." + id, order: "position.asc", limit: String(limit), offset: String(offset),
  });
  return { items: await dbRequest(queryPath("veyra_playlist_snapshot_items", p)), limit, offset };
}
async function importStatus() {
  const p = new URLSearchParams({ select: "id,filename,source,status,row_count,imported_count,duplicate_count,started_at,finished_at,file_checksum,notes", order: "started_at.desc", limit: "20" });
  return { imports: await dbRequest(queryPath("flowforge_import_batches", p)) };
}
async function syncRuns(a: Record<string, unknown>) {
  const limit = boundedInt(a.limit, 20, 1, 50);
  const p = new URLSearchParams({
    select: "id,source,status,started_at,finished_at,fetched_count,inserted_count,duplicate_count,oldest_played_at,newest_played_at,error_message,metadata",
    order: "started_at.desc", limit: String(limit),
  });
  return { runs: await dbRequest(queryPath("flowforge_sync_runs", p)) };
}

async function writeRows(table:string,rows:unknown,prefer="return=representation"){
 const c=config();const r=await fetch(c.url+"/rest/v1/"+table,{method:"POST",headers:{apikey:c.key,authorization:"Bearer "+c.key,"Content-Type":"application/json",Prefer:prefer},body:JSON.stringify(rows)});
 if(!r.ok)throw new Error("Database write failed ("+r.status+"): "+(await r.text()).slice(0,300));return r.status===204?null:await r.json();
}
async function patchRows(table:string,filters:Record<string,string>,patch:Record<string,unknown>){
 const c=config(),p=new URLSearchParams();for(const [k,v] of Object.entries(filters))p.set(k,v);
 const r=await fetch(c.url+"/rest/v1/"+table+"?"+p.toString(),{method:"PATCH",headers:{apikey:c.key,authorization:"Bearer "+c.key,"Content-Type":"application/json",Prefer:"return=representation"},body:JSON.stringify(patch)});
 if(!r.ok)throw new Error("Database update failed ("+r.status+"): "+(await r.text()).slice(0,300));return await r.json();
}
async function taskEvent(id:string,worker:string|null,type:string,message:string,payload:unknown={}){
 return await writeRows("veyra_agent_task_events",{task_id:id,worker_id:worker,event_type:type,message,payload},"return=minimal");
}
async function createAgentTask(a:Record<string,unknown>){
 const title=String(a.title??"").trim(),description=String(a.description??"").trim(),mode=String(a.autonomy_mode??"reversible_changes");
 if(title.length<3||title.length>180||description.length<10||description.length>12000)throw new Error("Invalid title or description length.");
 if(!["read_only","reversible_changes","approval_required"].includes(mode))throw new Error("Invalid autonomy mode.");
 const criteria=Array.isArray(a.acceptance_criteria)?a.acceptance_criteria.slice(0,20):[],allowed=Array.isArray(a.allowed_actions)?a.allowed_actions:[];
 const allowlist=["read_repository","read_database","read_automations","read_project_files","edit_code","run_tests","create_branch","create_pull_request","change_automation","deploy","delete_data","manage_credentials","external_spend"];
 if(criteria.some(x=>typeof x!=="string"||x.length>500)||allowed.length>20||allowed.some(x=>!allowlist.includes(String(x))))throw new Error("Invalid criteria or action allowlist.");
 const sensitiveActions=["deploy","delete_data","manage_credentials","external_spend"];if(allowed.some(x=>sensitiveActions.includes(String(x)))&&mode!=="approval_required")throw new Error("Consequential actions require autonomy_mode approval_required and an explicit approval checkpoint.");
 if(JSON.stringify(a.task_context??{}).match(/(access[_-]?token|refresh[_-]?token|password|private[_-]?key|service[_-]?role|api[_-]?key)/i))throw new Error("Do not store credentials or secrets in task_context.");
 const rows=await writeRows("veyra_agent_tasks",{title,description,priority:boundedInt(a.priority,3,1,5),autonomy_mode:mode,allowed_actions:allowed,acceptance_criteria:criteria,task_context:a.task_context??{},status:"queued",max_attempts:boundedInt(a.max_attempts,5,1,20)});
 const task=Array.isArray(rows)?rows[0]:rows;if(task?.id)await taskEvent(task.id,null,"created","Task added to durable Veyra queue.",{autonomy_mode:mode});return task;
}
async function listAgentTasks(a:Record<string,unknown>){
 const limit=boundedInt(a.limit,30,1,100),offset=boundedInt(a.offset,0,0,100000),p=new URLSearchParams({select:"id,title,description,priority,status,autonomy_mode,allowed_actions,acceptance_criteria,checkpoint,current_step,worker_id,lease_expires_at,next_run_at,usage_limit_kind,usage_reset_at,attempt_count,max_attempts,last_error,result_summary,created_at,updated_at,started_at,finished_at",order:"priority.asc,created_at.asc",limit:String(limit),offset:String(offset)});
 const status=String(a.status??"");if(status){if(!["queued","running","blocked_usage_limit","blocked_dependency","needs_approval","paused","completed","failed","cancelled"].includes(status))throw new Error("Invalid status.");p.set("status","eq."+status);}
 return {tasks:await dbRequest(queryPath("veyra_agent_tasks",p)),limit,offset};
}
async function claimAgentTask(a:Record<string,unknown>){
 const worker=String(a.worker_id??"claude-cowork").trim(),lease=boundedInt(a.lease_seconds,900,60,3600);if(worker.length<3||worker.length>120)throw new Error("Invalid worker id.");
 const c=config(),r=await fetch(c.url+"/rest/v1/rpc/claim_next_veyra_agent_task",{method:"POST",headers:{apikey:c.key,authorization:"Bearer "+c.key,"Content-Type":"application/json"},body:JSON.stringify({p_worker_id:worker,p_lease_seconds:lease})});
 if(!r.ok)throw new Error("Claim failed ("+r.status+"): "+(await r.text()).slice(0,300));const rows=await r.json(),task=Array.isArray(rows)?rows[0]??null:rows;if(task?.id)await taskEvent(task.id,worker,"claimed","Worker claimed task.",{lease_seconds:lease});return {task,worker_id:worker,lease_seconds:lease};
}
async function checkpointAgentTask(a:Record<string,unknown>){
 const id=String(a.task_id??""),worker=String(a.worker_id??""),lease=boundedInt(a.lease_seconds,900,60,3600);if(!/^[0-9a-f-]{36}$/i.test(id)||worker.length<3)throw new Error("Valid task id and worker id required.");
 const cp=a.checkpoint&&typeof a.checkpoint==="object"&&!Array.isArray(a.checkpoint)?a.checkpoint:{};
 const rows=await patchRows("veyra_agent_tasks",{id:"eq."+id,worker_id:"eq."+worker,status:"eq.running"},{checkpoint:cp,current_step:String(a.current_step??"").slice(0,500)||null,heartbeat_at:new Date().toISOString(),lease_expires_at:new Date(Date.now()+lease*1000).toISOString(),updated_at:new Date().toISOString()});
 if(!rows.length)throw new Error("Task is not running under this worker.");await taskEvent(id,worker,"checkpoint","Progress checkpoint saved.",{current_step:a.current_step??null});return rows[0];
}
async function transitionAgentTask(a:Record<string,unknown>){
 const id=String(a.task_id??""),worker=String(a.worker_id??""),status=String(a.status??"");if(!/^[0-9a-f-]{36}$/i.test(id)||worker.length<3)throw new Error("Valid task id and worker id required.");
 if(!["blocked_usage_limit","blocked_dependency","needs_approval","paused","completed","failed"].includes(status))throw new Error("Invalid transition.");
 const msg=String(a.message??"").slice(0,2000),patch:Record<string,unknown>={status,updated_at:new Date().toISOString(),lease_expires_at:null};
 if(status==="blocked_usage_limit"){patch.next_run_at=new Date(Date.now()+boundedInt(a.retry_after_seconds,3600,60,604800)*1000).toISOString();patch.usage_limit_kind=["session","weekly","unknown"].includes(String(a.usage_limit_kind))?a.usage_limit_kind:"unknown";patch.usage_reset_at=a.usage_reset_at?isoDate(a.usage_reset_at,"usage_reset_at"):null;}
 if(status==="blocked_dependency"){patch.next_run_at=a.next_run_at?isoDate(a.next_run_at,"next_run_at"):new Date(Date.now()+3600000).toISOString();patch.last_error=msg||"Dependency blocked.";}
 if(status==="needs_approval")patch.last_error=msg||"Approval required.";
 if(status==="completed"||status==="failed"){patch.finished_at=new Date().toISOString();patch.result_summary=String(a.result_summary??msg).slice(0,4000);patch.result_data=a.result_data??{};if(status==="failed")patch.last_error=msg||"Task failed.";}
 const rows=await patchRows("veyra_agent_tasks",{id:"eq."+id,worker_id:"eq."+worker,status:"eq.running"},patch);if(!rows.length)throw new Error("Task is not running under this worker.");
 await taskEvent(id,worker,status==="blocked_usage_limit"?"usage_limited":status==="completed"?"completed":status==="failed"?"failed":status==="needs_approval"?"approval_requested":"blocked",msg||("Task moved to "+status),{status,next_run_at:patch.next_run_at??null});return rows[0];
}
async function taskEvents(a:Record<string,unknown>){
 const id=String(a.task_id??"");if(!/^[0-9a-f-]{36}$/i.test(id))throw new Error("task_id must be UUID.");const limit=boundedInt(a.limit,50,1,100);
 const p=new URLSearchParams({select:"id,task_id,worker_id,event_type,message,payload,created_at",task_id:"eq."+id,order:"created_at.desc",limit:String(limit)});return {events:await dbRequest(queryPath("veyra_agent_task_events",p))};
}
async function projectMap(){
 const health=await veyraHealth(),tasks=await listAgentTasks({limit:10,offset:0});
 return {project:"Veyra",repository:{name:"davalente5/veyra",url:"https://github.com/davalente5/veyra",default_branch:"main"},supabase:{project_ref:"vtgulubfqowbbsafpigh",region:"ap-south-1",health,tables:["listening_events","flowforge_import_batches","flowforge_import_chunks","flowforge_sync_runs","flowforge_sync_state","veyra_playlist_registry","veyra_playlist_snapshots","veyra_playlist_snapshot_chunks","veyra_playlist_snapshot_items","veyra_mcp_api_keys","veyra_agent_tasks","veyra_agent_task_events","veyra_agent_runtime"],views:["v_flowforge_daily_stats","v_flowforge_monthly_stats","v_flowforge_artist_stats","v_flowforge_track_stats","v_flowforge_album_stats","v_flowforge_monthly_top_artists","v_veyra_playlist_version_summary"]},make:{team_id:3735073,known_scenarios:[{id:7632594,name:"FlowForge | Live Spotify Capture",cadence:"hourly"},{id:7635142,name:"FlowForge | Spotify Gap Backfill",cadence:"on-demand"},{id:7640031,name:"Veyra | Snapshot Playlist Before Edit",cadence:"on-demand"}]},mcp:{endpoint:"https://vtgulubfqowbbsafpigh.supabase.co/functions/v1/veyra-mcp",tools:toolDefs.map(t=>t.name)},dropbox:{archive_path:"/Veyra/flowforge_historical_import.csv",note:"Use the separately authorized Dropbox connector for file-level access."},floot:{project_id:"b3736c9d-de92-43f2-ae07-0e9ed4415cbb",note:"Use the separately authorized Floot connector for app source and configuration."},github:{repository:"davalente5/veyra",note:"Use the separately authorized GitHub connector for full source and commit history."},autonomous_worker:{queue_persistence:"enabled",automatic_claude_execution:"not connected",anthropic_api_secret_configured:false,cowork_scheduled_task_requires_setup:true,recent_tasks:tasks.tasks},guardrails:["No destructive data changes without explicit approval.","No publishing or production deployment without explicit approval.","Never expose credentials or weaken RLS.","Preserve playlist snapshots before edits.","Verify before reporting success."]};
}

async function statsFmProfile(username: string) {
  const clean = username.replace(/^@/, "").trim();
  if (!/^[a-zA-Z0-9_.-]{1,64}$/.test(clean)) throw new Error("Provide a valid stats.fm username.");
  const apiUrl = "https://prod-api-k8s.stats.fm/api/v1/users/" + encodeURIComponent(clean);
  let apiStatus = 0, apiItem: any = null, apiError: string | null = null;
  try {
    const response = await fetch(apiUrl, { headers: { Accept: "application/json", "User-Agent": "Veyra-MCP/0.2" } });
    apiStatus = response.status;
    if (response.ok) {
      const payload = await response.json();
      apiItem = payload?.item ?? payload?.user ?? payload ?? null;
    } else apiError = "HTTP " + response.status;
  } catch (error) {
    apiError = error instanceof Error ? error.message : "Public API request failed.";
  }
  let pageStatus = 0, pageUrl = "https://stats.fm/" + encodeURIComponent(clean);
  let title: string | null = null, description: string | null = null, ids: string[] = [];
  try {
    const page = await fetch(pageUrl, { headers: { Accept: "text/html", "User-Agent": "Mozilla/5.0 Veyra-MCP/0.2" }, redirect: "follow" });
    pageStatus = page.status;
    const html = await page.text();
    pageUrl = page.url || pageUrl;
    title = html.match(/<title[^>]*>(.*?)<\/title>/is)?.[1]?.replace(/\s+/g, " ").trim() ?? null;
    description = html.match(/<meta[^>]+(?:name|property)=["'](?:description|og:description)["'][^>]+content=["']([^"']*)["']/i)?.[1] ?? null;
    ids = [...new Set([...html.matchAll(/(?:userId|user_id|userID|profileId)["']?\s*[:=]\s*["']?([a-f0-9-]{8,})/gi)].map(m => m[1]))].slice(0, 5);
  } catch { /* API result can still be used if HTML is unavailable. */ }
  const userId = apiItem?.id ?? apiItem?.userId ?? apiItem?.user_id ?? null;
  const customId = apiItem?.customId ?? apiItem?.custom_id ?? null;
  const displayName = apiItem?.displayName ?? apiItem?.display_name ?? apiItem?.name ?? null;
  const identityMatches = Boolean(userId && String(customId ?? "").toLowerCase() === clean.toLowerCase());
  return {
    username: clean, profile_url: "https://stats.fm/" + clean, api_endpoint_tested: apiUrl,
    api_http_status: apiStatus, api_error: apiError,
    api_identity: apiItem ? { user_id: userId, custom_id: customId, display_name: displayName, is_plus: apiItem?.isPlus ?? apiItem?.is_plus ?? null } : null,
    public_page: { http_status: pageStatus, final_url: pageUrl, title, description },
    discovered_user_id_candidates: ids, resolved: identityMatches,
    interpretation: identityMatches
      ? "The public API returned an internal user ID whose custom ID matches the requested username."
      : userId
        ? "The API returned an ID, but the returned custom ID does not confirm the requested username. Do not save this mapping."
        : ids.length
          ? "The public page exposed a candidate ID, but identity is not yet confirmed."
          : "No reliable internal user ID was resolved. Do not guess from the username; check profile privacy and use only official permitted access.",
  };
}


async function statsFmPublicActivity(limitValue: unknown) {
  const username = "demavid";
  const limit = boundedInt(limitValue, 50, 1, 50);
  const root = "https://prod-api-k8s.stats.fm/api/v1/users/";
  const profileResponse = await fetch(root + encodeURIComponent(username), {
    headers: { Accept: "application/json", "User-Agent": "Veyra-MCP/0.5" },
    signal: AbortSignal.timeout(10000),
  });
  if (!profileResponse.ok) throw new Error("stats.fm public profile lookup failed (HTTP " + profileResponse.status + ").");
  const profilePayload = await profileResponse.json();
  const profile = profilePayload?.item ?? profilePayload?.user ?? profilePayload;
  const userId = profile?.id ?? profile?.userId ?? profile?.user_id ?? null;
  const customId = profile?.customId ?? profile?.custom_id ?? null;
  if (!userId || String(customId ?? "").toLowerCase() !== username) {
    throw new Error("stats.fm identity check failed; refusing to query a different account.");
  }
  const privacy = profile?.privacySettings ?? profile?.privacy_settings ?? {};
  const recentAllowed = privacy.recentlyPlayed !== false;
  const currentAllowed = privacy.currentlyPlaying !== false;
  const requests = await Promise.all([
    recentAllowed
      ? fetch(root + encodeURIComponent(String(userId)) + "/streams/recent", {
          headers: { Accept: "application/json", "User-Agent": "Veyra-MCP/0.5" },
          signal: AbortSignal.timeout(10000),
        })
      : Promise.resolve(null),
    currentAllowed
      ? fetch(root + encodeURIComponent(String(userId)) + "/streams/current", {
          headers: { Accept: "application/json", "User-Agent": "Veyra-MCP/0.5" },
          signal: AbortSignal.timeout(10000),
        })
      : Promise.resolve(null),
  ]);
  const [recentResponse, currentResponse] = requests;
  let recentStreams: unknown[] = [];
  let recentError: string | null = null;
  if (recentResponse) {
    if (!recentResponse.ok) recentError = "HTTP " + recentResponse.status;
    else {
      const payload = await recentResponse.json();
      const rows = Array.isArray(payload) ? payload : payload?.items ?? payload?.data ?? payload?.streams ?? [];
      if (Array.isArray(rows)) recentStreams = rows.slice(0, limit);
      else recentError = "Unexpected recent-stream response shape.";
    }
  }
  let currentPlayback: unknown = null;
  let currentError: string | null = null;
  if (currentResponse) {
    if (!currentResponse.ok) currentError = "HTTP " + currentResponse.status;
    else {
      const payload = await currentResponse.json();
      currentPlayback = payload?.item ?? payload?.stream ?? payload ?? null;
    }
  }
  return {
    username,
    profile_url: "https://stats.fm/" + username,
    user_id: String(userId),
    display_name: profile?.displayName ?? profile?.display_name ?? null,
    is_plus: profile?.isPlus ?? profile?.is_plus ?? null,
    privacy: { recently_played: recentAllowed, currently_playing: currentAllowed },
    recent_streams: { returned: recentStreams.length, limit, error: recentError, items: recentStreams },
    current_playback: { error: currentError, item: currentPlayback },
    provenance: "Read-only public stats.fm API. This is a supplementary comparison source, not a replacement for Veyra's Spotify archive. Preserve stats.fm durationMs as provider data; do not silently convert it to Spotify ms_played.",
    pagination_note: "The public recent-stream endpoint returned 34 rows in the verified probe and ignored tested limit/offset query parameters. The returned list is not guaranteed to be lifetime-complete.",
  };
}

const toolDefs = [
  { name: "veyra_health", description: "Read-only live health check of database connection, event count, playlist registry and snapshot counts, and oldest/newest events.", inputSchema: { type: "object", properties: {}, additionalProperties: false } },
  { name: "listening_history_summary", description: "Read-only archive summary with total events, imported archive/recent-played counts, newest/oldest events and latest 14 daily aggregates.", inputSchema: { type: "object", properties: {}, additionalProperties: false } },
  { name: "search_listening_history", description: "Search stored listening events by date range, track, artist, album or source. Up to 100 rows per page. Null ms_played is unknown, never infer duration.", inputSchema: { type: "object", properties: { from: { type: "string" }, to: { type: "string" }, track: { type: "string" }, artist: { type: "string" }, album: { type: "string" }, source: { type: "string", enum: ["spotify_extended_history", "spotify_recently_played", "manual_import", "other"] }, order: { type: "string", enum: ["asc", "desc"] }, limit: { type: "integer", minimum: 1, maximum: 100 }, offset: { type: "integer", minimum: 0, maximum: 100000 } }, additionalProperties: false } },
  { name: "get_analytics", description: "Read-only Veyra analytics from fixed views: daily, monthly, artists, tracks, albums or monthly_top_artists. Up to 100 rows per page.", inputSchema: { type: "object", properties: { view: { type: "string", enum: ["daily", "monthly", "artists", "tracks", "albums", "monthly_top_artists"] }, limit: { type: "integer", minimum: 1, maximum: 100 }, offset: { type: "integer", minimum: 0, maximum: 100000 } }, additionalProperties: false } },
  { name: "get_playlist_registry", description: "Read-only list of registered Spotify playlists and metadata. Up to 100 per page.", inputSchema: { type: "object", properties: { name: { type: "string" }, limit: { type: "integer", minimum: 1, maximum: 100 }, offset: { type: "integer", minimum: 0, maximum: 100000 } }, additionalProperties: false } },
  { name: "get_playlist_snapshots", description: "Read-only list of saved playlist versions, optionally filtered by Spotify playlist URI. Includes timestamps, counts and hashes.", inputSchema: { type: "object", properties: { playlist_uri: { type: "string" }, limit: { type: "integer", minimum: 1, maximum: 100 }, offset: { type: "integer", minimum: 0, maximum: 100000 } }, additionalProperties: false } },
  { name: "get_playlist_snapshot_items", description: "Read-only page of a saved playlist version's items in exact playlist order. Pass snapshot UUID and paginate with offset.", inputSchema: { type: "object", properties: { snapshot_id: { type: "string" }, limit: { type: "integer", minimum: 1, maximum: 100 }, offset: { type: "integer", minimum: 0, maximum: 100000 } }, required: ["snapshot_id"], additionalProperties: false } },
  { name: "get_import_status", description: "Read-only historical import batches and verified row counts/checksums.", inputSchema: { type: "object", properties: {}, additionalProperties: false } },
  { name: "get_sync_runs", description: "Read-only recent Spotify sync/backfill runs, with fetched/inserted/duplicate counts and errors.", inputSchema: { type: "object", properties: { limit: { type: "integer", minimum: 1, maximum: 50 } }, additionalProperties: false } },

  {name:"veyra_project_map",description:"Read-only Veyra system map: repository, Supabase tables/views and health, Make scenarios, MCP tools, task queue and safety boundaries.",inputSchema:{type:"object",properties:{},additionalProperties:false}},
  {name:"veyra_task_create",description:"Create durable work with criteria, priority and autonomy mode. Does not execute it.",inputSchema:{type:"object",properties:{title:{type:"string"},description:{type:"string"},acceptance_criteria:{type:"array",items:{type:"string"}},priority:{type:"integer",minimum:1,maximum:5},autonomy_mode:{type:"string",enum:["read_only","reversible_changes","approval_required"]},allowed_actions:{type:"array",items:{type:"string"}},task_context:{type:"object"},max_attempts:{type:"integer",minimum:1,maximum:20}},required:["title","description"],additionalProperties:false}},
  {name:"veyra_task_list",description:"List durable tasks and checkpoints.",inputSchema:{type:"object",properties:{status:{type:"string"},limit:{type:"integer",minimum:1,maximum:100},offset:{type:"integer",minimum:0}},additionalProperties:false}},
  {name:"veyra_task_claim_next",description:"Atomically claim the next eligible task with a lease.",inputSchema:{type:"object",properties:{worker_id:{type:"string"},lease_seconds:{type:"integer",minimum:60,maximum:3600}},additionalProperties:false}},
  {name:"veyra_task_checkpoint",description:"Persist task progress and extend lease.",inputSchema:{type:"object",properties:{task_id:{type:"string"},worker_id:{type:"string"},current_step:{type:"string"},checkpoint:{type:"object"},lease_seconds:{type:"integer",minimum:60,maximum:3600}},required:["task_id","worker_id","checkpoint"],additionalProperties:false}},
  {name:"veyra_task_transition",description:"Block, request approval, pause, complete or fail a task. For Claude usage limits, checkpoint first then set blocked_usage_limit and retry time.",inputSchema:{type:"object",properties:{task_id:{type:"string"},worker_id:{type:"string"},status:{type:"string",enum:["blocked_usage_limit","blocked_dependency","needs_approval","paused","completed","failed"]},message:{type:"string"},retry_after_seconds:{type:"integer",minimum:60,maximum:604800},usage_limit_kind:{type:"string",enum:["session","weekly","unknown"]},usage_reset_at:{type:"string"},next_run_at:{type:"string"},result_summary:{type:"string"},result_data:{type:"object"}},required:["task_id","worker_id","status"],additionalProperties:false}},
  {name:"veyra_task_events",description:"Read the append-only audit trail for a task.",inputSchema:{type:"object",properties:{task_id:{type:"string"},limit:{type:"integer",minimum:1,maximum:100}},required:["task_id"],additionalProperties:false}},
  { name: "statsfm_resolve_public_profile", description: "Read-only probe of whether stats.fm's public user route accepts a username and inspect the public profile page. Does not assume the username is a user ID, log in, bypass privacy or access private tokens.", inputSchema: { type: "object", properties: { username: { type: "string", description: "stats.fm username, e.g. demavid" } }, required: ["username"], additionalProperties: false } },
  { name: "statsfm_get_public_activity", description: "Read-only public stats.fm recent streams and current playback for the identity-verified @demavid profile. Respects profile privacy flags, returns provider durationMs as supplied, and does not write to Veyra archive.", inputSchema: { type: "object", properties: { limit: { type: "integer", minimum: 1, maximum: 50 } }, additionalProperties: false } },
];

async function handle(body: any) {
  const id = body?.id ?? null, method = body?.method;
  if (method === "initialize") return rpc(id, {
    protocolVersion: body?.params?.protocolVersion ?? "2025-03-26",
    capabilities: { tools: {} }, serverInfo: { name: "veyra-mcp", version: "0.5.0" },
    instructions: "Veyra is the user's private Spotify listening-history and playlist system. Use allowlisted read tools and durable task tools. Autonomous workers must claim a task, inspect the system map, checkpoint frequently, and resume from the latest checkpoint after session interruptions or usage limits. When Claude hits a usage limit, save a checkpoint and set blocked_usage_limit with a retry time; never bypass Anthropic limits. Never infer missing listening durations or treat playback observations as completed streams. Do not attempt arbitrary SQL, destructive changes, production deployment, paid spending or credential changes without explicit user approval.",
  });
  if (typeof method === "string" && method.startsWith("notifications/")) return null;
  if (method === "ping") return rpc(id, {});
  if (method === "tools/list") return rpc(id, { tools: toolDefs });
  if (method === "tools/call") {
    const name = body?.params?.name, args = body?.params?.arguments ?? {};
    let data: unknown;
    if (name === "veyra_health") data = await veyraHealth();
    else if (name === "listening_history_summary") data = await historySummary();
    else if (name === "search_listening_history") data = await searchHistory(args);
    else if (name === "get_analytics") data = await analytics(args);
    else if (name === "get_playlist_registry") data = await playlistRegistry(args);
    else if (name === "get_playlist_snapshots") data = await playlistSnapshots(args);
    else if (name === "get_playlist_snapshot_items") data = await playlistSnapshotItems(args);
    else if (name === "get_import_status") data = await importStatus();
    else if (name === "get_sync_runs") data = await syncRuns(args);

    else if (name === "veyra_project_map") data = await projectMap();
    else if (name === "veyra_task_create") data = await createAgentTask(args);
    else if (name === "veyra_task_list") data = await listAgentTasks(args);
    else if (name === "veyra_task_claim_next") data = await claimAgentTask(args);
    else if (name === "veyra_task_checkpoint") data = await checkpointAgentTask(args);
    else if (name === "veyra_task_transition") data = await transitionAgentTask(args);
    else if (name === "veyra_task_events") data = await taskEvents(args);
    else if (name === "statsfm_resolve_public_profile") data = await statsFmProfile(String(args.username ?? ""));
    else if (name === "statsfm_get_public_activity") data = await statsFmPublicActivity(args.limit);
    else return rpcError(id, -32602, "Unknown tool.");
    return rpc(id, { content: [{ type: "text", text: JSON.stringify(data) }], structuredContent: data });
  }
  return rpcError(id, -32601, "Method not found.");
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
  const path = new URL(req.url).pathname;
  if (req.method === "GET" && path.endsWith("/health")) return json({
    service: "veyra-mcp", status: "online", authentication: "required for MCP requests",
    transport: "streamable-http", version: "0.5.0", tool_count: toolDefs.length,
  });
  if (req.method !== "POST") return json({ error: "Use POST for MCP requests." }, 405);
  let body: any;
  try { body = await req.json(); } catch { return json({ error: "Invalid JSON body." }, 400); }
  try {
    if (!(await authenticate(req))) return json({ error: "Unauthorized." }, 401, { "WWW-Authenticate": "Bearer" });
    const output = await handle(body);
    if (output === null) return new Response(null, { status: 202, headers: cors });
    return json(output, 200, { "MCP-Protocol-Version": "2025-03-26" });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Internal server error.";
    return json(body?.id === undefined ? { error: message } : rpcError(body.id, -32603, message), 500);
  }
});
