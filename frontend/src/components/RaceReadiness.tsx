import { useEffect, useMemo, useState } from "react";
import { supabase } from "../lib/supabase";
import type { RaceCalendarEvent } from "../lib/raceCalendar";
import { evaluateSchedule } from "../lib/readinessModel";
import type { ReadinessStrategy, Assignment, Availability, Driver } from "../lib/readinessModel";
import "../styles/race-readiness.css";

type Status = "met"|"action"|"unknown";
type Check = { name:string; status:Status; detail:string; action:()=>void };
type Props = { event:RaceCalendarEvent; refresh:number; counts:{setups:number|null;telemetry:number|null;availability:number|null;loading:boolean}; open:(page:"Race Strategy"|"Setups"|"Team Event Data")=>void };

export default function RaceReadiness({event,refresh,counts,open}:Props) {
  const [strategies,setStrategies]=useState<ReadinessStrategy[]>([]);
  const [selected,setSelected]=useState("");
  const [listLoading,setListLoading]=useState(true);
  const [listError,setListError]=useState(false);
  const [detail,setDetail]=useState<{id:string;refresh:number;assignments:Assignment[];windows:Availability[];drivers:Driver[]}|null>(null);
  const [detailError,setDetailError]=useState(false);
  const [detailLoading,setDetailLoading]=useState(false);
  useEffect(()=>{
    let live=true;setListLoading(true);setListError(false);
    async function load(){
      try{
        const rows:ReadinessStrategy[]=[];
        for(let offset=0;;offset+=500){
          const r=await supabase.from("race_strategies").select("id,name,duration_hours,average_lap_seconds,fuel_per_lap,tank_limit,starting_fuel,fuel_reserve,pit_loss_seconds,race_start_at").eq("race_event_id",event.id).order("created_at",{ascending:false}).order("id").range(offset,offset+499);
          if(!live)return;
          if(r.error)throw r.error;
          const batch=(r.data??[]) as ReadinessStrategy[];
          rows.push(...batch);if(batch.length<500)break;
        }
        if(live){setStrategies(rows);setSelected(old=>rows.some(r=>r.id===old)?old:rows[0]?.id??"");}
      }catch{if(live){setStrategies([]);setSelected("");setListError(true);}}
      finally{if(live)setListLoading(false);}
    }
    void load();return()=>{live=false;};
  },[event.id,refresh]);

  useEffect(()=>{
    if(!selected||listLoading)return;
    let live=true;setDetailLoading(true);setDetailError(false);setDetail(null);
    async function load(){
      try{
        const assignments:Assignment[]=[],windows:Availability[]=[],drivers:Driver[]=[];
        // Paginate every list so larger endurance schedules are not silently truncated.
        for(let i=0;;i+=500){
          const r=await supabase.from("race_strategy_stints").select("stint_number,driver_id").eq("strategy_id",selected).order("stint_number").range(i,i+499);
          if(!live)return;if(r.error)throw r.error;
          const batch=(r.data??[]) as Assignment[];assignments.push(...batch);if(batch.length<500)break;
        }
        for(let i=0;;i+=500){
          const r=await supabase.from("driver_availability").select("driver_id,available_from,available_until").eq("race_event_id",event.id).order("available_from").order("id").range(i,i+499);
          if(!live)return;if(r.error)throw r.error;
          const batch=(r.data??[]) as Availability[];windows.push(...batch);if(batch.length<500)break;
        }
        for(let i=0;;i+=500){
          const r=await supabase.from("team_members").select("id,role").order("id").range(i,i+499);
          if(!live)return;if(r.error)throw r.error;
          const batch=(r.data??[]) as Driver[];drivers.push(...batch);if(batch.length<500)break;
        }
        if(live)setDetail({id:selected,refresh,assignments,windows,drivers});
      }catch{if(live)setDetailError(true);}
      finally{if(live)setDetailLoading(false);}
    }
    void load();return()=>{live=false;};
  },[selected,listLoading,event.id,refresh]);

  const strategy=strategies.find(s=>s.id===selected);
  const matchingDetail=detail?.id===selected&&detail.refresh===refresh?detail:null;
  const schedule=useMemo(()=>strategy&&matchingDetail?evaluateSchedule(strategy,matchingDetail.assignments,matchingDetail.windows,matchingDetail.drivers):null,[strategy,matchingDetail]);
  const waiting=listLoading||detailLoading||counts.loading;
  const startKnown=!!strategy?.race_start_at&&Number.isFinite(Date.parse(strategy.race_start_at));
  const hasDuration=event.duration_hours!=null&&Number(event.duration_hours)>0;
  const durationMatches=!!strategy&&hasDuration&&Math.abs(Number(strategy.duration_hours)-Number(event.duration_hours))<1e-6;
  const setupCount=counts.setups,telemetryCount=counts.telemetry;
  const gotoStrategy=()=>open("Race Strategy");
  const checks:Check[]=[
    {name:"Race strategy",status:listLoading||listError?"unknown":!strategy?"action":!hasDuration?"unknown":!durationMatches?"action":schedule?"met":detailError||detailLoading||!matchingDetail?"unknown":"action",detail:listLoading?"Loading strategy…":listError?"Strategy list unavailable":!strategy?"Save a race strategy":!hasDuration?"Event duration not confirmed; check manually":!durationMatches?"Selected strategy duration differs from event":schedule?"Valid timed model · "+Number(strategy.duration_hours)+"h":detailError?"Schedule data unavailable":detailLoading||!matchingDetail?"Checking schedule…":"Invalid strategy inputs",action:gotoStrategy},
    {name:"Race setup",status:counts.loading||setupCount===null?"unknown":setupCount>0?"met":"action",detail:counts.loading?"Loading…":setupCount===null?"Setup records unavailable":setupCount>0?setupCount+" approved revision(s) visible":"Approve a tested team setup",action:()=>open("Setups")},
    {name:"Practice evidence",status:counts.loading||telemetryCount===null?"unknown":telemetryCount>0?"met":"action",detail:counts.loading?"Loading…":telemetryCount===null?"Telemetry records unavailable":telemetryCount>0?telemetryCount+" verified non-test event recording(s)":"Verify event telemetry",action:()=>open("Team Event Data")},
    {name:"Race start",status:listLoading||listError?"unknown":startKnown?"met":"action",detail:listLoading?"Loading…":listError?"Strategy unavailable":startKnown?new Date(strategy!.race_start_at!).toLocaleString():"Set the real-world race start in Driver Schedule",action:gotoStrategy},
    {name:"Stint assignments",status:!schedule?"unknown":schedule.covered===schedule.total&&schedule.stale===0?"met":"action",detail:!schedule?detailError?"Schedule unavailable":!strategy?"Select a strategy first":waiting?"Checking assignments…":"No valid schedule":schedule.covered+"/"+schedule.total+" assigned · "+schedule.missing+" empty · "+schedule.invalid+" invalid · "+schedule.stale+" outside plan",action:gotoStrategy},
    {name:"Availability coverage",status:!schedule||!startKnown?"unknown":schedule.conflicts>0?"action":schedule.confirmed===schedule.total?"met":schedule.unknown>0?"unknown":"action",detail:!schedule?"No schedule data":!startKnown?"Enter race start first":schedule.confirmed+"/"+schedule.total+" covered · "+schedule.conflicts+" conflicts · "+schedule.unknown+" unknown",action:gotoStrategy},
  ];
  const met=checks.filter(c=>c.status==="met").length;
  const actionCount=checks.filter(c=>c.status==="action").length;
  const unknown=checks.filter(c=>c.status==="unknown").length;
  const percent=schedule&&schedule.totalSeconds>0?Math.round(schedule.assignedSeconds/schedule.totalSeconds*100):null;
  return <section className="cc-panel rr-panel">
    <div className="cc-panel-heading"><div><h3>RACE READINESS.</h3><p>{event.name} · saved records visible to your account</p></div><span className="rr-status" data-state={waiting?"unknown":actionCount?"action":unknown?"unknown":"met"}>{waiting?"CHECKING":actionCount?"ACTION NEEDED":unknown?"REVIEW REQUIRED":"CHECKS MET"}</span></div>
    <div className="rr-head">
      <div><span className="rr-kicker">PREPARATION CHECKS</span><strong className="rr-score">{met}<small> / {checks.length}</small></strong><div className="rr-progress" role="img" aria-label={met+" of "+checks.length+" checks met"}>{checks.map(c=><span key={c.name} data-state={c.status}/>)}</div><p>{actionCount} action needed · {unknown} not confirmed</p></div>
      <div className="rr-strategy"><label htmlFor="rr-strategy">STRATEGY TO REVIEW</label><select id="rr-strategy" disabled={listLoading||!strategies.length} value={selected} onChange={e=>setSelected(e.target.value)}>{!strategies.length&&<option value="">{listLoading?"Loading strategies…":listError?"Unable to load strategies":"No saved strategy"}</option>}{strategies.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select><p>Review selection only. Does not approve or change the saved plan.</p></div>
    </div>
    {schedule&&<div className="rr-coverage"><div><span>DRIVING TIME ASSIGNED</span><strong>{percent??"—"}%</strong></div><div><span>ASSIGNED DRIVERS</span><strong>{schedule.driverCount}</strong></div><div><span>WINDOW CONFLICTS</span><strong className={schedule.conflicts?"rr-warn":""}>{startKnown?schedule.conflicts:"—"}</strong></div><div><span>DRIVERS WITH WINDOWS</span><strong>{counts.loading?"…":counts.availability??"—"}</strong></div></div>}
    <div className="rr-checks">{checks.map(c=><button type="button" key={c.name} className="rr-check" onClick={c.action}><span className="rr-symbol" data-state={c.status} aria-hidden="true">{c.status==="met"?"✓":c.status==="action"?"!":"—"}</span><span className="rr-copy"><strong>{c.name}</strong><small>{c.detail}</small></span><span className="rr-state" data-state={c.status}>{c.status==="met"?"MET":c.status==="action"?"ACTION":"UNKNOWN"}</span><span aria-hidden="true">↗</span></button>)}</div>
    <p className="cc-note">Checks are preparation indicators, not race approval. Confirm driver rest, simulator session timing, entry requirements and setup compatibility separately. Refresh the overview after changing records.</p>
  </section>;
}
