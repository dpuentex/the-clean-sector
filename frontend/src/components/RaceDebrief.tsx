import {useEffect,useMemo,useState} from "react";
import {supabase} from "../lib/supabase";
import type {RaceCalendarEvent} from "../lib/raceCalendar";
import type {LogEntry,Mode} from "../lib/raceControlModel";
import {elapsedTime} from "../lib/raceControlModel";
import type {ReadinessStrategy} from "../lib/readinessModel";
import {buildDebrief,debriefPlan,compareDebrief} from "../lib/raceDebriefModel";
import "../styles/race-debrief.css";
type Props={event:RaceCalendarEvent;mode:Mode;entries:LogEntry[];limited:boolean;error:string;refresh:number;name:(id:string|null)=>string;onOpen:(page:string,id:string)=>void};
const signed=(n:number|null,d=0,unit="")=>n===null?"—":(Number(n.toFixed(d))>0?"+":"")+n.toFixed(d)+unit;
const elapsedDelta=(n:number|null)=>n===null?"—":(n<0?"−":n>0?"+":"")+elapsedTime(Math.abs(n));
const display=(n:number|null|undefined)=>n==null?"—":String(n);
const liters=(n:number|null|undefined)=>n==null?"—":n.toFixed(1)+" L";
export default function RaceDebrief({event,mode,entries,limited,error,refresh,name,onOpen}:Props){
  const [plans,setPlans]=useState<ReadinessStrategy[]>([]);
  const [chosen,setChosen]=useState("");
  const [loading,setLoading]=useState(true);
  const [planError,setPlanError]=useState("");
  const [cap,setCap]=useState(false);
  const [signature,setSignature]=useState("");
  const [lapSignature,setLapSignature]=useState("");
  useEffect(()=>{
    let live=true;
    async function load(){
      setLoading(true);setPlanError("");setPlans([]);setCap(false);
      try{
        const {data,error}=await supabase.from("race_strategies").select("id,name,duration_hours,average_lap_seconds,fuel_per_lap,tank_limit,starting_fuel,fuel_reserve,pit_loss_seconds,race_start_at").eq("race_event_id",event.id).order("created_at",{ascending:false}).order("id").limit(101);
        if(!live)return;
        if(error)throw error;
        setPlans((data??[]).slice(0,100) as ReadinessStrategy[]);setCap((data??[]).length>100);
      }catch{if(live)setPlanError("Saved strategies could not be loaded.");}
      finally{if(live)setLoading(false);}
    }
    void load();return()=>{live=false;};
  },[event.id,refresh]);
  const log=useMemo(()=>buildDebrief(entries,event.id,mode,limited),[entries,event.id,mode,limited]);
  const selected=plans.find(p=>p.id===chosen)??plans[0];
  const plan=useMemo(()=>debriefPlan(selected),[selected]);
  const durationMatches=event.duration_hours!=null&&selected!=null&&Math.abs(Number(event.duration_hours)-Number(selected.duration_hours))<1e-6;
  const currentSignature=JSON.stringify([event.id,mode,selected,log.order.map(e=>e.id),limited]);
  const confirmed=signature===currentSignature&&!error&&durationMatches&&!loading&&!planError;
  const lapConfirmed=lapSignature===currentSignature&&confirmed;
  const delta=compareDebrief(log,plan,confirmed,lapConfirmed);
  const totalSeconds=log.drivers.reduce((s,d)=>s+d.seconds,0);
  const hasLogs=log.order.length>0;
  return <div className="rd-debrief">
    <section className="rc-panel rd-hero"><div><span className="rd-tag">{mode==="race"?"ACTUAL RACE · READ ONLY":"REHEARSAL · NOT RACE RESULTS"}</span><h2>RACE DEBRIEF.</h2><p>{event.name} · {event.track}</p></div><div className="rd-result"><span>Calendar result</span><strong>{mode==="race"&&event.status==="completed"&&event.finish_position!=null?"P"+event.finish_position:"—"}</strong><small>{mode==="rehearsal"?"Hidden in rehearsal":event.status==="completed"?"Saved calendar result":"Event not marked complete"}</small></div></section>
    {error?<p className="rc-error" role="alert">Log unavailable or stale. Refresh before reviewing the debrief.</p>:<>
      <div className="rc-metrics">
        <article><span>Logged finish</span><strong>{log.finish?elapsedTime(log.finish.elapsed_seconds):"—"}</strong><small>{log.finish?.race_lap!=null?"Recorded lap "+log.finish.race_lap:"No unique finish lap"}</small></article>
        <article><span>Logged pit stops</span><strong>{hasLogs?log.pits.length:"—"}</strong><small>{log.measuredFuelStops} with recorded fuel</small></article>
        <article><span>Recorded fuel added</span><strong>{liters(log.fuelAdded)}</strong><small>Not fuel consumed</small></article>
        <article><span>Tyre changes logged</span><strong>{log.tyreKnown?log.tyreChanges:"—"}</strong><small>{log.tyreKnown}/{log.pits.length} stops with tyre status</small></article>
      </div>
      {!hasLogs?<section className="rc-panel"><h2>No {mode==="race"?"actual race":"rehearsal"} entries yet.</h2><p>Use Race Log to record a handover, pit stop and finish. Debrief will use those records automatically.</p></section>:log.issues.length>0&&<div className="rc-panel rd-warning"><h2>REVIEW LOG COVERAGE.</h2>{log.issues.map(i=><p key={i}>{i}</p>)}</div>}
      <section className="rc-panel rd-plan">
        <div className="rc-panel-head"><h2>PLANNED VS RECORDED.</h2><button type="button" onClick={()=>onOpen("Race Strategy",event.id)}>Open strategy ↗</button></div>
        <p>Choose the saved strategy used as a reference. This is its current stored version, not an immutable pre-race snapshot.</p>
        {loading?<p>Loading saved strategies…</p>:planError?<p role="alert" className="rc-notice">{planError} Use Refresh above.</p>:!selected?<p>No saved strategy for this event.</p>:<>
          {cap&&<p>Latest 100 visible saved strategies.</p>}
          <label className="rd-select">Reference strategy<select value={selected.id} onChange={e=>{setChosen(e.target.value);setSignature("");setLapSignature("");}}>{plans.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
          {!plan&&<p className="rc-notice">Saved inputs cannot produce a valid timed strategy.</p>}
          {!durationMatches&&<p className="rc-notice">Saved duration does not match a confirmed timed event duration. Deltas disabled.</p>}
          {log.canCompare&&plan&&durationMatches?<div className="rd-confirm"><label><input type="checkbox" checked={confirmed} onChange={e=>{setSignature(e.target.checked?currentSignature:"");setLapSignature("");}}/> I reviewed the current log and confirm it contains all race pit stops and the final elapsed time, and this is the correct reference strategy.</label>
            {confirmed&&log.finish?.race_lap!=null&&<label><input type="checkbox" checked={lapConfirmed} onChange={e=>setLapSignature(e.target.checked?currentSignature:"")}/> The recorded finish lap represents the total completed laps.</label>}</div>:<p>Comparison deltas need a single valid finish, complete log and matching timed strategy.</p>}
          <div className="rd-scroll" role="region" aria-label="Planned versus recorded comparison" tabIndex={0}><table><thead><tr><th>Metric</th><th>Planned</th><th>Recorded</th><th>Difference</th></tr></thead><tbody>
            <tr><th scope="row">Finish laps</th><td>{display(plan?.projectedLaps)}</td><td>{display(log.finish?.race_lap)}</td><td>{signed(delta.laps)}</td></tr>
            <tr><th scope="row">Pit stops</th><td>{display(plan?.pitStops)}</td><td>{hasLogs?log.pits.length:"—"}</td><td>{signed(delta.stops)}</td></tr>
            <tr><th scope="row">Fuel added</th><td>{liters(plan?.totalFuelAdded)}</td><td>{liters(log.fuelAdded)}{!log.allFuel&&<small>Partial fuel record</small>}</td><td>{signed(delta.fuelAdded,1," L")}</td></tr>
            <tr><th scope="row">Finish elapsed</th><td>{plan?elapsedTime(plan.finishTime):"—"}</td><td>{log.finish?elapsedTime(log.finish.elapsed_seconds):"—"}</td><td>{elapsedDelta(delta.elapsed)}</td></tr>
          </tbody></table></div>
        </>}
      </section>
      <section className="rc-panel rd-drivers">
        <h2>DRIVER STINT REVIEW.</h2><p>Intervals between handovers and finish, including pit time. Open intervals are excluded from totals. These are not measured on-track driving times or per-driver lap pace.</p>
        {!log.drivers.length?<p>No recorded driver handovers.</p>:<>
          <div className="rd-distribution" role="img" aria-label="Share of closed logged intervals">{log.drivers.map((d,i)=>totalSeconds>0?<span key={d.id} className={"rd-driver-color-"+(i%5)} style={{width:d.seconds/totalSeconds*100+"%"}}/>:null)}</div>
          <div className="rd-scroll" role="region" tabIndex={0} aria-label="Recorded driver intervals"><table><thead><tr><th>Driver</th><th>Closed intervals</th><th>Elapsed</th><th>Recorded lap change</th><th>Share</th></tr></thead><tbody>{log.drivers.map((d,i)=><tr key={d.id}><th scope="row"><i className={"rd-dot rd-driver-color-"+(i%5)}/>{name(d.id)}{d.open>0&&<small>{d.open} open</small>}</th><td>{d.closed}</td><td>{elapsedTime(d.seconds)}</td><td>{d.lapIntervals?d.lapDelta:"—"}<small>{d.lapIntervals}/{d.closed} intervals with lap endpoints</small></td><td>{totalSeconds?(d.seconds/totalSeconds*100).toFixed(1)+"%":"—"}</td></tr>)}</tbody></table></div>
        </>}
      </section>
      <section className="rc-panel">
        <div className="rc-panel-head"><h2>PIT STOP REVIEW.</h2><span>Manual race-control records</span></div>
        {!log.pits.length?<p>No pit stops recorded.</p>:<div className="rd-scroll" role="region" tabIndex={0} aria-label="Pit stop records"><table><thead><tr><th>Stop</th><th>Elapsed</th><th>Lap</th><th>Fuel added</th><th>Tyres</th><th>Notes</th></tr></thead><tbody>{log.pits.map((p,i)=><tr key={p.id}><th scope="row">{i+1}</th><td>{elapsedTime(p.elapsed_seconds)}</td><td>{display(p.race_lap)}</td><td>{liters(p.fuel_added_l)}</td><td>{p.tyres_changed===null?"—":p.tyres_changed?"Changed":"Not changed"}</td><td className="rd-note">{p.notes||"—"}</td></tr>)}</tbody></table></div>}
      </section>
      <section className="rc-panel"><h2>RACE NOTES.</h2>{log.order.filter(e=>e.kind==="note").length===0?<p>No separate race notes recorded.</p>:log.order.filter(e=>e.kind==="note").map(e=><div className="rd-note-row" key={e.id}><strong>{elapsedTime(e.elapsed_seconds)}</strong><p>{e.notes}</p><small>{name(e.created_by)}</small></div>)}
        <div className="rd-links"><button type="button" onClick={()=>onOpen("Team Event Data",event.id)}>Review recorded telemetry ↗</button><button type="button" onClick={()=>onOpen("Engineering",event.id)}>Race engineering ↗</button></div>
      </section>
    </>}
  </div>;
}
