import {orderedEntries,summarizeLog} from "./raceControlModel";
import type {LogEntry,Mode} from "./raceControlModel";
import {calculatePlan} from "./readinessModel";
import type {ReadinessStrategy} from "./readinessModel";

export function buildDebrief(entries:LogEntry[],eventId:string,mode:Mode,limited:boolean){
  const order=orderedEntries(entries.filter(e=>e.race_event_id===eventId&&e.mode===mode));
  const finishes=order.filter(e=>e.kind==="race_finish");
  const finish=finishes.length===1?finishes[0]:null;
  const afterFinish=!!finish&&order.some(e=>e.kind!=="note"&&e.id!==finish.id&&order.indexOf(e)>order.indexOf(finish));
  const summary=summarizeLog(order);
  const issues:string[]=[];
  if(limited)issues.push("Only the latest 500 entries are visible.");
  if(finishes.length>1)issues.push("Multiple race finishes recorded; review the log.");
  if(afterFinish)issues.push("Operational entries occur after the recorded finish.");
  const lapEntries=order.filter(e=>e.kind!=="note"&&e.race_lap!==null);
  const lapReversal=lapEntries.some((e,i)=>i>0&&e.race_lap!<lapEntries[i-1].race_lap!);
  if(lapReversal)issues.push("Logged race lap numbers decrease; review entry accuracy.");
  const firstHandover=summary.stints[0]?.start;
  if(!firstHandover||firstHandover.elapsed_seconds!==0)issues.push("No handover recorded at elapsed 00:00:00; driver intervals may be incomplete.");
  const drivers=new Map<string,{id:string;closed:number;seconds:number;open:number;lapIntervals:number;lapDelta:number}>();
  for(const s of summary.stints){
    const id=s.start.driver_id;
    if(!id)continue;
    const d=drivers.get(id)??{id,closed:0,seconds:0,open:0,lapIntervals:0,lapDelta:0};
    if(s.seconds!==null){d.closed++;d.seconds+=s.seconds;
      if(s.start.race_lap!==null&&s.end?.race_lap!=null&&s.end.race_lap>=s.start.race_lap){d.lapIntervals++;d.lapDelta+=s.end.race_lap-s.start.race_lap;}
    }else d.open++;
    drivers.set(id,d);
  }
  const allFuel=summary.pits.every(p=>p.fuel_added_l!==null);
  const tyreChanges=summary.pits.filter(p=>p.tyres_changed===true).length;
  const tyreKnown=summary.pits.filter(p=>p.tyres_changed!==null).length;
  // A finish entry is not enough to infer full coverage; require explicit user confirmation as well.
  const canCompare=!!finish&&!limited&&!afterFinish&&!lapReversal&&finishes.length===1;
  return {...summary,finish,issues,canCompare,drivers:[...drivers.values()].sort((a,b)=>b.seconds-a.seconds||a.id.localeCompare(b.id)),allFuel,tyreChanges,tyreKnown};
}
const numeric=(v:unknown)=>typeof v==="number"||typeof v==="string"&&v.trim()!==""?Number(v):NaN;
export function debriefPlan(s:ReadinessStrategy|undefined){
  if(!s)return null;
  return calculatePlan(numeric(s.duration_hours),numeric(s.average_lap_seconds),numeric(s.fuel_per_lap),numeric(s.tank_limit),numeric(s.starting_fuel),numeric(s.fuel_reserve),numeric(s.pit_loss_seconds));
}
export function compareDebrief(log:ReturnType<typeof buildDebrief>,plan:ReturnType<typeof debriefPlan>,confirmed:boolean,lapConfirmed:boolean){
  const valid=log.canCompare&&!!plan&&confirmed;
  return {stops:valid?log.pits.length-plan.pitStops:null,
    fuelAdded:valid&&log.allFuel?(log.fuelAdded??0)-plan.totalFuelAdded:null,
    laps:valid&&lapConfirmed&&log.finish?.race_lap!=null?log.finish.race_lap-plan.projectedLaps:null,
    elapsed:valid&&log.finish?log.finish.elapsed_seconds-plan.finishTime:null};
}
