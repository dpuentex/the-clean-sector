import { useEffect, useRef, useState } from "react";
import { supabase } from "../lib/supabase";
import "../styles/unified-workspace.css";

type Setup={id:string;setup_name:string;car:string;track:string;revision:number;file_name:string;storage_path:string;file_size_bytes:number;notes:string};
type Event={id:string;name:string;car:string;track:string};
const match=(a:string,b:string)=>a.trim().toLowerCase()===b.trim().toLowerCase();
const asMessage=(e:unknown)=>e instanceof Error?e.message:"The operation could not be confirmed. Refresh before retrying.";
export default function PersonalSetups({memberId}:{memberId:string}) {
  const [rows,setRows]=useState<Setup[]>([]);
  const [events,setEvents]=useState<Event[]>([]);
  const [name,setName]=useState("");
  const [car,setCar]=useState("");
  const [track,setTrack]=useState("");
  const [notes,setNotes]=useState("");
  const [file,setFile]=useState<File|null>(null);
  const [search,setSearch]=useState("");
  const [busy,setBusy]=useState(false);
  const [loading,setLoading]=useState(true);
  const [error,setError]=useState("");
  const [message,setMessage]=useState("");
  const [refresh,setRefresh]=useState(0);
  const [shareId,setShareId]=useState("");
  const [eventId,setEventId]=useState("");
  const [permission,setPermission]=useState(false);
  const fileInput=useRef<HTMLInputElement>(null);
  const lock=useRef(false);
  useEffect(()=>{
    let live=true;setLoading(true);setError("");
    async function load(){
      const result=await supabase.from("personal_setups").select("id,setup_name,car,track,revision,file_name,storage_path,file_size_bytes,notes").eq("owner_id",memberId).order("created_at",{ascending:false});
      if(!live)return;
      if(result.error)throw new Error("Unable to load personal setups.");
      setRows((result.data??[]) as Setup[]);
      const races=await supabase.from("race_events").select("id,name,car,track").order("event_start_date");
      if(live){if(races.error)setError("Personal setups loaded; event list unavailable.");else setEvents((races.data??[]) as Event[]);}
    }
    load().catch(e=>{if(live)setError(asMessage(e));}).finally(()=>{if(live)setLoading(false);});
    return()=>{live=false;};
  },[memberId,refresh]);
  function clearForm(){
    setName("");setCar("");setTrack("");setNotes("");setFile(null);
    if(fileInput.current)fileInput.current.value="";
  }
  async function upload(){
    if(lock.current||!file||!name.trim()||!car.trim()||!track.trim()||!/[.]sto$/i.test(file.name)||file.size<1||file.size>2097152)return;
    lock.current=true;setBusy(true);setError("");setMessage("");
    const id=crypto.randomUUID(),path=memberId+"/"+id+".sto";
    try{
      const revision=1+rows.filter(r=>match(r.setup_name,name)&&match(r.car,car)&&match(r.track,track)).reduce((m,r)=>Math.max(m,r.revision),0);
      const stored=await supabase.storage.from("personal-setups").upload(path,file,{contentType:"application/octet-stream",upsert:false});
      if(stored.error)throw new Error(stored.error.message);
      const result=await supabase.from("personal_setups").insert({id,owner_id:memberId,setup_name:name.trim(),car:car.trim(),track:track.trim(),revision,file_name:file.name,storage_path:path,file_size_bytes:file.size,notes:notes.trim()});
      if(result.error){
        const check=await supabase.from("personal_setups").select("id").eq("id",id).maybeSingle();
        if(check.error)throw new Error("Save status unclear. Refresh before retrying.");
        if(!check.data){const cleanup=await supabase.storage.from("personal-setups").remove([path]);throw new Error(cleanup.error?"Metadata failed; an incomplete file may remain in storage.":result.error.message);}
      }
      clearForm();setMessage("Private setup saved.");setRefresh(n=>n+1);
    }catch(e){setError(asMessage(e));}finally{lock.current=false;setBusy(false);}
  }
  async function download(r:Setup){
    try{
      const result=await supabase.storage.from("personal-setups").download(r.storage_path);
      if(result.error)throw new Error(result.error.message);
      const url=URL.createObjectURL(result.data),a=document.createElement("a");a.href=url;a.download=r.file_name.replace(/[/\\]/g,"_");a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
    }catch(e){setError(asMessage(e));}
  }
  async function share(r:Setup){
    if(lock.current||!permission||!eventId)return;
    const event=events.find(e=>e.id===eventId);
    if(!event||!match(event.car,r.car)||!match(event.track,r.track))return;
    lock.current=true;setBusy(true);setError("");setMessage("");
    const id=crypto.randomUUID(),path=memberId+"/"+id+".sto";
    try{
      const source=await supabase.storage.from("personal-setups").download(r.storage_path);
      if(source.error)throw new Error(source.error.message);
      const revisions=await supabase.from("race_setups").select("setup_name,revision").eq("race_event_id",eventId);
      if(revisions.error)throw new Error(revisions.error.message);
      const revision=1+(revisions.data??[]).filter(x=>match(x.setup_name,r.setup_name)).reduce((m,x)=>Math.max(m,x.revision),0);
      const stored=await supabase.storage.from("race-setups").upload(path,source.data,{contentType:"application/octet-stream",upsert:false});
      if(stored.error)throw new Error(stored.error.message);
      const result=await supabase.from("race_setups").insert({id,race_event_id:eventId,setup_name:r.setup_name,revision,file_name:r.file_name,storage_path:path,file_size_bytes:source.data.size,notes:r.notes});
      if(result.error){
        const check=await supabase.from("race_setups").select("id").eq("id",id).maybeSingle();
        if(check.error)throw new Error("Share status unclear; check Team Setups before retrying.");
        if(!check.data){const cleanup=await supabase.storage.from("race-setups").remove([path]);throw new Error(cleanup.error?"Candidate metadata failed; an incomplete file may remain.":result.error.message);}
      }
      setShareId("");setEventId("");setPermission(false);setMessage("Copied to Team Setups as a candidate. Your private version remains unchanged.");
    }catch(e){setError(asMessage(e));}finally{lock.current=false;setBusy(false);}
  }
  return <div className="tcs-personal-setups">
    <section className="tcs-workspace-panel"><h2>MY SETUPS.</h2><p>Private .sto files, versioned by name, car and track. Only your account can access them.</p>
      <form onSubmit={e=>{e.preventDefault();void upload();}} className="tcs-setup-form">
        <label>SETUP NAME<input disabled={busy} required maxLength={100} value={name} onChange={e=>setName(e.target.value)}/></label>
        <label>CAR<input disabled={busy} required maxLength={120} list="tcs-cars" value={car} onChange={e=>setCar(e.target.value)}/></label><datalist id="tcs-cars">{Array.from(new Set(events.map(e=>e.car))).map(v=><option key={v} value={v}/>)}</datalist>
        <label>TRACK<input disabled={busy} required maxLength={120} list="tcs-tracks" value={track} onChange={e=>setTrack(e.target.value)}/></label><datalist id="tcs-tracks">{Array.from(new Set(events.map(e=>e.track))).map(v=><option key={v} value={v}/>)}</datalist>
        <label>SETUP FILE<input disabled={busy} ref={fileInput} type="file" accept=".sto" required onChange={e=>setFile(e.target.files?.[0]??null)}/></label>
        <label className="tcs-full">NOTES<textarea disabled={busy} maxLength={4000} value={notes} onChange={e=>setNotes(e.target.value)}/></label>
        {file&&(!/[.]sto$/i.test(file.name)||file.size<1||file.size>2097152)&&<p role="alert">Choose a nonempty .sto file up to 2 MB.</p>}
        <button className="tcs-workspace-button" disabled={busy||loading||!file||!/[.]sto$/i.test(file.name)||file.size<1||file.size>2097152}>{busy?"SAVING / WORKING…":"SAVE PRIVATE SETUP"}</button>
        <button type="button" className="tcs-workspace-button" disabled={busy} onClick={()=>{clearForm();setMessage("");setError("");}}>CLEAR FORM</button>
      </form>
    </section>
    {message&&<p role="status">{message}</p>}{error&&<p role="alert">{error}</p>}
    <section className="tcs-workspace-panel"><div className="tcs-workspace-heading"><h2>SETUP LIBRARY.</h2><button className="tcs-workspace-button" disabled={busy||loading} onClick={()=>setRefresh(n=>n+1)}>REFRESH</button></div>
      <input aria-label="Search personal setups" placeholder="Search car, track or setup..." value={search} onChange={e=>setSearch(e.target.value)}/>
      {loading?<p>Loading setups...</p>:rows.length===0?<p>No personal setups yet.</p>:rows.filter(r=>(r.setup_name+" "+r.car+" "+r.track).toLowerCase().includes(search.toLowerCase())).map(r=><article className="tcs-personal-row" key={r.id}>
        <div><h3>{r.setup_name} <span>R{r.revision}</span></h3><p>{r.car} · {r.track}</p><p>{r.file_name}{r.notes?" · "+r.notes:""}</p></div>
        <div className="tcs-workspace-actions"><button className="tcs-workspace-button" disabled={busy} onClick={()=>void download(r)}>DOWNLOAD</button><button className="tcs-workspace-button" disabled={busy} onClick={()=>{setShareId(shareId===r.id?"":r.id);setEventId("");setPermission(false);}}>SHARE TO TEAM</button></div>
        {shareId===r.id&&<div className="tcs-workspace-attach tcs-full"><label className="tcs-workspace-field">MATCHING EVENT<select value={eventId} onChange={e=>{setEventId(e.target.value);setPermission(false);}}><option value="">Select event</option>{events.filter(e=>match(e.car,r.car)&&match(e.track,r.track)).map(e=><option key={e.id} value={e.id}>{e.name}</option>)}</select></label><p>Only events with matching car and track names appear. Sharing makes a separate candidate copy including your notes.</p><label className="tcs-workspace-check"><input type="checkbox" checked={permission} onChange={e=>setPermission(e.target.checked)}/> I have permission to share this setup and its notes with the team.</label><button className="tcs-workspace-button" disabled={busy||!permission||!eventId} onClick={()=>void share(r)}>COPY AS CANDIDATE</button></div>}
      </article>)}
    </section>
  </div>;
}
