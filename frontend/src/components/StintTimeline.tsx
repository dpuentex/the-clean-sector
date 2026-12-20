import { useState } from "react";
import type { AvailabilityState } from "./DriverAvailability";
import "../styles/stint-timeline.css";

type Stint = {
  number: number; start: number; end: number; laps: number;
  cumulativeLaps: number; fuelAdded: number; fuelStart: number; fuelEnd: number;
};
type Driver = { id: string; full_name: string };
type Status = "unassigned" | "unknown" | "no_start" | "available" | "conflict";
type Props = {
  stints: Stint[];
  drivers: Driver[];
  names: Map<string, string>;
  assignments: Record<number, string | null>;
  statuses: Map<number, Status>;
  availability: AvailabilityState;
  raceStartAt: string | null;
  showLocalTimes: boolean;
  canManage: boolean;
  busy: boolean;
  onAssign: (numbers: number[], driver: string) => Promise<void>;
};

const COLORS = ["#e2e2e2", "#65dca2", "#e9c85c", "#71b8f5", "#f697b6", "#f39c68", "#71d4df", "#bacd82"];
const LABELS: Record<Status, string> = {
  unassigned: "Unassigned", unknown: "Availability unknown", no_start: "Race start not set",
  available: "Available", conflict: "Outside availability",
};
function elapsed(seconds: number) {
  const s = Math.max(0, Math.round(seconds));
  return String(Math.floor(s / 3600)).padStart(2, "0") + ":" +
    String(Math.floor(s / 60) % 60).padStart(2, "0") + ":" + String(s % 60).padStart(2, "0");
}
function localTime(at: number) {
  return new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(at);
}
function clockHour(hour: number) { return String(hour).padStart(2, "0") + ":00"; }

