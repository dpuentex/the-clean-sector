import { useEffect, useRef, useState } from "react";
import RaceDebrief from "./RaceDebrief";
import { supabase } from "../lib/supabase";
import { useRaceCalendar, nextRace, eventDates } from "../lib/raceCalendar";
import type { RaceCalendarEvent } from "../lib/raceCalendar";
import { elapsedTime, parseElapsed, summarizeLog, kinds } from "../lib/raceControlModel";
import type { Kind, Mode, LogEntry } from "../lib/raceControlModel";
import "../styles/race-control.css";

type Role="admin"|"crew"|"driver";
type Member={id:string;full_name:string;role:Role};
type Props={role:Role;initialEventId?:string;onOpen:(page:string,id:string)=>void};
const LIMIT=500;

function RaceLog({event,mode,role,onOpen}:{event:RaceCalendarEvent;mode:Mode;role:Role;onOpen:Props["onOpen"]}){
  const [view,setView]=useState<"log"|"debrief">("log");
  const [entries,setEntries]=useState<LogEntry[]>([]);
  const [members,setMembers]=useState<Member[]>([]);
  const [loading,setLoading]=useState(true);
  const [error,setError]=useState("");
  const [rosterError,setRosterError]=useState("");
  const [lastRefresh,setLastRefresh]=useState("");
  const [limited,setLimited]=useState(false);
  const [refresh,setRefresh]=useState(0);
  const [kind,setKind]=useState<Kind>("driver_change");
  const [elapsed,setElapsed]=useState("");
  const [lap,setLap]=useState("");
  const [driver,setDriver]=useState("");
  const [fuel,setFuel]=useState("");
  const [tyres,setTyres]=useState("");
  const [notes,setNotes]=useState("");
  const [saving,setSaving]=useState(false);
  const [message,setMessage]=useState("");
  const lock=useRef(false);
  const attempt=useRef<{id:string;body:string}|null>(null);
  const canWrite=role==="admin"||role==="crew";

  useEffect(()=>{
    let live=true;
    async function roster(){
      const {data,error}=await supabase.from("team_members").select("id,full_name,role").order("full_name");
      if(live){if(error)setRosterError("Driver roster unavailable.");else {setRosterError("");setMembers((data??[]) as Member[]);}}
    }
    void roster().catch(()=>{if(live)setRosterError("Driver roster unavailable.");});
    return()=>{live=false;};
  },[refresh]);

  useEffect(()=>{
    let live=true;let inFlight=false;
    async function read(){
      if(inFlight)return;inFlight=true;
      try{
        const {data,error}=await supabase.from("race_control_log")
          .select("id,race_event_id,mode,kind,elapsed_seconds,race_lap,driver_id,fuel_added_l,tyres_changed,notes,created_by,created_at")
          .eq("race_event_id",event.id).eq("mode",mode)
          .order("elapsed_seconds",{ascending:false}).order("created_at",{ascending:false}).order("id",{ascending:false}).limit(LIMIT+1);
        if(!live)return;
        if(error)throw error;
        const rows=(data??[]) as LogEntry[];
        setEntries(rows.slice(0,LIMIT));setLimited(rows.length>LIMIT);setError("");
        setLastRefresh(new Date().toLocaleTimeString());
      }catch{if(live)setError("Unable to refresh race control. Check migration 20, connection and permissions. Last loaded entries may be stale.");}
      finally{inFlight=false;if(live)setLoading(false);}
    }
    void read();
    const interval=window.setInterval(()=>{void read();},15000);
    return()=>{live=false;window.clearInterval(interval);};
  },[event.id,mode,refresh]);

  const summary=summarizeLog(entries);
  const drivers=members.filter(m=>m.role==="admin"||m.role==="driver");
  const name=(id:string|null)=>members.find(m=>m.id===id)?.full_name??"Member unavailable";
  const seconds=parseElapsed(elapsed);
  const lapNumber=lap.trim()===""?null:Number(lap);
  const fuelNumber=fuel.trim()===""?null:Number(fuel);
  const lapValid=lapNumber===null||(Number.isInteger(lapNumber)&&lapNumber>=0&&lapNumber<=100000);
  const fuelValid=kind!=="pit_stop"||fuelNumber===null||(Number.isFinite(fuelNumber)&&fuelNumber>=0&&fuelNumber<=1000&&Math.abs(fuelNumber*100-Math.round(fuelNumber*100))<1e-7);
  const valid=canWrite&&!loading&&!error&&!saving&&seconds!==null&&lapValid&&fuelValid&&notes.length<=2000&&
    (kind!=="driver_change"||drivers.some(d=>d.id===driver))&&(kind!=="note"||!!notes.trim());

  async function append(){
    if(!valid||lock.current||seconds===null)return;
    lock.current=true;setSaving(true);setMessage("");
    const payload={race_event_id:event.id,mode,kind,elapsed_seconds:seconds,race_lap:lapNumber,
      driver_id:kind==="driver_change"?driver:null,fuel_added_l:kind==="pit_stop"?fuelNumber:null,
      tyres_changed:kind==="pit_stop"&&tyres!==""?tyres==="yes":null,notes:notes.trim()};
    const body=JSON.stringify(payload);
    if(attempt.current?.body!==body)attempt.current={id:crypto.randomUUID(),body};
    const id=attempt.current.id;
    try{
      const {error}=await supabase.from("race_control_log").insert({id,...payload});
      if(error){
        const confirmation=await supabase.from("race_control_log").select("id").eq("id",id).maybeSingle();
        if(confirmation.error||!confirmation.data)throw error;
      }
      attempt.current=null;setMessage("Entry saved to the shared "+(mode==="race"?"race":"rehearsal")+" log.");
      setElapsed("");setLap("");setFuel("");setTyres("");setNotes("");
      setRefresh(n=>n+1);
    }catch{
      // Retrying an unchanged submission uses the same UUID, so an ambiguous response
      // cannot silently create duplicate events.
      setMessage("Save could not be confirmed. Refresh and check the log before retrying. Your entry is retained.");
      setRefresh(n=>n+1);
    }finally{lock.current=false;setSaving(false);}
  }
  const current=summary.active?name(summary.active.driver_id):summary.order.some(e=>e.kind==="race_finish")?"Race finish logged":"No driver logged";

  return <div className="rc-body">
    <div className="rc-toolbar"><div><strong className={mode==="race"?"rc-mode-race":"rc-mode-test"}>{mode==="race"?"ACTUAL RACE LOG":"REHEARSAL · NOT RACE DATA"}</strong>
      <p>Manual entries · refreshes every 15 seconds {lastRefresh?"· Last read "+lastRefresh:""}</p></div>
      <div className="rc-actions"><button type="button" onClick={()=>onOpen("Race Strategy",event.id)}>Race strategy ↗</button><button type="button" onClick={()=>setRefresh(n=>n+1)}>Refresh ↻</button></div>
    </div>
    {error&&<p className="rc-error" role="alert">{error}</p>}
    {rosterError&&<p className="rc-notice">{rosterError} Driver names and handover entry may be unavailable.</p>}
    {limited&&<p className="rc-notice">Showing the latest {LIMIT} entries only. Totals and stints cover those entries; older history is not included.</p>}
    <div className="rc-tabs rd-view-tabs" aria-label="Race Control view">
      <button type="button" aria-pressed={view==="log"} onClick={()=>setView("log")}>Race log</button>
      <button type="button" aria-pressed={view==="debrief"} onClick={()=>setView("debrief")}>Race debrief</button>
    </div>
    {loading?<p className="rc-panel" role="status">Loading shared log…</p>:view==="debrief"?
      <RaceDebrief event={event} mode={mode} entries={entries} limited={limited} error={error} refresh={refresh} name={name} onOpen={onOpen}/>:<>
      <div className="rc-metrics">
        <article><span>Last recorded driver</span><strong>{error?"Unavailable":current}</strong><small>{summary.active?"Since "+elapsedTime(summary.active.elapsed_seconds):"Manual status, not live simulator data"}</small></article>
        <article><span>Last logged race time</span><strong>{error||!summary.latest?"—":elapsedTime(summary.latest.elapsed_seconds)}</strong><small>{summary.latest?.race_lap!=null?"Lap "+summary.latest.race_lap:"Elapsed race time"}</small></article>
        <article><span>Pit stops logged</span><strong>{error?"—":summary.pits.length}</strong><small>{summary.measuredFuelStops} with recorded fuel</small></article>
        <article><span>Recorded fuel added</span><strong>{error||summary.fuelAdded===null?"—":summary.fuelAdded.toFixed(1)+" L"}</strong><small>Sum of logged fuel only</small></article>
      </div>
      <div className="rc-split">
        <section className="rc-panel">
          <h2>LOG AN ENTRY.</h2>
          {!canWrite?<p>Admin and crew can append entries. Driver accounts can view the shared log.</p>:<>
            <form onSubmit={e=>{e.preventDefault();void append();}} className="rc-form">
              <label>Entry type<select value={kind} onChange={e=>setKind(e.target.value as Kind)}>{Object.entries(kinds).map(([id,label])=><option key={id} value={id}>{label}</option>)}</select></label>
              <div className="rc-fields"><label>Race elapsed (HH:MM:SS)<input required value={elapsed} placeholder="00:00:00" onChange={e=>setElapsed(e.target.value)}/></label>
                <label>Race lap (optional)<input type="number" min="0" max="100000" step="1" value={lap} onChange={e=>setLap(e.target.value)}/></label></div>
              {kind==="driver_change"&&<label>Driver taking over<select required value={driver} onChange={e=>setDriver(e.target.value)}><option value="">Select registered driver</option>{drivers.map(d=><option key={d.id} value={d.id}>{d.full_name}</option>)}</select></label>}
              {kind==="pit_stop"&&<div className="rc-fields"><label>Fuel added (L, optional)<input type="number" min="0" max="1000" step=".01" value={fuel} onChange={e=>setFuel(e.target.value)}/></label>
                <label>Tyres changed<select value={tyres} onChange={e=>setTyres(e.target.value)}><option value="">Not recorded</option><option value="yes">Yes</option><option value="no">No</option></select></label></div>}
              <label>Notes {kind==="note"?"(required)":"(optional)"}<textarea required={kind==="note"} maxLength={2000} rows={3} placeholder="Driver feedback, adjustment or correction" value={notes} onChange={e=>setNotes(e.target.value)}/></label>
              <p className="rc-notice">Enter actual elapsed time, not local clock time. Entries cannot be edited or deleted; append a correction note if needed.</p>
              <button type="submit" disabled={!valid}>{saving?"Saving…":mode==="race"?"Append to actual race log":"Append rehearsal entry"}</button>
              {elapsed!==""&&seconds===null&&<p className="rc-error">Enter elapsed time as HH:MM:SS, up to 168:00:00.</p>}
              {message&&<p role="status">{message}</p>}
            </form>
          </>}
        </section>
        <section className="rc-panel">
          <h2>RECORDED STINTS.</h2>
          <p>Intervals between logged handovers or a race finish. Pit time is included; this is not measured driving time.</p>
          {!summary.stints.length?<p>No handovers logged yet.</p>:<div className="rc-stints">{summary.stints.slice().reverse().map(s=><div key={s.start.id} className="rc-stint">
            <div><strong>{name(s.start.driver_id)}</strong><small>{elapsedTime(s.start.elapsed_seconds)} → {s.end?elapsedTime(s.end.elapsed_seconds):"Not ended"}</small></div>
            <b>{s.seconds===null?"Open":elapsedTime(s.seconds)}</b>
          </div>)}</div>}
        </section>
      </div>
      <section className="rc-panel">
        <div className="rc-panel-head"><h2>RACE LOG.</h2><span>{entries.length} entries · newest elapsed time first</span></div>
        {!entries.length?<p>No entries yet. Record a handover to begin.</p>:<div className="rc-log">{summary.order.slice().reverse().map(entry=><article key={entry.id} className="rc-log-entry">
          <div className="rc-log-time"><strong>{elapsedTime(entry.elapsed_seconds)}</strong><small>{entry.race_lap===null?"Lap not logged":"Lap "+entry.race_lap}</small></div>
          <div className="rc-entry-copy"><strong>{kinds[entry.kind]}{entry.driver_id?" · "+name(entry.driver_id):""}</strong>
            {entry.kind==="pit_stop"&&<p>Fuel: {entry.fuel_added_l===null?"not recorded":entry.fuel_added_l+" L"} · Tyres: {entry.tyres_changed===null?"not recorded":entry.tyres_changed?"changed":"not changed"}</p>}
            {entry.notes&&<p className="rc-entry-notes">{entry.notes}</p>}
            <small>Logged by {name(entry.created_by)} · {new Date(entry.created_at).toLocaleString()}</small></div>
        </article>)}</div>}
      </section>
    </>}
  </div>;
}

