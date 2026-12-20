import {useState} from "react";
import type {Evidence,SetupRevision} from "../lib/engineeringModel";
import {comparableRevisions,sharedUploaders,revisionStats,metricDelta,evidenceLevel} from "../lib/setupComparison";
import {formatTime} from "../lib/telemetryAnalysis";
import "../styles/setup-comparison.css";
type Props={records:Evidence[];setups:SetupRevision[];setupError:string;onOpen:()=>void;onReview:()=>void};
const num=(n:number|null,d=3)=>n===null?"—":n.toFixed(d);
const lap=(n:number|null)=>n===null?"—":formatTime(n);
const unitValue=(n:number|null,unit:string,d=3)=>n===null?"—":num(n,d)+" "+unit;
const signed=(n:number|null,unit:string,d:number)=>{
  if(n===null)return "—";
  const rounded=Number(n.toFixed(d));
  return (rounded>0?"+":"")+rounded.toFixed(d)+" "+unit;
};
const name=(s:SetupRevision)=>s.setup_name+" · R"+s.revision;
export default function SetupComparison({records,setups,setupError,onOpen,onReview}:Props){
  const [choiceA,setChoiceA]=useState("");
  const [choiceB,setChoiceB]=useState("");
  const [uploader,setUploader]=useState("");
  const revisions=comparableRevisions(records,setups);
  const a=revisions.find(s=>s.id===choiceA)??revisions[0];
  const b=revisions.find(s=>s.id===choiceB&&s.id!==a?.id)??revisions.find(s=>s.id!==a?.id);
  const shared=a&&b?sharedUploaders(records,a.id,b.id):[];
  const scope=shared.some(s=>s.id===uploader)?uploader:"";
  const A=a?revisionStats(records,a.id,scope):null,B=b?revisionStats(records,b.id,scope):null;
  const ready=!!(a&&b&&A&&B);
  const level=A&&B?evidenceLevel(A,B):"limited";
  return <div className="sc-compare">
    <div className="sc-heading"><h3>REVISION A/B COMPARISON.</h3><p>Compare two recorded setup revisions within the selected car, circuit layout and session category.</p></div>
    {setupError?<p className="eng-warning">Setup evidence could not be fully loaded. Refresh before comparing revisions.</p>:!ready||!A||!B||!a||!b?<div className="sc-empty">
      <strong>{revisions.length} / 2 linked revisions available</strong><p>Each revision needs a verified event recording with included on-track laps and its actual setup linked. Unlinked recordings and synthetic tests do not qualify.</p>
      <div className="sc-actions"><button type="button" onClick={onOpen}>Open team setups ↗</button><button type="button" onClick={onReview}>Review event recordings ↗</button></div>
    </div>:<>
      <div className="sc-filters">
        <label>Reference A<select value={a.id} onChange={e=>{setChoiceA(e.target.value);setUploader("");}}>{revisions.map(s=><option key={s.id} value={s.id}>{name(s)}</option>)}</select></label>
        <label>Comparison B<select value={b.id} onChange={e=>{setChoiceB(e.target.value);setUploader("");}}>{revisions.filter(s=>s.id!==a.id).map(s=><option key={s.id} value={s.id}>{name(s)}</option>)}</select></label>
        <label>Recording uploader<select value={scope} onChange={e=>setUploader(e.target.value)}><option value="">All visible uploaders</option>{shared.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
      </div>
      <div className="sc-pair">
        {[{tag:"A",setup:a,data:A},{tag:"B",setup:b,data:B}].map(item=><article key={item.tag} className={"sc-revision sc-revision-"+item.tag}><span className="sc-id">{item.tag} · {item.setup.status}</span><h4>{name(item.setup)}</h4><span>AVERAGE LAP</span><strong>{lap(item.data.avg)}</strong><p>{item.data.count} included laps · {item.data.contributing} contributing recording(s) · {item.data.uploaders} uploader(s)</p></article>)}
      </div>
      <div className="sc-evidence-status"><strong>{level==="repeated"?"Repeated observations available":"Limited evidence — further testing needed"}</strong><p>{level==="repeated"?"Both revisions have at least 10 included laps across two or more recordings. This is descriptive, not a controlled setup test.":"Aim for at least 10 included laps across two recordings per revision. Differences can reflect driver, conditions or recording length rather than the setup."}</p></div>
      <div className="eng-scroll" role="region" tabIndex={0} aria-label="Setup revision metrics"><table className="sc-table">
        <thead><tr><th>Metric</th><th>A · Reference</th><th>B · Comparison</th><th>B − A</th></tr></thead>
        <tbody>{[
          {label:"Best lap",av:lap(A.best),bv:lap(B.best),d:metricDelta(A.best,B.best),unit:"s",digits:3},
          {label:"Average lap",av:lap(A.avg),bv:lap(B.avg),d:metricDelta(A.avg,B.avg),unit:"s",digits:3},
          {label:"Median lap",av:lap(A.median),bv:lap(B.median),d:metricDelta(A.median,B.median),unit:"s",digits:3},
          {label:"Middle 50% lap-time range",av:unitValue(A.iqr,"s"),bv:unitValue(B.iqr,"s"),d:metricDelta(A.iqr,B.iqr),unit:"s",digits:3},
          {label:"Lap spread (within recording)",av:unitValue(A.withinSpread,"s"),bv:unitValue(B.withinSpread,"s"),d:metricDelta(A.withinSpread,B.withinSpread),unit:"s",digits:3},
          {label:"Mean fuel / lap",av:unitValue(A.meanFuel,"L",2),bv:unitValue(B.meanFuel,"L",2),d:metricDelta(A.meanFuel,B.meanFuel),unit:"L",digits:2},
          {label:"P90 fuel / lap",av:unitValue(A.p90,"L",2),bv:unitValue(B.p90,"L",2),d:metricDelta(A.p90,B.p90),unit:"L",digits:2}
        ].map(row=><tr key={row.label}><th scope="row">{row.label}</th><td>{row.av}</td><td>{row.bv}</td><td className={row.d!==null&&Math.abs(row.d)>=.5*10**(-row.digits)?"sc-delta":""}>{signed(row.d,row.unit,row.digits)}</td></tr>)}</tbody>
      </table></div>
      <div className="sc-samples"><span>Fuel samples: A {A.fuelSamples} · B {B.fuelSamples}</span><span>Consistency samples: A {A.consistencySamples} · B {B.consistencySamples}</span></div>
      {(A.fuelSamples<10||B.fuelSamples<10)&&<p className="eng-warning">Fuel comparison is limited: one or both revisions have fewer than 10 positive fuel samples.</p>}
      {!shared.length&&<p className="eng-warning">No common uploader with included laps. The two datasets may represent different drivers.</p>}
      <p className="eng-source-note">Negative delta means B recorded a lower value. Consistency is pooled within-recording standard deviation, not between-run variation; all pace metrics are lap-weighted. Uploader is not necessarily the driver, especially in shared sessions. Setup links are manually recorded. Conditions, tyres, fuel loads and driver mix may differ. No automatic setup approval.</p>
    </>}
  </div>;
}
