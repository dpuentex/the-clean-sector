import { useEffect,useMemo,useState } from "react";
import { supabase } from "../lib/supabase";
import type { RaceCalendarEvent } from "../lib/raceCalendar";
import type { ReadinessStrategy } from "../lib/readinessModel";
import { assessStrategy,compareScenarios,numberOrInvalid } from "../lib/strategyAdvisor";
import type { EvidenceInputs,Scenario } from "../lib/strategyAdvisor";
import "../styles/strategy-advisor.css";

const format=(n:number,digits=2)=>Number.isFinite(n)?n.toFixed(digits):"—";
const paceLabel=(n:number)=>{
  if(!Number.isFinite(n)||n<=0)return "—";
  const ms=Math.round(n*1000),m=Math.floor(ms/60000);
  return m+":"+((ms%60000)/1000).toFixed(3).padStart(6,"0");
};
const delta=(n:number)=>n>0?"+"+n:String(n);
const elapsed=(n:number)=>{const s=Math.round(n);return Math.floor(s/3600)+":"+String(Math.floor(s/60)%60).padStart(2,"0")+":"+String(s%60).padStart(2,"0");};


export default function StrategyAdvisor({event,evidence,evidenceLabel,refresh,onOpen}:{event:RaceCalendarEvent;evidence:EvidenceInputs|null;evidenceLabel:string;refresh:number;onOpen:()=>void}){
  const [plans,setPlans]=useState<ReadinessStrategy[]>([]);
  const [chosen,setChosen]=useState("");
  const [loading,setLoading]=useState(true);
  const [error,setError]=useState("");
  const [limited,setLimited]=useState(false);
  const [customPace,setCustomPace]=useState("");
  const [customBurn,setCustomBurn]=useState("");
  const [confirmed,setConfirmed]=useState(false);
  useEffect(()=>{
    let active=true;
    async function load(){
      setLoading(true);setError("");setPlans([]);setLimited(false);
      try{
        const {data,error}=await supabase.from("race_strategies")
          .select("id,name,duration_hours,average_lap_seconds,fuel_per_lap,tank_limit,starting_fuel,fuel_reserve,pit_loss_seconds,race_start_at")
          .eq("race_event_id",event.id).order("created_at",{ascending:false}).order("id").limit(101);
        if(!active)return;
        if(error)throw error;
        setPlans((data??[]).slice(0,100) as ReadinessStrategy[]);setLimited((data??[]).length>100);
      }catch{if(active)setError("Could not load saved strategies. Check connection and account permissions.");}
      finally{if(active)setLoading(false);}
    }
    void load();return()=>{active=false;};
  },[event.id,refresh]);
  const selected=plans.find(p=>p.id===chosen)??plans[0];
  const actualEvidence=confirmed?evidence:null;
  const manual=customPace.trim()!==""&&customBurn.trim()!==""?{pace:Number(customPace),burn:Number(customBurn)}:null;
  const results=useMemo(()=>selected?compareScenarios(selected,actualEvidence,customPace.trim()!==""&&customBurn.trim()!==""?{pace:Number(customPace),burn:Number(customBurn)}:null):null,[selected,actualEvidence,customPace,customBurn]);
  const review=selected&&results?assessStrategy(event.duration_hours===null?null:Number(event.duration_hours),selected,actualEvidence,results):null;
  const base=results?.baseline;
  const scenarios:Scenario[]=[results?.baseline,results?.mean,results?.high,results?.custom].filter((s):s is Scenario=>!!s);
  const timed=event.duration_hours!==null&&Number.isFinite(Number(event.duration_hours))&&Number(event.duration_hours)>0;
  return <section className="eng-panel sa-panel">
    <div className="eng-panel-heading"><div><h2>STRATEGY ADVISOR.</h2><p>Compare your saved plan with verified fuel evidence and hypothetical scenarios. Nothing is saved or applied here.</p></div><button type="button" onClick={onOpen}>Open race strategy ↗</button></div>
    {!timed&&<p className="eng-warning">No confirmed timed race duration. Distance-based races are not modeled by this advisor.</p>}
    {loading?<p role="status">Loading saved strategies…</p>:error?<p className="eng-warning" role="alert">{error} Use the Race Engineering refresh button to retry.</p>:!selected?<p>No saved strategy for this event. Create one in Race Strategy first.</p>:<>
      {limited&&<p>Showing the latest 100 visible saved plans.</p>}
      <label className="sa-label">Saved strategy<select value={selected.id} onChange={e=>{setChosen(e.target.value);setCustomPace("");setCustomBurn("");}}>{plans.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
      <div className="sa-assumptions"><span>Duration <b>{format(numberOrInvalid(selected.duration_hours),1)}h</b></span><span>Tank <b>{format(numberOrInvalid(selected.tank_limit),1)} L</b></span><span>Start <b>{format(numberOrInvalid(selected.starting_fuel),1)} L</b></span><span>Reserve <b>{format(numberOrInvalid(selected.fuel_reserve),1)} L</b></span><span>Pit loss <b>{format(numberOrInvalid(selected.pit_loss_seconds),1)}s</b></span></div>
      {evidence&&evidence.fuelSamples>0?<div className="sa-evidence"><strong>Selected verified evidence</strong><p>{evidenceLabel} · {evidence.fuelSamples} paired fuel samples.</p><label className="sa-check"><input type="checkbox" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}/> I checked that the recorded car, layout and conditions are suitable for this plan.</label></div>:<p>No comparable verified fuel evidence yet. You can still inspect the saved plan and run a manual what-if.</p>}
      {review&&<div className={"sa-review sa-"+review.level} role="status"><strong>{review.title}</strong><p>{review.detail}</p></div>}
      <div className="sa-whatif"><div><h3>MANUAL WHAT-IF.</h3><p>Test a fuel-saving or pace target without treating it as measured evidence. Enter pace in seconds (e.g. 106.5) and fuel per lap.</p></div><div className="eng-fuel-inputs"><label>Lap time (seconds)<input type="number" min="15" max="1800" step="0.001" value={customPace} onChange={e=>setCustomPace(e.target.value)} placeholder="Enter pace"/></label><label>Fuel per lap (L)<input type="number" min="0" step="0.01" value={customBurn} onChange={e=>setCustomBurn(e.target.value)} placeholder="Enter fuel"/></label></div><div className="sa-buttons"><button type="button" onClick={()=>{setCustomPace(String(selected.average_lap_seconds));setCustomBurn(String(selected.fuel_per_lap));}}>Copy saved inputs</button><button type="button" onClick={()=>{setCustomPace("");setCustomBurn("");}}>Clear</button></div></div>
      {manual&&!results?.custom&&<p className="eng-warning">What-if inputs are invalid or cannot complete a full lap with the saved starting fuel and reserve.</p>}
      {!base?<p className="eng-warning">Saved plan cannot be calculated. Review its inputs in Race Strategy.</p>:<>
        {!timed||Math.abs(numberOrInvalid(selected.duration_hours)-Number(event.duration_hours))>1e-6?<p className="eng-warning">Scenarios below use the saved plan duration only, not a confirmed race duration.</p>:null}
        <div className="sa-scenarios">{scenarios.map(s=><article key={s.id} className={"sa-card sa-card-"+s.id}><span>{s.name}</span><strong>{s.plan.projectedLaps}<small> laps</small></strong><div className="sa-bar" aria-hidden="true"><i style={{width:(s.plan.projectedLaps/Math.max(...scenarios.map(v=>v.plan.projectedLaps))*100)+"%"}}/></div><small>{s.id==="saved"?"Baseline":delta(s.plan.projectedLaps-base.plan.projectedLaps)+" laps vs saved"} · {s.plan.pitStops} stops</small></article>)}</div>
        <div className="eng-scroll" role="region" aria-label="Strategy scenario comparison" tabIndex={0}><table><thead><tr><th>Scenario</th><th>Pace</th><th>Fuel / lap</th><th>Full-tank stint</th><th>Stops</th><th>Total fuel used</th><th>Finish elapsed</th></tr></thead><tbody>{scenarios.map(s=><tr key={s.id}><th scope="row">{s.name}</th><td>{paceLabel(s.pace)}</td><td>{format(s.burn)} L</td><td>{s.plan.fullStintLaps} laps<small>{elapsed(s.plan.fullStintSeconds)}</small></td><td>{s.plan.pitStops}<small>{s.id==="saved"?"Baseline":delta(s.plan.pitStops-base.plan.pitStops)+" vs saved"}</small></td><td>{format(s.plan.totalFuelUsed,1)} L</td><td>{elapsed(s.plan.finishTime)}</td></tr>)}</tbody></table></div>
        {confirmed&&evidence&&!results?.mean&&<p>Observed mean scenario cannot be calculated with the selected inputs.</p>}{confirmed&&evidence&&!results?.high&&<p>Observed P90 scenario cannot be calculated with the selected inputs.</p>}
      </>}
      <p className="eng-source-note">Same tank, starting fuel, reserve and modeled extra pit loss across scenarios. Mean and P90 use the same paired observed average lap time. This is a constant-pace timed model, not live race data; it assumes full refills and one final lap at or after the clock. No traffic, weather, tyre changes, driver schedules or race-control rules are simulated. P90 is not a worst case. Recheck assignments before changing a strategy.</p>
    </>}
  </section>;
}
