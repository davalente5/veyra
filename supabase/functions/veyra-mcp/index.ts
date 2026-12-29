import "jsr:@supabase/functions-js/edge-runtime.d.ts";
const cors = {"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"authorization,content-type,x-api-key,mcp-session-id,mcp-protocol-version","Access-Control-Allow-Methods":"POST,GET,OPTIONS","Content-Type":"application/json; charset=utf-8"};
function json(data:unknown,status=200,extra:Record<string,string>={}){return new Response(JSON.stringify(data),{status,headers:{...cors,...extra}})}
function rpc(id:unknown,result:unknown){return {jsonrpc:"2.0",id,result}}
function rpcError(id:unknown,code:number,message:string){return {jsonrpc:"2.0",id,error:{code,message}}}
async function sha256(v:string){const b=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(v));return Array.from(new Uint8Array(b),x=>x.toString(16).padStart(2,"0")).join("")}
async function authenticate(req:Request){
 const url=Deno.env.get("SUPABASE_URL"), key=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY"); if(!url||!key)throw new Error("Server configuration incomplete.");
 const h=req.headers.get("authorization")??"", token=h.toLowerCase().startsWith("bearer ")?h.slice(7).trim():(req.headers.get("x-api-key")??"").trim();
 if(!token||token.length<40)return false; const hash=await sha256(token);
 const r=await fetch(`${url}/rest/v1/veyra_mcp_api_keys?key_hash=eq.${encodeURIComponent(hash)}&revoked_at=is.null&select=id&limit=1`,{headers:{apikey:key,authorization:`Bearer ${key}`}});
 if(!r.ok)throw new Error("Credential verification failed."); const rows=await r.json(); if(!Array.isArray(rows)||rows.length!==1)return false;
 await fetch(`${url}/rest/v1/veyra_mcp_api_keys?id=eq.${encodeURIComponent(rows[0].id)}`,{method:"PATCH",headers:{apikey:key,authorization:`Bearer ${key}`,"Content-Type":"application/json",Prefer:"return=minimal"},body:JSON.stringify({last_used_at:new Date().toISOString()})}); return true;
}
async function count(table:string){const u=Deno.env.get("SUPABASE_URL")!,k=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;const r=await fetch(`${u}/rest/v1/${table}?select=id`,{method:"HEAD",headers:{apikey:k,authorization:`Bearer ${k}`,Prefer:"count=exact",Range:"0-0"}});if(!r.ok)return {error:`HTTP ${r.status}`};const v=(r.headers.get("content-range")??"").split("/")[1];return {count:v&&v!=="*"?Number(v):null}}
async function veyraHealth(){
 const u=Deno.env.get("SUPABASE_URL")!,k=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
 const [events,registry,snapshots,latest]=await Promise.all([count("listening_events"),count("veyra_playlist_registry"),count("veyra_playlist_snapshots"),fetch(`${u}/rest/v1/listening_events?select=played_at,track_name,artist_name&order=played_at.desc&limit=1`,{headers:{apikey:k,authorization:`Bearer ${k}`}}).then(async r=>r.ok?(await r.json())[0]??null:{error:`HTTP ${r.status}`})]);
 return {service:"Veyra",database:"connected",counts:{listening_events:events,playlist_registry:registry,playlist_snapshots:snapshots},latest_listening_event:latest,note:"Live database counts. A playback observation is not automatically a confirmed completed stream."};
}
async function statsFmProfile(username:string){
 const clean=username.replace(/^@/,"").trim();if(!/^[a-zA-Z0-9_.-]{1,64}$/.test(clean))throw new Error("Provide a valid stats.fm username.");
 const api="https://prod-api-k8s.stats.fm";const candidate=await fetch(`${api}/api/v1/users/${encodeURIComponent(clean)}/profile`,{headers:{Accept:"application/json","User-Agent":"Veyra-MCP/0.1"}});
 let apiResult:unknown=null;if(candidate.ok){const ct=candidate.headers.get("content-type")??"";apiResult=ct.includes("json")?await candidate.json():await candidate.text()}else apiResult={http_status:candidate.status,status_text:candidate.statusText};
 const page=await fetch(`https://stats.fm/${encodeURIComponent(clean)}`,{headers:{Accept:"text/html","User-Agent":"Mozilla/5.0 Veyra-MCP/0.1"},redirect:"follow"});const html=await page.text();
 const title=html.match(/<title[^>]*>(.*?)<\/title>/is)?.[1]?.replace(/\s+/g," ").trim()??null;
 const desc=html.match(/<meta[^>]+(?:name|property)=["'](?:description|og:description)["'][^>]+content=["']([^"']*)["']/i)?.[1]??null;
 const canonical=html.match(/<link[^>]+rel=["']canonical["'][^>]+href=["']([^"']+)["']/i)?.[1]??page.url;
 const ids=[...html.matchAll(/(?:userId|user_id|userID|profileId)["']?\s*[:=]\s*["']?([a-f0-9-]{8,})/gi)].map(m=>m[1]);
 return {username:clean,profile_url:`https://stats.fm/${clean}`,page:{http_status:page.status,final_url:canonical,title,description:desc},api_profile_candidate:{endpoint:`${api}/api/v1/users/{userId}/profile`,http_status:candidate.status,data:apiResult},discovered_user_id_candidates:[...new Set(ids)].slice(0,5),interpretation:candidate.ok||ids.length?"A profile/API identifier may have been resolved. Verify identity fields before saving the mapping.":"Username is known, but the documented endpoint expects an internal userId. The page did not expose a reliable ID. Do not guess; investigate an official resolution path."};
}
const toolDefs=[
{name:"veyra_health",description:"Read-only live health check of the existing Veyra Supabase database, event count, playlist registry, snapshot count, and latest stored listening event.",inputSchema:{type:"object",properties:{},additionalProperties:false}},
{name:"statsfm_resolve_public_profile",description:"Read-only investigation of a public stats.fm username. Checks the public profile page and a documented production profile endpoint candidate. Never logs in or accesses private tokens.",inputSchema:{type:"object",properties:{username:{type:"string",description:"stats.fm username, e.g. demavid"}},required:["username"],additionalProperties:false}}
];
async function handle(b:any){const id=b?.id??null,m=b?.method;if(m==="initialize")return rpc(id,{protocolVersion:b?.params?.protocolVersion??"2025-03-26",capabilities:{tools:{}},serverInfo:{name:"veyra-mcp",version:"0.1.0"}});if(m==="notifications/initialized"||m==="notifications/cancelled"||(typeof m==="string"&&m.startsWith("notifications/")))return null;if(m==="ping")return rpc(id,{});if(m==="tools/list")return rpc(id,{tools:toolDefs});if(m==="tools/call"){const n=b?.params?.name,a=b?.params?.arguments??{};let data:unknown;if(n==="veyra_health")data=await veyraHealth();else if(n==="statsfm_resolve_public_profile")data=await statsFmProfile(String(a.username??""));else return rpcError(id,-32602,"Unknown tool.");return rpc(id,{content:[{type:"text",text:JSON.stringify(data)}],structuredContent:data})}return rpcError(id,-32601,"Method not found.")}
Deno.serve(async(req:Request)=>{if(req.method==="OPTIONS")return new Response(null,{status:204,headers:cors});if(req.method==="GET"&&new URL(req.url).pathname.endsWith("/health"))return json({service:"veyra-mcp",status:"online",authentication:"required",transport:"streamable-http"});if(req.method!=="POST")return json({error:"Use POST /mcp."},405);let b:any;try{b=await req.json()}catch{return json({error:"Invalid JSON body."},400)}try{if(!(await authenticate(req)))return json({error:"Unauthorized."},401,{"WWW-Authenticate":"Bearer"});const out=await handle(b);if(out===null)return new Response(null,{status:202,headers:cors});return json(out,200,{"MCP-Protocol-Version":"2025-03-26"})}catch(e){const msg=e instanceof Error?e.message:"Internal server error.";return json(b?.id===undefined?{error:msg}:rpcError(b.id,-32603,msg),500)}});