export default function RaceControl({initialEventId,role,onOpen}:Props){
  const calendar=useRaceCalendar(false);
  const [mode,setMode]=useState<Mode>("rehearsal");
  const event=calendar.events.find(e=>e.id===initialEventId)??nextRace(calendar.events,calendar.today)??calendar.events[0];
  return <section className="rc-center" aria-label="Race Control">
    <div className="rc-header">
      <label>Race event<select value={event?.id??""} disabled={calendar.loading||!!calendar.error} onChange={e=>onOpen("Race Control",e.target.value)}>
        {!calendar.events.length&&<option value="">No events</option>}
        {calendar.events.map(e=><option key={e.id} value={e.id}>{e.name} · {eventDates(e)}</option>)}
      </select></label>
      <div className="rc-tabs" aria-label="Log mode"><button type="button" aria-pressed={mode==="rehearsal"} onClick={()=>setMode("rehearsal")}>Rehearsal</button><button type="button" aria-pressed={mode==="race"} onClick={()=>setMode("race")}>Actual race</button></div>
    </div>
    {calendar.loading?<p className="rc-panel">Loading events…</p>:calendar.error?<div className="rc-panel" role="alert">{calendar.error} <button type="button" onClick={calendar.reload}>Retry</button></div>:event?<RaceLog key={event.id+":"+mode} event={event} role={role} mode={mode} onOpen={onOpen}/>:<p className="rc-panel">No events available.</p>}
  </section>;
}
