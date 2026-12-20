import { useEffect, useMemo, useRef, useState } from "react";
import { analysisRows, formatTime, metricValue, realSession, stats } from "../lib/telemetryAnalysis";
import type { AnalysisLap, AnalysisSession, Metric } from "../lib/telemetryAnalysis";
import "../styles/telemetry-analysis.css";
import { recordingDisplay } from "../lib/recordingDisplay";

const metricColor = (metric:Metric, series=0) => series===1 ? "#a8a8a8" : metric==="lapTime" ? "#f4f4f4" : "#f5d522";
const LABELS: Record<string,string> = { general_race:"Solo Race",general_practice:"Solo Practice",event_solo_practice:"Solo Test",event_team_practice:"Team Practice",event_team_race:"Team Race" };
const valueText = (v:number|null, metric:Metric) => v===null ? "—" : metric==="lapTime" ? formatTime(v) : v.toFixed(2)+" L";
const deltaText = (v:number|null, unit:string) => v===null ? "—" : (v>0?"+":"")+v.toFixed(unit==="s"?3:2)+" "+unit;
type Series = {name:string; rows:AnalysisLap[]; color:string; count:number};
type Timing = "baseline"|"slower"|"improved"|"best";
const TIMING:Record<Timing,{color:string;label:string}>={
  baseline:{color:"#a8a8a8",label:"First / tied reference"},
  slower:{color:"#f5d522",label:"Slower than earlier best"},
  improved:{color:"#78d536",label:"Improved earlier best"},
  best:{color:"#b18aff",label:"Fastest included lap"}
};
function lapTimingColors(points:{index:number;value:number}[]){
  const colors=new Map<number,Timing>();
  const best=points.reduce((v,p)=>Math.min(v,p.value),Infinity);
  let earlier=Infinity;
  for(const p of points){
    const timing:Timing=p.value===best?"best":!Number.isFinite(earlier)||p.value===earlier?"baseline":p.value<earlier?"improved":"slower";
    colors.set(p.index,timing);
    earlier=Math.min(earlier,p.value);
  }
  return colors;
}