export default function StintTimeline({ stints, drivers, names, assignments, statuses, availability,
  raceStartAt, showLocalTimes, canManage, busy, onAssign }: Props) {
  const [zoom, setZoom] = useState(1);
  const [selected, setSelected] = useState(1);
  const [showWindows, setShowWindows] = useState(true);
  const [simHour, setSimHour] = useState("");
  const total = stints[stints.length - 1]?.end ?? 0;
  const startMs = raceStartAt ? Date.parse(raceStartAt) : NaN;
  const hasClock = Number.isFinite(startMs);
  const roster = [...new Set([...drivers.map(d => d.id), ...stints.map(s => assignments[s.number]).filter((id): id is string => Boolean(id))])].sort();
  const colors = new Map(roster.map((id, i) => [id, COLORS[i % COLORS.length]]));
  const active = stints.find(s => s.number === selected) ?? stints[0];
  const totals = new Map<string, number>();
  stints.forEach(s => { const id = assignments[s.number]; if (id) totals.set(id, (totals.get(id) ?? 0) + s.end - s.start); });
  const driving = stints.reduce((sum, s) => sum + s.end - s.start, 0);
  const assigned = [...totals.values()].reduce((a,b) => a+b,0);
  const count = stints.filter(s => assignments[s.number]).length;
  const conflicts = [...statuses.values()].filter(s => s === "conflict").length;
  const pitCount = Math.max(0, stints.length - 1);
  const formatTime = (sec: number) => hasClock && showLocalTimes ? localTime(startMs + sec * 1000) : elapsed(sec);
  const rulerTime = (sec: number) => hasClock && showLocalTimes
    ? new Intl.DateTimeFormat(undefined, {hour:"2-digit",minute:"2-digit",hourCycle:"h23"}).format(startMs+sec*1000)
    : elapsed(sec).slice(0,5);
  const pct = (s: number) => (s / total * 100) + "%";
  const pos = (a: number, b: number) => ({ left: pct(a), width: pct(b-a) });
  const step = total > 24 * 3600 ? 6 * 3600 : total > 12 * 3600 ? 4 * 3600 : total > 6 * 3600 ? 2 * 3600 : total > 2 * 3600 ? 3600 : total > 3600 ? 1800 : total > 1800 ? 900 : 300;
  const ticks = Array.from({ length: Math.floor(total / step) + 1 }, (_, i) => i * step).filter(t => t === 0 || total-t > step * .4);
  const windows = availability.ready && hasClock ? availability.windows : [];
  const phases: { a: number; b: number; night: boolean; hour: number }[] = [];
  if (simHour !== "" && total > 0) {
    let p = 0;
    while (p < total) {
      const hour = (Number(simHour) + p/3600) % 24;
      const night = hour < 6 || hour >= 18;
      const next = hour < 6 ? 6 : hour < 18 ? 18 : 30;
      const b = Math.min(total, p + (next-hour)*3600);
      phases.push({a:p,b,night,hour:Math.floor(hour)});
      if (b <= p) break;
      p = b;
    }
  }
  if (!active || total <= 0) return null;
  const activeId = assignments[active.number] ?? "";
  const currentIndex = stints.findIndex(s => s.number === active.number);
  const activeStatus = statuses.get(active.number) ?? "unknown";
  const selectStint = (number: number) => setSelected(number);

  return (
    <section className="tcs-stint-map" aria-label="Interactive race timeline">
      <header className="tcs-stint-head">
        <div><h3>RACE TIMELINE.</h3><p>Projected fuel stints · {elapsed(total)} elapsed</p></div>
        <div className="tcs-stint-zoom" role="group" aria-label="Timeline zoom">
          {[1,2,4].map(z => <button key={z} type="button" aria-pressed={zoom === z} onClick={() => setZoom(z)}>{z === 1 ? "FIT" : z + "×"}</button>)}
        </div>
      </header>
      <div className="tcs-stint-metrics">
        <div><span>ASSIGNED</span><strong>{count}/{stints.length}</strong><small>{elapsed(assigned)} driving</small></div>
        <div><span>UNASSIGNED</span><strong>{stints.length-count}</strong><small>{elapsed(Math.max(0,driving-assigned))} driving</small></div>
        <div><span>PROJECTED STOPS</span><strong>{pitCount}</strong><small>{elapsed(Math.max(0,total-driving))} modeled gaps</small></div>
        <div><span>CONFLICTS</span><strong className={conflicts ? "tcs-stint-warning" : ""}>{availability.ready && hasClock ? conflicts : "—"}</strong><small>{[...statuses.values()].filter(s => s === "unknown" || s === "no_start").length} unconfirmed stints</small></div>
      </div>
      <div className="tcs-stint-legend">
        {roster.map(id => <span key={id}><i style={{background:colors.get(id)}}/>{names.get(id) ?? "Unavailable member"}</span>)}
        <span><i className="tcs-legend-unassigned"/>Unassigned</span><span><i className="tcs-legend-conflict"/>Conflict</span><span><i className="tcs-legend-pit"/>Pit stop</span>
      </div>
      <div className="tcs-stint-tools">
        <label><input type="checkbox" checked={showWindows} onChange={e => setShowWindows(e.target.checked)}/> Driver availability lanes</label>
        <label>Simulated start hour <select value={simHour} onChange={e => setSimHour(e.target.value)}><option value="">Not set</option>{Array.from({length:24},(_,h) => <option key={h} value={h}>{clockHour(h)}</option>)}</select></label>
      </div>
      <div className="tcs-stint-scroll" tabIndex={0} role="region" aria-label="Scrollable race timeline">
        <div className="tcs-stint-grid" style={{width: (zoom * 100) + "%"}}>
          <div className="tcs-stint-row"><div className="tcs-stint-row-label">{hasClock && showLocalTimes ? "LOCAL TIME" : "ELAPSED"}</div>
            <div className="tcs-stint-ruler">{ticks.map(t => <span key={t} title={formatTime(t)} style={{left:pct(t)}}>{rulerTime(t)}</span>)}<span className="tcs-stint-end" title={formatTime(total)}>FINISH</span></div></div>
          {phases.length > 0 && <div className="tcs-stint-row"><div className="tcs-stint-row-label">SIM LIGHT</div><div className="tcs-stint-phase">{phases.map(p => <div key={p.a} className={p.night ? "night" : "day"} style={pos(p.a,p.b)} title={clockHour(p.hour) + " · approximate " + (p.night ? "night" : "day")}>{p.night ? "NIGHT" : "DAY"}</div>)}</div></div>}
          <div className="tcs-stint-row"><div className="tcs-stint-row-label">DRIVING</div><div className="tcs-stint-track">
            {ticks.map(t => <i className="tcs-stint-gridline" key={t} style={{left:pct(t)}}/>)}
            {stints.map((s,i) => {
              const id = assignments[s.number]; const status = statuses.get(s.number);
              const title = "Stint " + s.number + " · " + (id ? names.get(id) ?? "Unavailable member" : "Unassigned") + " · " + elapsed(s.end-s.start) + " · " + LABELS[status ?? "unknown"];
              return <button type="button" key={s.number} className={"tcs-stint-block" + (!id ? " unassigned" : "") + (status === "conflict" ? " conflict" : "") + (active.number === s.number ? " selected" : "")}
                style={{...pos(s.start,s.end),backgroundColor:id ? colors.get(id) : undefined}} title={title} aria-label={title} aria-pressed={active.number === s.number} onClick={() => selectStint(s.number)} tabIndex={i === currentIndex ? 0 : -1}
                onKeyDown={e => { if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return; e.preventDefault(); const next=stints[currentIndex+(e.key==="ArrowLeft"?-1:1)]; if(next){selectStint(next.number); const target=e.key==="ArrowLeft"?e.currentTarget.previousElementSibling:e.currentTarget.nextElementSibling; if(target instanceof HTMLElement) target.focus();} }}>
                <span>{s.number}</span>
              </button>;
            })}
          </div></div>
          <div className="tcs-stint-row"><div className="tcs-stint-row-label">PIT STOPS</div><div className="tcs-stint-pit-track">{stints.slice(1).map((s,i) => <i key={s.number} style={{left:pct(stints[i].end)}} title={"Stop " + (i+1) + " · " + elapsed(s.start-stints[i].end) + " · " + s.fuelAdded.toFixed(1) + " L"} />)}</div></div>
          {showWindows && roster.map(id => {
            const spans = windows.filter(w => w.driver_id === id).map(w => ({a:Math.max(0,(Date.parse(w.available_from)-startMs)/1000), b:Math.min(total,(Date.parse(w.available_until)-startMs)/1000),id:w.id})).filter(w => w.b>w.a);
            return <div className="tcs-stint-row" key={id}><div className="tcs-stint-row-label tcs-stint-driver-label" title={names.get(id)}><i style={{background:colors.get(id)}}/>{names.get(id) ?? "Unavailable member"}</div>
              <div className="tcs-stint-lane">
                {ticks.map(t => <i className="tcs-stint-gridline" key={t} style={{left:pct(t)}}/>)}
                {spans.map(w => <div className="tcs-stint-window" key={w.id} style={pos(w.a,w.b)} title={formatTime(w.a) + " – " + formatTime(w.b)}/>)}
                {stints.filter(s => assignments[s.number] === id).map(s => <button type="button" key={s.number} tabIndex={-1} className={"tcs-stint-duty" + (statuses.get(s.number)==="conflict" ? " conflict" : "")} style={{...pos(s.start,s.end),backgroundColor:colors.get(id)}} title={"View stint "+s.number} onClick={() => selectStint(s.number)}/>)}
              </div></div>;
          })}
        </div>
      </div>
      <p className="tcs-stint-help">Select a stint to inspect or assign it. {zoom > 1 ? "Scroll horizontally to explore." : "Zoom in for shorter stints."} {showWindows && (availability.ready && hasClock ? "Outlined green windows = submitted availability; colored segments = planned driving. Empty lanes do not confirm unavailability." : "Save the real race start and load availability to see submitted windows.")}</p>
      {simHour !== "" && <p className="tcs-stint-help">Sim light is a preview only, using 1× time and 06:00–18:00 as daytime. It is not saved or based on actual track sunrise/set.</p>}
      <div className="tcs-stint-inspector">
        <div className="tcs-stint-inspector-head"><h4>STINT {String(active.number).padStart(2,"0")}</h4>
          <span className={"tcs-stint-status "+activeStatus}>{LABELS[activeStatus]}</span>
          <div className="tcs-stint-nav">
            <button type="button" disabled={currentIndex===0} onClick={()=>selectStint(stints[currentIndex-1].number)} aria-label="Previous stint">←</button>
            <select aria-label="Inspect stint" value={active.number} onChange={e=>selectStint(Number(e.target.value))}>{stints.map(s=><option key={s.number} value={s.number}>Stint {s.number}</option>)}</select>
            <button type="button" disabled={currentIndex===stints.length-1} onClick={()=>selectStint(stints[currentIndex+1].number)} aria-label="Next stint">→</button>
          </div>
        </div>
        <div className="tcs-stint-details">
          <div><span>DRIVER</span>{canManage ? <select aria-label={"Assign driver to stint "+active.number} value={activeId} disabled={busy} onChange={e=>void onAssign([active.number],e.target.value)}><option value="">Unassigned</option>{activeId&&!drivers.some(d=>d.id===activeId)&&<option value={activeId} disabled>{names.get(activeId)??"Unavailable member"}</option>}{drivers.map(d=><option key={d.id} value={d.id}>{d.full_name}</option>)}</select> : <strong>{activeId ? names.get(activeId) ?? "Unavailable member" : "Unassigned"}</strong>}</div>
          <div><span>RACE WINDOW</span><strong>{formatTime(active.start)} – {formatTime(active.end)}</strong><small>{elapsed(active.end-active.start)} driving</small></div>
          <div><span>LAPS</span><strong>{active.laps}</strong><small>{active.cumulativeLaps} total</small></div>
          <div><span>FUEL</span><strong>{active.fuelStart.toFixed(1)} → {active.fuelEnd.toFixed(1)} L</strong><small>{active.number===1?"Starting tank":active.fuelAdded.toFixed(1)+" L refuel before stint"}</small></div>
        </div>
      </div>
      <div className="tcs-stint-balance"><h4>DRIVING TIME DISTRIBUTION</h4>
        <div className="tcs-stint-share" aria-label="Share of projected driving time">{roster.filter(id=>(totals.get(id)??0)>0).map(id=><div key={id} style={{flex:totals.get(id)??0,background:colors.get(id)}} title={(names.get(id)??"Unavailable member")+" · "+elapsed(totals.get(id)??0)}/>)}{driving-assigned>0 && <div className="unassigned" style={{flex:Math.max(0,driving-assigned)}} title={"Unassigned · "+elapsed(driving-assigned)}/>}</div>
        <div className="tcs-stint-balance-list">{roster.map(id=><span key={id}><i style={{background:colors.get(id)}}/>{names.get(id)??"Unavailable member"} <b>{elapsed(totals.get(id)??0)}</b></span>)}<span><i className="tcs-legend-unassigned"/>Unassigned <b>{elapsed(Math.max(0,driving-assigned))}</b></span></div>
      </div>
    </section>
  );
}
