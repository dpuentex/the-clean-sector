import { useEffect, useState } from "react";
import { loadTrace, processTrace, storeTrace } from "../lib/telemetry/savedTraces";
import { readIBTMetadata } from "../lib/telemetry/ibtReader";
import type { TraceRecording } from "../lib/telemetry/traceReader";
import { TraceViewer } from "./TraceLab";
import "../styles/trace-lab.css";

export type TraceSession = {
  id:string; member_id:string; file_name:string; file_size_bytes:number;
  tick_rate:number; record_count:number; session_type:string;
  team_members?:{full_name:string}|null; review_status:string; is_test:boolean;
};
export default function SavedTracePanel({session,memberId,peers}:{session:TraceSession;memberId:string;peers:TraceSession[]}) {
  const [data,setData]=useState<TraceRecording|null>(null);
  const [comparison,setComparison]=useState<TraceRecording|null>(null);
  const [comparisonId,setComparisonId]=useState("");
  const [error,setError]=useState("");
  const [compareError,setCompareError]=useState("");
  const [busy,setBusy]=useState(true);
  const [compareBusy,setCompareBusy]=useState(false);
  const [progress,setProgress]=useState("");
  const [reload,setReload]=useState(0);
  const [confirmed,setConfirmed]=useState(false);
  useEffect(()=>{
    let live=true;
    setBusy(true);setData(null);setError("");
    loadTrace(session.member_id,session.id).then(d=>{if(live)setData(d);}).catch(()=>{if(live)setError("No saved traces could be loaded. Older sessions may only contain lap summaries.");}).finally(()=>{if(live)setBusy(false);});
    return()=>{live=false;};
  },[session.id,session.member_id,reload]);
  useEffect(()=>{
    let live=true;setComparison(null);setCompareError("");
    if(!comparisonId){setCompareBusy(false);return;}
    const peer=peers.find(p=>p.id===comparisonId);
    if(!peer){setCompareBusy(false);return;}
    setCompareBusy(true);
    loadTrace(peer.member_id,peer.id).then(d=>{if(live)setComparison(d);}).catch(()=>{if(live)setCompareError("Comparison recording has no readable saved traces.");}).finally(()=>{if(live)setCompareBusy(false);});
    return()=>{live=false;};
  // Refresh selection when the primary session changes, not on each parent render.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  },[comparisonId,session.id]);
  async function attach(file:File) {
    if(busy||!confirmed||session.member_id!==memberId)return;
    setBusy(true);setError("");setProgress("Checking recording...");
    try {
      const m=await readIBTMetadata(file);
      if(file.name!==session.file_name||file.size!==session.file_size_bytes||m.tickRate!==session.tick_rate||m.recordCount!==session.record_count)throw new Error("File metadata does not match this saved session.");
      const trace=await processTrace(file,p=>setProgress("Processing recording · "+p+"%"));
      setProgress("Saving traces...");
      await storeTrace(memberId,session.id,trace);
      setData(trace);
    }catch(e){setError(e instanceof Error?e.message:"Unable to attach traces. Retry loading in case the original upload succeeded.");}
    finally{setProgress("");setBusy(false);}
  }
  return <section className="tcs-trace-lab">
    <header className="tcs-trace-header"><div><h2>TRACE LAB.</h2><p>Saved driver inputs · lap replay · distance comparison</p></div></header>
    {busy&&<p role="status">{progress||"Loading saved traces..."}</p>}
    {error&&<p role="alert" className="tcs-trace-error">{error}</p>}
    {!busy&&!data&&<><button className="tcs-workspace-button" onClick={()=>setReload(n=>n+1)}>RETRY LOAD</button>{session.member_id===memberId&&<div className="tcs-workspace-attach"><p>Attach the original local .ibt once. File name, size and recording metadata are checked; this does not prove identical file contents.</p><label className="tcs-workspace-check"><input type="checkbox" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}/> This is the original recording for this session.</label><input aria-label="Attach original telemetry" type="file" accept=".ibt" disabled={!confirmed} onChange={e=>{const f=e.target.files?.[0];if(f)void attach(f);e.target.value="";}}/></div>}</>}
    {data&&<>
      <p className="tcs-trace-note">Recorded traces are a separate preview of continuous laps; lap review exclusions do not filter this view. GPS is shown only when recorded.</p>
      <div className="tcs-workspace-field"><label htmlFor={"trace-compare-"+session.id}>COMPARE RECORDING</label><select id={"trace-compare-"+session.id} value={comparisonId} onChange={e=>setComparisonId(e.target.value)}><option value="">Within this recording</option>{peers.map(p=><option key={p.id} value={p.id}>{p.team_members?.full_name??"Driver"} · {p.file_name}</option>)}</select></div>
      {comparisonId&&<p className="tcs-trace-note">Only compare matching car and track layout; check the recording names and conditions before comparing.</p>}
      {compareBusy&&<p role="status">Loading comparison...</p>}
      {compareError&&<p role="alert">{compareError}</p>}
      {(!comparisonId||comparison)&&!compareBusy&&<TraceViewer key={session.id+":"+comparisonId} data={data} comparisonData={comparison??undefined}/>}
    </>}
  </section>;
}