function Chart({series, metric, position, onPosition, showAverage}: {
  series:Series[]; metric:Metric; position:number; onPosition:(p:number)=>void; showAverage:boolean;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [dimensions,setDimensions] = useState({width:0,height:0});
  const maxCount = Math.max(1,...series.map(s=>s.count));
  const plot = useMemo(() => {
    const values = series.flatMap(s=>s.rows.flatMap(r=>{const v=metricValue(r,metric);return v===null?[]:[v];}));
    if (!values.length) return null;
    const lo = values.reduce((a,b)=>Math.min(a,b)), hi=values.reduce((a,b)=>Math.max(a,b));
    const pad=Math.max((hi-lo)*.13,metric==="lapTime" ? .05 : .03);
    return {min:Math.max(0,lo-pad),max:hi+pad};
  },[series,metric]);
  const hasPlot = plot !== null;
  useEffect(()=>{
    const el=canvas.current;
    if(!el) return;
    const resize=()=>{const bounds=el.getBoundingClientRect();setDimensions({width:bounds.width,height:bounds.height});};
    resize();
    const ro=new ResizeObserver(resize);
    ro.observe(el);
    return ()=>ro.disconnect();
  },[hasPlot]);
  const left=dimensions.width<400?58:76, right=18, top=18, bottom=34;
  useEffect(()=>{
    const el=canvas.current;
    if(!el||!plot||dimensions.width<100||dimensions.height<80)return;
    const dpr=Math.min(window.devicePixelRatio||1,2);
    const {width:w,height:h}=dimensions;
    el.width=Math.round(w*dpr);el.height=Math.round(h*dpr);
    const ctx=el.getContext("2d");if(!ctx)return;
    ctx.scale(dpr,dpr);
    const pw=w-left-right,ph=h-top-bottom;
    const x=(i:number)=>left+(maxCount===1?pw/2:i/(maxCount-1)*pw);
    const y=(v:number)=>top+(plot.max-v)/(plot.max-plot.min)*ph;
    ctx.font="11px system-ui, sans-serif";ctx.textBaseline="middle";
    for(let i=0;i<=4;i++){
      const v=plot.min+(plot.max-plot.min)*i/4, yy=y(v);
      ctx.strokeStyle="#2c2c2c";ctx.beginPath();ctx.moveTo(left,yy);ctx.lineTo(w-right,yy);ctx.stroke();
      ctx.fillStyle="#a6a6a6";ctx.textAlign="right";ctx.fillText(metric==="lapTime"?formatTime(v):v.toFixed(2)+" L",left-8,yy);
    }
    const ticks=new Set(Array.from({length:Math.min(maxCount,7)},(_,i)=>Math.round(i*(maxCount-1)/Math.max(1,Math.min(maxCount,7)-1))));
    for(const i of ticks){ctx.strokeStyle="#242424";ctx.beginPath();ctx.moveTo(x(i),top);ctx.lineTo(x(i),h-bottom);ctx.stroke();ctx.textAlign="center";ctx.fillStyle="#a6a6a6";ctx.fillText(String(i+1),x(i),h-bottom+17);}
    ctx.save();ctx.beginPath();ctx.rect(left-1,top-2,pw+2,ph+4);ctx.clip();
    for(const [seriesIndex,s] of series.entries()){
      const points=s.rows.map(r=>({index:r.index,value:metricValue(r,metric)}));
      const valid=points.filter((p):p is {index:number;value:number}=>p.value!==null);
      if(showAverage&&valid.length){
        const avg=valid.reduce((sum,p)=>sum+p.value,0)/valid.length;
        ctx.strokeStyle=s.color;ctx.globalAlpha=.45;ctx.setLineDash([2,5]);ctx.beginPath();ctx.moveTo(left,y(avg));ctx.lineTo(w-right,y(avg));ctx.stroke();ctx.setLineDash([]);ctx.globalAlpha=1;
      }
      ctx.strokeStyle=s.color;ctx.lineWidth=2;ctx.setLineDash(seriesIndex===1?[6,4]:[]);ctx.beginPath();let previous=-2;
      for(const p of valid){if(p.index===previous+1)ctx.lineTo(x(p.index),y(p.value));else ctx.moveTo(x(p.index),y(p.value));previous=p.index;}ctx.stroke();ctx.setLineDash([]);
      // Timing classifications are local to this recording, never official sector results.
      const timingColors=metric==="lapTime"&&series.length===1?lapTimingColors(valid):null;
      for(const p of valid){
        if(valid.length<=180||p.index===position||timingColors?.get(p.index)==="best"){
          const timing=timingColors?.get(p.index);
          ctx.fillStyle=timing?TIMING[timing].color:s.color;
          ctx.beginPath();ctx.arc(x(p.index),y(p.value),p.index===position?5:timing?3:2,0,Math.PI*2);ctx.fill();
        }
      }
    }
    ctx.strokeStyle="#b4b4b4";ctx.lineWidth=1;ctx.setLineDash([3,4]);ctx.beginPath();ctx.moveTo(x(position),top);ctx.lineTo(x(position),h-bottom);ctx.stroke();ctx.restore();
  },[series,metric,position,showAverage,dimensions,plot,maxCount,left,right,top,bottom]);
  if(!plot)return <div className="tcs-analysis-no-chart">No included {metric==="lapTime"?"lap time":"fuel"} samples.</div>;
  function pointAt(clientX:number){
    const el=canvas.current;if(!el)return;
    const box=el.getBoundingClientRect();
    const fraction=(clientX-box.left-left)/Math.max(1,box.width-left-right);
    onPosition(Math.max(0,Math.min(maxCount-1,Math.round(fraction*(maxCount-1)))));
  }
  return <div className="tcs-analysis-plot">
    <canvas ref={canvas} tabIndex={0} aria-label={(metric==="lapTime"?"Lap time":"Fuel consumption")+" by recording order. Use left and right arrows to inspect laps."}
      onPointerMove={e=>{if(e.pointerType==="mouse")pointAt(e.clientX);}} onPointerDown={e=>pointAt(e.clientX)}
      onKeyDown={e=>{if(e.key==="ArrowLeft"||e.key==="ArrowRight"){e.preventDefault();onPosition(Math.max(0,Math.min(maxCount-1,position+(e.key==="ArrowLeft"?-1:1))));}}}/>
    <div className="tcs-axis-name">RECORD ORDER · COMPLETE LAP RECORDS</div>
    {metric==="lapTime"&&series.length===1&&<div className="tcs-timing-key" aria-label="Recording lap timing colors">
      {(["slower","improved","best","baseline"] as const).map(key=><span key={key}><i style={{background:TIMING[key].color}}/>{TIMING[key].label}</span>)}
    </div>}
  </div>;
}

function sessionLabel(s:AnalysisSession){
  const d=recordingDisplay(s.file_name);
  return [s.team_members?.full_name??"Team member",LABELS[s.session_type]??s.session_type,
    d ? [d.track,d.car,d.recorded].join(" · ") : s.file_name].join(" · ");
}
function RecordTiming({rows,position}:{rows:AnalysisLap[];position:number}){
  const timing=lapTimingColors(rows.flatMap(r=>{
    const value=metricValue(r,"lapTime");
    return value===null?[]:[{index:r.index,value}];
  })).get(position);
  return timing ? <div className="tcs-timing-selected">
    <i style={{background:TIMING[timing].color}}/><strong style={{color:TIMING[timing].color}}>{TIMING[timing].label}</strong>
  </div> : null;
}

export default function TelemetryAnalysis({sessions,scope}:{sessions:AnalysisSession[];scope:"personal"|"team"}){
  const eligible=useMemo(()=>sessions.filter(s=>realSession(s)&&s.review_status!=="rejected"&&(scope==="personal"||s.review_status==="verified")&&analysisRows(s).some(r=>r.eligible)),[sessions,scope]);
  const [primaryId,setPrimaryId]=useState("");
  const [compareId,setCompareId]=useState("");
  const [metric,setMetric]=useState<Metric>("lapTime");
  const [position,setPosition]=useState(0);
  const [showAverage,setShowAverage]=useState(true);
  const primary=eligible.find(s=>s.id===primaryId)??eligible[0];
  const candidates=eligible.filter(s=>s.id!==primary?.id&&s.session_type===primary?.session_type);
  const secondary=candidates.find(s=>s.id===compareId);
  const plotted=useMemo(()=>[primary,secondary].filter((s):s is AnalysisSession=>!!s).map((s,i)=>({
    session:s,name:scope==="team"&&s.session_type!=="event_solo_practice"?"Uploader: "+(s.team_members?.full_name??"Team member"):s.team_members?.full_name??"Driver",
    rows:analysisRows(s),color:metricColor(metric,i),count:Array.isArray(s.laps)?s.laps.length:0,
  })),[primary,secondary,scope,metric]);
  const maxCount=Math.max(1,...plotted.map(s=>s.count));
  const selected=Math.min(position,maxCount-1);
  const totals=plotted.map(s=>stats(s.rows));
  const a=totals[0],b=totals[1];
  const diff=(x:number|null,y:number|null)=>x===null||y===null?null:y-x;
  const compareRows=a&&b?[
    {label:"BEST LAP",a:a.best,b:b.best,format:(v:number|null)=>valueText(v,"lapTime"),unit:"s"},
    {label:"AVERAGE LAP",a:a.avg,b:b.avg,format:(v:number|null)=>valueText(v,"lapTime"),unit:"s"},
    {label:"CONSISTENCY (SD)",a:a.spread,b:b.spread,format:(v:number|null)=>v===null?"—":v.toFixed(3)+" s",unit:"s"},
    {label:"FUEL / LAP",a:a.fuelAvg,b:b.fuelAvg,format:(v:number|null)=>valueText(v,"fuelUsed"),unit:"L"},
  ]:[];
  return <section className="tcs-analysis" aria-label="Telemetry analysis">
    <header className="tcs-analysis-header"><div><h2>TELEMETRY ANALYSIS.</h2><p>{scope==="team"?"Verified event recordings only":"Your saved solo sessions · preliminary unless verified"}</p></div></header>
    {!primary?<div className="tcs-analysis-empty"><strong>No eligible telemetry yet.</strong><p>{scope==="team"?"Import and verify a real event recording with included on-track laps.":"Import an actual .ibt recording under Telemetry and save it as Solo Race or Solo Practice."}</p></div>:<>
      <div className="tcs-analysis-selects">
        <label><span>SESSION A</span><select value={primary.id} onChange={e=>{setPrimaryId(e.target.value);setCompareId("");setPosition(0);}}>{eligible.map(s=><option key={s.id} value={s.id}>{sessionLabel(s)}</option>)}</select></label>
        <label><span>COMPARE SESSION B</span><select value={secondary?.id??""} onChange={e=>{setCompareId(e.target.value);setPosition(0);}}><option value="">{candidates.length?"Select comparison":"No matching category available"}</option>{candidates.map(s=><option key={s.id} value={s.id}>{sessionLabel(s)}</option>)}</select></label>
      </div>
      {scope==="personal"&&<p className="tcs-analysis-note">Choose comparable recordings yourself: track, configuration, car, conditions and setup are not verified by these saved data.</p>}
      {scope==="team"&&secondary&&primary.session_type!=="event_solo_practice"&&<p className="tcs-analysis-note">Shared-car recordings may include multiple drivers. Comparison is by recording/uploader, not an individual driver ranking.</p>}
      {plotted.map((s,i)=>{const t=totals[i];return <div key={s.session.id} className="tcs-analysis-session">
        <div className="tcs-analysis-session-label"><i style={{background:s.color}}/><strong>{i===0?"A":"B"} · {s.name}</strong><span>{s.session.review_status==="verified"?"Verified":s.session.review_status==="unverified"?"Unverified":s.session.review_status} · {t.count} included laps</span></div>
        <div className="tcs-analysis-metrics">
          <div><span>BEST LAP</span><strong style={{color:t.best===null?undefined:TIMING.best.color}}>{valueText(t.best,"lapTime")}</strong></div>
          <div><span>AVERAGE LAP</span><strong>{valueText(t.avg,"lapTime")}</strong></div>
          <div><span>CONSISTENCY</span><strong>{t.spread===null?"—":t.spread.toFixed(3)+" s"}</strong><small>Standard deviation</small></div>
          <div><span>FUEL / LAP</span><strong>{valueText(t.fuelAvg,"fuelUsed")}</strong><small>{t.fuelCount} samples</small></div>
        </div>
      </div>;})}
      <div className="tcs-analysis-chart-heading"><div className="tcs-analysis-tabs" role="group" aria-label="Chart metric"><button type="button" aria-pressed={metric==="lapTime"} onClick={()=>setMetric("lapTime")}>LAP TIMES</button><button type="button" aria-pressed={metric==="fuelUsed"} onClick={()=>setMetric("fuelUsed")}>FUEL USAGE</button></div>
      <label className="tcs-analysis-average"><input type="checkbox" checked={showAverage} onChange={e=>setShowAverage(e.target.checked)}/> Show averages</label></div>
      <Chart series={plotted} metric={metric} position={selected} onPosition={setPosition} showAverage={showAverage}/>
      <div className="tcs-analysis-legend">{plotted.map((s,i)=><span key={s.session.id}><i className={i===1?"tcs-analysis-comparison-line":undefined} style={{background:s.color,color:s.color}}/>{i===0?"A":"B"} · {s.name}</span>)}{showAverage&&<span><i className="tcs-analysis-dash"/>Session average (dotted)</span>}</div>
      <div className="tcs-analysis-inspector">
        <div className="tcs-analysis-inspector-top"><h3>RECORD {String(selected+1).padStart(2,"0")}</h3><div><button type="button" aria-label="Previous record" disabled={selected===0} onClick={()=>setPosition(selected-1)}>←</button><input type="range" min={1} max={maxCount} value={selected+1} aria-label="Inspect recording order" disabled={maxCount===1} onChange={e=>setPosition(Number(e.target.value)-1)}/><button type="button" aria-label="Next record" disabled={selected===maxCount-1} onClick={()=>setPosition(selected+1)}>→</button><span>{selected+1}/{maxCount}</span></div></div>
        {metric==="lapTime"&&plotted.length===1&&<RecordTiming rows={plotted[0].rows} position={selected}/>}
        {plotted.map((s,i)=>{const r=s.rows.find(r=>r.index===selected);return <div key={s.session.id} className="tcs-analysis-record"><strong style={{color:s.color}}>{i===0?"A":"B"}</strong><span>{r?"Lap "+r.lap:"No record"}</span><span>{r?valueText(r.lapTime,"lapTime"):"—"}</span><span>{r?valueText(r.fuelUsed,"fuelUsed"):"—"}</span><span className={r?.eligible?"":"tcs-analysis-muted"}>{r?(r.reason||"Included"):"Missing / invalid"}</span></div>})}
      </div>
      {secondary&&<div className="tcs-analysis-comparison"><h3>SESSION COMPARISON.</h3><div className="tcs-analysis-table-wrap"><table><thead><tr><th>Metric</th><th>Session A</th><th>Session B</th><th>B − A</th></tr></thead><tbody>{compareRows.map(r=><tr key={r.label}><th scope="row">{r.label}</th><td>{r.format(r.a)}</td><td>{r.format(r.b)}</td><td>{deltaText(diff(r.a,r.b),r.unit)}</td></tr>)}</tbody></table></div></div>}
      <p className="tcs-analysis-note">Charts preserve recording order; pit, excluded, invalid and unknown-status records leave gaps. Different recordings are not aligned by track distance. Context and conditions can affect comparisons.</p>
    </>}
  </section>;
}

// Diagnostic preview follows the current review draft. It never contributes to
// the verified team comparison and does not write to the database.
export function SessionChartPreview({session}:{session:AnalysisSession}){
  const [metric,setMetric]=useState<Metric>("lapTime");
  const [position,setPosition]=useState(0);
  const rows=useMemo(()=>analysisRows(session),[session]);
  const count=Array.isArray(session.laps)?session.laps.length:0;
  const selected=Math.max(0,Math.min(position,count-1));
  const series=useMemo(()=>[{name:"Recording",rows,color:metricColor(metric),count}],[rows,count,metric]);
  const row=rows.find(r=>r.index===selected);
  if(!realSession(session))return null;
  return <section className="tcs-analysis tcs-analysis-preview" aria-label="Session review chart">
    <header className="tcs-analysis-header"><div><h3>LAP REVIEW CHART.</h3><p>Recording preview · uses current lap exclusions · not a verified comparison</p></div></header>
    <div className="tcs-analysis-tabs" role="group" aria-label="Review chart metric"><button type="button" aria-pressed={metric==="lapTime"} onClick={()=>setMetric("lapTime")}>LAP TIMES</button><button type="button" aria-pressed={metric==="fuelUsed"} onClick={()=>setMetric("fuelUsed")}>FUEL USAGE</button></div>
    <Chart series={series} metric={metric} position={selected} onPosition={setPosition} showAverage={true}/>
    <div className="tcs-analysis-inspector">
      <div className="tcs-analysis-inspector-top"><h3>RECORD {count?selected+1:0}</h3><div><button type="button" aria-label="Previous record" disabled={selected===0} onClick={()=>setPosition(selected-1)}>←</button><button type="button" aria-label="Next record" disabled={selected>=count-1} onClick={()=>setPosition(selected+1)}>→</button></div></div>
      {metric==="lapTime"&&<RecordTiming rows={rows} position={selected}/>}
      <div className="tcs-analysis-record"><strong style={{color:metricColor(metric)}}>A</strong><span>{row?"Lap "+row.lap:"No record"}</span><span>{row?valueText(row.lapTime,"lapTime"):"—"}</span><span>{row?valueText(row.fuelUsed,"fuelUsed"):"—"}</span><span>{row?(row.reason||"Included"):"Missing / invalid"}</span></div>
    </div>
  </section>;
}
