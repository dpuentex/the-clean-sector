import { useEffect, useState } from "react";
import { supabase } from "../lib/supabase";
type Option={id:string;setup_name:string;revision:number;status?:string;car?:string;track?:string};
export default function SetupLinkControl({sessionId,ownerId,memberId,eventId}:{sessionId:string;ownerId:string;memberId:string;eventId:string|null}) {
  const [options,setOptions]=useState<Option[]>([]);
  const [selected,setSelected]=useState("");
  const [current,setCurrent]=useState("");
  const [busy,setBusy]=useState(true);
  const [error,setError]=useState("");
  const [message,setMessage]=useState("");
  const [refresh,setRefresh]=useState(0);
  const own=ownerId===memberId;
  useEffect(()=>{
    let live=true;setBusy(true);setError("");setMessage("");
    async function load(){
      const query=eventId?supabase.from("race_setups").select("id,setup_name,revision,status").eq("race_event_id",eventId):supabase.from("personal_setups").select("id,setup_name,revision,car,track").eq("owner_id",ownerId);
      const [rows,link]=await Promise.all([query,supabase.from("telemetry_setup_links").select("personal_setup_id,team_setup_id").eq("session_id",sessionId).maybeSingle()]);
      if(!live)return;
      if(rows.error||link.error)throw new Error("Unable to load setup links.");
      setOptions((rows.data??[]) as Option[]);
      const id=link.data?.team_setup_id??link.data?.personal_setup_id??"";
      setSelected(id);setCurrent(id);
    }
    load().catch(()=>{if(live)setError("Unable to load setups. Check the database migration and permissions.");}).finally(()=>{if(live)setBusy(false);});
    return()=>{live=false;};
  },[sessionId,eventId,ownerId,refresh]);
  async function save(){
    if(!own||busy)return;setBusy(true);setError("");setMessage("");
    try{
      const result=selected?await supabase.from("telemetry_setup_links").upsert({session_id:sessionId,personal_setup_id:eventId?null:selected,team_setup_id:eventId?selected:null}):await supabase.from("telemetry_setup_links").delete().eq("session_id",sessionId);
      if(result.error)throw result.error;setCurrent(selected);setMessage("Setup link saved.");
    }catch{setError("Unable to save setup link. Check permissions and retry.");}finally{setBusy(false);}
  }
  const name=(o:Option)=>o.setup_name+" · R"+o.revision+(o.status?" · "+o.status:"")+(o.car?" · "+o.car+" / "+o.track:"");
  return <section className="tcs-workspace-panel"><h3>SESSION SETUP.</h3><p>{eventId?"Link the team event setup used for this recording.":"Link the private setup used for this recording."}</p>
    <p>Current: <strong>{options.find(o=>o.id===current)?name(options.find(o=>o.id===current)!):current?"Linked setup unavailable":"Not linked"}</strong></p>
    {own&&<><div className="tcs-workspace-field"><label htmlFor={"setup-link-"+sessionId}>SETUP REVISION</label><select id={"setup-link-"+sessionId} disabled={busy||!!error} value={selected} onChange={e=>setSelected(e.target.value)}><option value="">No setup linked</option>{options.filter(o=>o.status!=="archived"||o.id===current).map(o=><option key={o.id} value={o.id}>{name(o)}</option>)}</select></div><button className="tcs-workspace-button" disabled={busy||!!error||selected===current} onClick={save}>SAVE LINK</button><p>Upload missing revisions in the Setups tab first.</p></>}
    {busy&&<p role="status">Loading...</p>}{message&&<p role="status">{message}</p>}{error&&<><p role="alert">{error}</p><button className="tcs-workspace-button" onClick={()=>setRefresh(n=>n+1)}>RETRY</button></>}
  </section>;
}
