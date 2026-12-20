export type Mode = "rehearsal" | "race";
export type Kind = "driver_change" | "pit_stop" | "race_finish" | "note";
export type LogEntry = {
  id:string; race_event_id:string; mode:Mode; kind:Kind; elapsed_seconds:number;
  race_lap:number|null; driver_id:string|null; fuel_added_l:number|null;
  tyres_changed:boolean|null; notes:string; created_by:string; created_at:string;
};
export const kinds:Record<Kind,string> = {
  driver_change:"Stint start / handover", pit_stop:"Pit stop", race_finish:"Race finish", note:"Race note",
};
export function parseElapsed(value:string) {
  const m=/^(\d{1,3}):([0-5]\d):([0-5]\d)$/.exec(value.trim());
  if(!m)return null;
  const seconds=Number(m[1])*3600+Number(m[2])*60+Number(m[3]);
  return seconds<=604800?seconds:null;
}
export function elapsedTime(seconds:number) {
  const n=Math.max(0,Math.round(seconds));
  return [Math.floor(n/3600),Math.floor(n/60)%60,n%60].map(v=>String(v).padStart(2,"0")).join(":");
}
export function orderedEntries(entries:LogEntry[]) {
  return entries.slice().sort((a,b)=>a.elapsed_seconds-b.elapsed_seconds ||
    a.created_at.localeCompare(b.created_at)||a.id.localeCompare(b.id));
}
export function summarizeLog(entries:LogEntry[]) {
  const order=orderedEntries(entries);
  let active:LogEntry|undefined;
  const stints:{start:LogEntry;end:LogEntry|null;seconds:number|null}[]=[];
  for(const entry of order){
    if(entry.kind==="driver_change"||entry.kind==="race_finish"){
      if(active)stints.push({start:active,end:entry,seconds:entry.elapsed_seconds-active.elapsed_seconds});
      active=entry.kind==="driver_change"?entry:undefined;
    }
  }
  if(active)stints.push({start:active,end:null,seconds:null});
  const pits=order.filter(e=>e.kind==="pit_stop");
  const measured=pits.filter(p=>p.fuel_added_l!==null);
  return {order,active,stints,pits,measuredFuelStops:measured.length,
    fuelAdded:measured.length?measured.reduce((sum,p)=>sum+(p.fuel_added_l??0),0):null,
    latest:order[order.length-1]};
}
