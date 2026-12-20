import { useEffect, useMemo, useState } from "react";
import StrategyAdvisor from "./StrategyAdvisor";
import SetupComparison from "./SetupComparison";
import { supabase } from "../lib/supabase";
import { eventDates, nextRace, useRaceCalendar } from "../lib/raceCalendar";
import type { RaceCalendarEvent } from "../lib/raceCalendar";
import { carLabel, parseRecordingName } from "../lib/performanceModel";
import { formatTime } from "../lib/telemetryAnalysis";
import { categories, prepareEvidence, summarizeEvidence, estimateStint, UNLINKED } from "../lib/engineeringModel";
import type { EngineeringSession, SetupRevision, SetupLink } from "../lib/engineeringModel";
import "../styles/race-engineering.css";

const LIMIT=100;
const fmt=(v:number|null, digits=2)=>v===null?"—":v.toFixed(digits);
const time=(v:number|null)=>v===null?"—":formatTime(v);
type Destination="Engineering"|"Race Strategy"|"Team Event Data"|"Team Setups";

function EventEvidence({event,onOpen}:{event:RaceCalendarEvent;onOpen:(page:Destination,id:string)=>void}) {
  const [sessions,setSessions]=useState<EngineeringSession[]>([]);
  const [setups,setSetups]=useState<SetupRevision[]>([]);
  const [links,setLinks]=useState<SetupLink[]>([]);
  const [loading,setLoading]=useState(true);
  const [error,setError]=useState("");
  const [setupError,setSetupError]=useState("");
  const [limited,setLimited]=useState(false);
  const [refresh,setRefresh]=useState(0);
  const [groupChoice,setGroup]=useState("");
  const [categoryChoice,setCategory]=useState("");
  const [revisionChoice,setRevision]=useState("all");
  const [tank,setTank]=useState("");
  const [reserve,setReserve]=useState("");

  useEffect(()=>{
    let live=true;
    async function load(){
      setLoading(true);setError("");setSetupError("");setSessions([]);setSetups([]);setLinks([]);setLimited(false);
      try{
        const dataResult=await supabase.from("telemetry_sessions")
          .select("id, member_id, race_event_id, file_name, session_type, created_at, review_status, is_test, laps, excluded_lap_indices, team_members(full_name)")
          .eq("race_event_id",event.id).eq("review_status","verified").eq("is_test",false)
          .in("session_type",categories.map(c=>c.id)).neq("file_name","TCS-SYNTHETIC-test-session.ibt")
          .order("created_at",{ascending:false}).order("id").limit(LIMIT+1);
        if(!live)return;
        if(dataResult.error)throw dataResult.error;
        const records=(dataResult.data??[]) as unknown as EngineeringSession[];
        const subset=records.slice(0,LIMIT);
        setSessions(subset);setLimited(records.length>LIMIT);
        try{
          const [setupResult,linkResult]=await Promise.all([
            supabase.from("race_setups").select("id, setup_name, revision, status").eq("race_event_id",event.id).order("created_at",{ascending:false}).limit(201),
            subset.length ? supabase.from("telemetry_setup_links").select("session_id, team_setup_id").in("session_id",subset.map(s=>s.id)) : Promise.resolve({data:[],error:null}),
          ]);
          if(!live)return;
          if(setupResult.error||linkResult.error)throw new Error("Setup evidence unavailable");
          setSetups((setupResult.data??[]) as SetupRevision[]);
          setLinks((linkResult.data??[]) as SetupLink[]);
          if((setupResult.data??[]).length>200)setSetupError("Setup list reached its limit; some revisions may be unnamed.");
        }catch{if(live)setSetupError("Setup links could not be loaded. Revision-specific evidence is unavailable.");}
      }catch{if(live)setError("Unable to load verified event telemetry.");}
      finally{if(live)setLoading(false);}
    }
    void load();return()=>{live=false;};
  },[event.id,refresh]);

  const prepared=useMemo(()=>prepareEvidence(sessions,event.id,links),[sessions,event.id,links]);
  const groups=Array.from(new Map(prepared.map(r=>[r.group,carLabel(r.car)+" · "+r.track])).entries());
  const group=groups.some(([key])=>key===groupChoice)?groupChoice:groups[0]?.[0]??"";
  const available=categories.filter(c=>prepared.some(r=>r.group===group&&r.session.session_type===c.id));
  const category=available.some(c=>c.id===categoryChoice)?categoryChoice:available[0]?.id??"";
  const base=prepared.filter(r=>r.group===group&&r.session.session_type===category);
  const revisionIds=Array.from(new Set(base.map(r=>r.setupId)));
  const revision=!setupError&&(revisionChoice==="all"||revisionIds.includes(revisionChoice))?revisionChoice:"all";
  const records=base.filter(r=>revision==="all"||r.setupId===revision);
  const summary=summarizeEvidence(records);
  const label=(id:string)=>{const s=setups.find(x=>x.id===id);return id===UNLINKED?"No visible setup link":s?s.setup_name+" · R"+s.revision:"Linked revision unavailable";};
  const tankValue=tank.trim()===""?NaN:Number(tank);
  const reserveValue=reserve.trim()===""?NaN:Number(reserve);
  const average=estimateStint(tankValue,reserveValue,summary.meanFuel,summary.pairedPace);
  const upper=estimateStint(tankValue,reserveValue,summary.p90,summary.pairedPace);
  const invalidFuelInput=(tank!==""&&(!Number.isFinite(tankValue)||tankValue<=0))||
    (reserve!==""&&(!Number.isFinite(reserveValue)||reserveValue<0))||
    (Number.isFinite(tankValue)&&Number.isFinite(reserveValue)&&reserveValue>=tankValue);
  const unrecognized=sessions.filter(s=>!parseRecordingName(s.file_name)).length;

  const advisor=<StrategyAdvisor key={JSON.stringify([event.id,group,category,revision,refresh])} event={event} evidence={records.length?summary:null} evidenceLabel={(groups.find(([id])=>id===group)?.[1]??"No selected configuration")+" · "+(available.find(c=>c.id===category)?.label??"No category")+" · "+(revision==="all"?"All visible revisions":label(revision))} refresh={refresh} onOpen={()=>onOpen("Race Strategy",event.id)}/>;

  const comparison=<SetupComparison key={JSON.stringify([event.id,group,category,refresh])} records={base} setups={setups} setupError={setupError} onOpen={()=>onOpen("Team Setups",event.id)} onReview={()=>onOpen("Team Event Data",event.id)}/>;

  return <div className="eng-body">
    <div className="eng-event">
      <div><span className="eng-kicker">{eventDates(event)}</span><h2>{event.name}</h2><p>{event.car} · {event.track}</p></div>
      <div className="eng-actions">
        <button type="button" onClick={()=>onOpen("Race Strategy",event.id)}>Race strategy ↗</button>
        <button type="button" onClick={()=>onOpen("Team Event Data",event.id)}>Team event data ↗</button>
        <button type="button" onClick={()=>onOpen("Team Setups",event.id)}>Team setups ↗</button>
        <button type="button" onClick={()=>setRefresh(n=>n+1)} disabled={loading}>Refresh ↻</button>
      </div>
    </div>
    {loading?<p className="eng-panel" role="status">Loading verified event evidence…</p>:error?
      <div className="eng-panel" role="alert">{error} <button type="button" onClick={()=>setRefresh(n=>n+1)}>Retry</button></div>:<>
      <div className="eng-source-note">{limited?"Latest 100 verified recordings loaded":sessions.length+" verified recordings loaded"} · accounts and records visible under existing team permissions. {unrecognized>0?unrecognized+" recording(s) with unrecognized filenames excluded.":""}</div>
      {setupError&&<p className="eng-source-note" role="status">{setupError}</p>}
      {groups.length===0?<><div className="eng-panel"><h2>No comparable verified recordings yet.</h2><p>Upload event telemetry with its original iRacing filename, review it in Team Event Data and verify it. Link the actual setup revision in the session’s Session Setup tab.</p><button type="button" onClick={()=>onOpen("Team Event Data",event.id)}>Open event data ↗</button></div>{advisor}<section className="eng-panel"><h2>SETUP EVIDENCE.</h2>{comparison}</section></>:<>
        <div className="eng-filters">
          <label>Recorded car / layout<select value={group} onChange={e=>{setGroup(e.target.value);setCategory("");setRevision("all");}}>{groups.map(([id,name])=><option key={id} value={id}>{name}</option>)}</select></label>
          <label>Session category<select value={category} onChange={e=>{setCategory(e.target.value);setRevision("all");}}>{available.map(c=><option key={c.id} value={c.id}>{c.label}</option>)}</select></label>
          <label>Setup evidence<select value={revision} disabled={!!setupError} onChange={e=>setRevision(e.target.value)}><option value="all">All visible recordings</option>{revisionIds.map(id=><option key={id} value={id}>{label(id)}</option>)}</select></label>
        </div>
        <p className="eng-source-note">Car and layout are inferred from filenames; confirm they match this event. Mixed-driver sessions are recording-level evidence, not individual driver performance. Weather, fuel loads and setups may differ.</p>
        <div className="eng-metrics">
          <article><span>Included laps</span><strong>{summary.count}</strong><small>{summary.contributing} contributing recordings</small></article>
          <article><span>Average lap</span><strong>{time(summary.avg)}</strong><small>All included on-track laps</small></article>
          <article><span>Mean fuel / lap</span><strong>{fmt(summary.meanFuel)} {summary.meanFuel!==null?"L":""}</strong><small>{summary.fuelSamples} positive fuel samples</small></article>
          <article><span>90th percentile fuel</span><strong>{fmt(summary.p90)} {summary.p90!==null?"L":""}</strong><small>Nearest-rank observed percentile</small></article>
        </div>
        {advisor}
        <section className="eng-panel">
          <div className="eng-panel-heading"><div><h2>FUEL STINT FORECAST.</h2><p>Enter the fuel loaded at the start of a stint and the amount to retain at pit entry. These estimates do not write to Race Strategy.</p></div></div>
          <div className="eng-fuel-inputs">
            <label>Starting fuel (L)<input type="number" min="0" step="0.1" value={tank} placeholder="Enter fuel" onChange={e=>setTank(e.target.value)}/></label>
            <label>Reserve (L)<input type="number" min="0" step="0.1" value={reserve} placeholder="Enter reserve" onChange={e=>setReserve(e.target.value)}/></label>
          </div>
          {invalidFuelInput&&<p className="eng-warning" role="alert">Enter positive starting fuel and a nonnegative reserve smaller than starting fuel.</p>}
          <div className="eng-projections">
            <div><span>Mean fuel scenario</span><strong>{average?average.laps+" laps":"—"}</strong><small>{average?.time!=null?time(average.time)+" driving time":"Enter fuel and use matching samples"}</small></div>
            <div><span>Higher observed fuel (P90)</span><strong>{upper?upper.laps+" laps":"—"}</strong><small>{upper?.time!=null?time(upper.time)+" driving time":"Enter fuel and use matching samples"}</small></div>
          </div>
          {summary.fuelSamples<10&&<p className="eng-warning">Limited fuel evidence: {summary.fuelSamples} samples. Gather more representative laps before relying on these estimates.</p>}
          <p className="eng-source-note">Uses positive fuel samples and their paired average lap time; no pit time, formation laps, traffic or safety-car modeling. P90 is not a guaranteed worst case. Confirm fuel limits and reserve in the simulator.</p>
        </section>
        <section className="eng-panel">
          <div className="eng-panel-heading"><div><h2>SETUP EVIDENCE.</h2><p>Visible linked revisions for this car, layout and session category. Comparison shows observed data, not a setup recommendation.</p></div><button type="button" onClick={()=>onOpen("Team Setups",event.id)}>Open library ↗</button></div>
          {setupError?<p className="eng-source-note">Revision analysis is unavailable until setup links load successfully.</p>:<div className="eng-scroll" role="region" aria-label="Setup evidence table" tabIndex={0}><table><thead><tr><th>Revision</th><th>Status</th><th>Recordings</th><th>Laps</th><th>Best</th><th>Average</th><th>Fuel / lap</th></tr></thead><tbody>
            {revisionIds.map(id=>{const s=setups.find(v=>v.id===id);const rows=base.filter(r=>r.setupId===id);const m=summarizeEvidence(rows);return <tr key={id}><th scope="row">{label(id)}</th><td>{s?.status??"—"}</td><td>{rows.length}</td><td>{m.count}</td><td>{time(m.best)}</td><td>{time(m.avg)}</td><td>{fmt(m.meanFuel)}{m.meanFuel!==null?" L":""}<small>{m.fuelSamples} samples</small></td></tr>;})}
          </tbody></table></div>}
          {comparison}
        </section>
        <section className="eng-panel">
          <div className="eng-panel-heading"><div><h2>RECORDING EVIDENCE.</h2><p>Included on-track laps by recording. Open Team Event Data to inspect, review or link a setup.</p></div><button type="button" onClick={()=>onOpen("Team Event Data",event.id)}>Inspect sessions ↗</button></div>
          <div className="eng-scroll" role="region" aria-label="Recording evidence table" tabIndex={0}><table><thead><tr><th>Recorded (filename)</th><th>Uploaded by</th><th>Revision</th><th>Laps</th><th>Average</th><th>Fuel / lap</th></tr></thead><tbody>{records.map(r=>{const m=summarizeEvidence([r]);return <tr key={r.session.id}><th scope="row" title={r.session.file_name}>{r.recorded}</th><td>{r.session.team_members?.full_name??"Team member"}</td><td>{setupError?"Unavailable":label(r.setupId)}</td><td>{m.count}</td><td>{time(m.avg)}</td><td>{fmt(m.meanFuel)}{m.meanFuel!==null?" L":""}</td></tr>;})}</tbody></table></div>
        </section>
      </>}
    </>}
  </div>;
}

export default function RaceEngineeringCenter({initialEventId,onOpen}:{initialEventId?:string;onOpen:(page:Destination,id:string)=>void}) {
  const calendar=useRaceCalendar(false);
  const selected=calendar.events.find(e=>e.id===initialEventId)??nextRace(calendar.events,calendar.today)??calendar.events[0];
  return <section className="eng-center" aria-label="Race engineering">
    <label className="eng-event-select">Race event<select disabled={calendar.loading||!!calendar.error} value={selected?.id??""} onChange={e=>onOpen("Engineering",e.target.value)}>
      {calendar.events.length===0&&<option value="">No events</option>}{calendar.events.map(e=><option key={e.id} value={e.id}>{e.name} · {eventDates(e)}</option>)}
    </select></label>
    {calendar.loading?<p className="eng-panel" role="status">Loading events…</p>:calendar.error?<div className="eng-panel" role="alert">{calendar.error} <button type="button" onClick={calendar.reload}>Retry</button></div>:selected?<EventEvidence key={selected.id} event={selected} onOpen={onOpen}/>:<p className="eng-panel">No race events available.</p>}
  </section>;
}
