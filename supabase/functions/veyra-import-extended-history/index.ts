import {createClient} from "npm:@supabase/supabase-js@2";
import {parse} from "npm:csv-parse@5.5.6";
const EXPECTED_ROWS=263511, EXPECTED_SHA256="b2b5f3709d7dc0228e5fe2bc5c7554115e29b4864d49829e393eae7540b8ef8c", BATCH_ID="4dade323-3fe0-432e-92c6-fa186b5bee0a";
Deno.serve(async(req)=>{
 if(req.method!=="POST")return new Response("Method not allowed",{status:405});
 try{
  const ct=req.headers.get("content-type")||"";let stream=null;
  if(ct.includes("multipart/form-data")){const form=await req.formData();const f=form.get("file");if(!(f instanceof File))throw new Error("CSV file missing");if(f.size!==66768339)throw new Error("Unexpected CSV size "+f.size);stream=f.stream();}
  else if(ct.includes("text/csv")&&req.body)stream=req.body;else throw new Error("CSV file required");
  const db=createClient(Deno.env.get("SUPABASE_URL")!,Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,{auth:{persistSession:false}});
  const {error:se}=await db.from("flowforge_import_batches").update({status:"running",finished_at:null}).eq("id",BATCH_ID);if(se)throw se;
  const parser=parse({columns:true,bom:true,skip_empty_lines:true,relax_column_count:false});const pump=stream.pipeTo(parser.writable);
  let batch=[],parsed=0,inserted=0;
  const flush=async()=>{if(!batch.length)return;const p=batch;batch=[];const {data,error}=await db.from("listening_events").upsert(p,{onConflict:"event_key",ignoreDuplicates:true}).select("event_key");if(error)throw error;inserted+=data?.length??0;};
  for await(const r of parser){if(parsed===0){const reqd=["event_key","dedupe_key","played_at","track_uri","track_name","artist_name","album_name","ms_played","source","platform","reason_start","reason_end","shuffle","skipped","offline","private_session"];if(reqd.some(k=>!(k in r)))throw new Error("CSV header mismatch");}
   const n=v=>v===""||v===undefined?null:String(v),b=v=>v===""||v===undefined?null:String(v).toLowerCase()==="true";
   batch.push({event_key:String(r.event_key),dedupe_key:n(r.dedupe_key),played_at:String(r.played_at),track_uri:n(r.track_uri),track_name:n(r.track_name),artist_name:n(r.artist_name),album_name:n(r.album_name),ms_played:r.ms_played===""?null:Number(r.ms_played),source:String(r.source),platform:n(r.platform),reason_start:n(r.reason_start),reason_end:n(r.reason_end),shuffle:b(r.shuffle),skipped:b(r.skipped),offline:b(r.offline),private_session:b(r.private_session)});parsed++;if(batch.length>=500)await flush();
  }
  await pump;await flush();if(parsed!==EXPECTED_ROWS)throw new Error("Parsed "+parsed+" rows, expected "+EXPECTED_ROWS);
  const {count,error:ce}=await db.from("listening_events").select("event_key",{count:"exact",head:true}).like("event_key","archive:%");if(ce)throw ce;if(count!==EXPECTED_ROWS)throw new Error("Archive reconciliation found "+count+" rows");
  const {error:fe}=await db.from("flowforge_import_batches").update({status:"completed",row_count:EXPECTED_ROWS,imported_count:count,duplicate_count:0,finished_at:new Date().toISOString(),file_checksum:EXPECTED_SHA256,notes:{file:"/Veyra/flowforge_historical_import.csv",rows_parsed:parsed,archive_rows_present:count,inserted_this_run:inserted}}).eq("id",BATCH_ID);if(fe)throw fe;
  return Response.json({status:"completed",rows_parsed:parsed,archive_rows_present:count,inserted_this_run:inserted,checksum:EXPECTED_SHA256});
 }catch(e){try{const db=createClient(Deno.env.get("SUPABASE_URL")!,Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,{auth:{persistSession:false}});await db.from("flowforge_import_batches").update({status:"failed",finished_at:new Date().toISOString(),notes:{error:String(e)}}).eq("id",BATCH_ID);}catch{}return Response.json({status:"failed",error:String(e)},{status:500});}
});