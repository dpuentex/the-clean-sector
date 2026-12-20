import type {Evidence,SetupRevision} from "./engineeringModel";
import {summarizeEvidence,UNLINKED} from "./engineeringModel";

export function comparableRevisions(records:Evidence[],setups:SetupRevision[]){
  const linked=new Set(records.filter(r=>r.rows.some(l=>l.eligible)&&r.setupId!==UNLINKED).map(r=>r.setupId));
  return setups.filter(s=>linked.has(s.id));
}
export function sharedUploaders(records:Evidence[],a:string,b:string){
  const withLaps=records.filter(r=>r.rows.some(l=>l.eligible));
  const first=new Set(withLaps.filter(r=>r.setupId===a).map(r=>r.session.member_id).filter(Boolean));
  const second=new Set(withLaps.filter(r=>r.setupId===b).map(r=>r.session.member_id).filter(Boolean));
  return Array.from(first).filter(id=>second.has(id)).map(id=>({
    id,name:withLaps.find(r=>r.session.member_id===id&&r.session.team_members?.full_name)?.session.team_members?.full_name??"Team member "+id.slice(0,8)
  }));
}
function quantile(sorted:number[],q:number){
  if(!sorted.length)return null;
  const position=(sorted.length-1)*q, i=Math.floor(position);
  return sorted[i]+(position-i)*(sorted[Math.min(i+1,sorted.length-1)]-sorted[i]);
}
export function revisionStats(records:Evidence[],id:string,uploader:string){
  const selected=records.filter(r=>r.setupId===id&&(!uploader||r.session.member_id===uploader));
  const summary=summarizeEvidence(selected);
  const times=selected.flatMap(r=>r.rows.filter(l=>l.eligible).map(l=>l.lapTime)).sort((a,b)=>a-b);
  const p50=quantile(times,.5),q1=quantile(times,.25),q3=quantile(times,.75);
  // Pooled within-recording RMS deviation: excludes between-recording pace shifts
  // and one-lap recordings, which cannot measure consistency.
  let squared=0,consistencySamples=0;
  for(const record of selected){
    const laps=record.rows.filter(l=>l.eligible).map(l=>l.lapTime);
    if(laps.length<2)continue;
    const mean=laps.reduce((sum,v)=>sum+v,0)/laps.length;
    squared+=laps.reduce((sum,v)=>sum+(v-mean)**2,0);
    consistencySamples+=laps.length;
  }
  return {...summary,median:p50,iqr:q1!==null&&q3!==null?q3-q1:null,
    withinSpread:consistencySamples?Math.sqrt(squared/consistencySamples):null,consistencySamples,
    uploaders:new Set(selected.filter(r=>r.rows.some(l=>l.eligible)).map(r=>r.session.member_id)).size};
}
export function metricDelta(a:number|null,b:number|null){return a===null||b===null?null:b-a;}
export function evidenceLevel(a:ReturnType<typeof revisionStats>,b:ReturnType<typeof revisionStats>){
  return a.count>=10&&b.count>=10&&a.contributing>=2&&b.contributing>=2?"repeated":"limited";
}
