import { useEffect, useMemo, useState } from "react";
import { supabase } from "../lib/supabase";
import { formatTime } from "../lib/telemetryAnalysis";
import { carLabel, eligibleRecord, parseRecordingName, prepareRecords, selectRecords, sessionTypes, summarizeRecords } from "../lib/performanceModel";
import type { PerformanceRecord } from "../lib/performanceModel";
import "../styles/performance-center.css";

const LIMIT = 100;
const time = (value: number | null | undefined) => value == null ? "—" : formatTime(value);
const signedSeconds = (value: number) => (value > 0 ? "+" : value < 0 ? "−" : "") + Math.abs(value).toFixed(3) + " s";

export default function PerformanceCenter({ memberId }: { memberId: string }) {
  const [records, setRecords] = useState<PerformanceRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [limited, setLimited] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const [carChoice, setCar] = useState("");
  const [trackChoice, setTrack] = useState("");
  const [typeChoice, setType] = useState("");

  useEffect(() => {
    let cancelled = false;
    async function load() {
      setLoading(true); setError(""); setRecords([]); setLimited(false);
      try {
        // Personal only. Do not fetch or attribute other drivers' or shared-car laps.
        const { data, error } = await supabase.from("telemetry_sessions")
          .select("id, member_id, file_name, session_type, created_at, review_status, is_test, laps, excluded_lap_indices")
          .eq("member_id", memberId).eq("is_test", false)
          .in("session_type", sessionTypes.map(t => t.id))
          .neq("review_status", "rejected")
          .neq("file_name", "TCS-SYNTHETIC-test-session.ibt")
          .order("created_at", { ascending: false }).order("id", { ascending: false })
          .limit(LIMIT + 1);
        if (cancelled) return;
        if (error) throw error;
        const result = (data ?? []) as unknown as Omit<PerformanceRecord, "team_members">[];
        setLimited(result.length > LIMIT);
        setRecords(result.slice(0,LIMIT).map(row => ({...row, team_members: null})));
      } catch {
        if (!cancelled) setError("Unable to load your saved telemetry.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void load();
    return () => { cancelled = true; };
  }, [memberId, refresh]);

  const prepared = useMemo(() => prepareRecords(records), [records]);
  const unrecognized = records.filter(r => eligibleRecord(r) && !parseRecordingName(r.file_name)).length;
  const cars = Array.from(new Set(prepared.map(r => r.car)));
  const car = cars.includes(carChoice) ? carChoice : cars[0] ?? "";
  const tracks = Array.from(new Set(prepared.filter(r => r.car === car).map(r => r.track)));
  const track = tracks.includes(trackChoice) ? trackChoice : tracks[0] ?? "";
  const types = sessionTypes.filter(t => prepared.some(r => r.car === car && r.track === track && r.record.session_type === t.id));
  const type = types.some(t => t.id === typeChoice) ? typeChoice : types[0]?.id ?? "";
  const matching = useMemo(() => selectRecords(prepared, car, track, type), [prepared,car,track,type]);
  const summary = useMemo(() => summarizeRecords(matching), [matching]);
  const recent = summary.chronological.slice(-12);
  const maximumGap = summary.best == null ? 0 : recent.reduce((max,r) => Math.max(max, (r.summary.avg ?? summary.best!) - summary.best!), 0);

  return (
    <section className="perf-center" aria-label="Personal performance">
      <div className="perf-toolbar">
        <p>{limited ? "Latest 100 candidate uploads" : records.length + " saved recordings loaded"} · personal account only</p>
        <button type="button" onClick={() => setRefresh(n=>n+1)} disabled={loading}>{loading ? "Loading…" : "Refresh ↻"}</button>
      </div>
      {loading ? <div className="perf-panel" role="status">Loading your saved lap records…</div>
      : error ? <div className="perf-panel" role="alert">{error} <button type="button" onClick={() => setRefresh(n=>n+1)}>Retry</button></div>
      : <>
        {unrecognized > 0 && <p className="perf-note">{unrecognized} recording{unrecognized===1?"":"s"} excluded: car and track could not be identified from the original iRacing filename. Those sessions remain available in session history.</p>}
        {cars.length === 0 ? <div className="perf-panel"><h2>No matching personal recordings.</h2><p>Save a solo practice or solo race with its original iRacing filename, or use a verified event solo test.</p></div> : <>
          <div className="perf-filters">
            <label>Car<select value={car} onChange={e=>{setCar(e.target.value);setTrack("");setType("");}}>
              {cars.map(c=><option key={c} value={c}>{carLabel(c)}</option>)}
            </select></label>
            <label>Circuit / configuration<select value={track} onChange={e=>{setTrack(e.target.value);setType("");}}>
              {tracks.map(t=><option key={t} value={t}>{t}</option>)}
            </select></label>
            <label>Session type<select value={type} onChange={e=>setType(e.target.value)}>
              {types.map(t=><option key={t.id} value={t.id}>{t.label}</option>)}
            </select></label>
          </div>
          <p className="perf-note">Car and circuit are inferred from recording names. {type.startsWith("general_") ? "Personal results may include unverified sessions." : "Verified event solo tests only."} Conditions and setups may differ. Excludes pit, unknown-status, manually excluded and synthetic test data.</p>
          <div className="perf-metrics">
            <article className="perf-metric perf-best"><span>Best saved lap</span><strong>{time(summary.best)}</strong><small>{summary.bestRecord?.recorded.slice(0,10) ?? "No included laps"}</small></article>
            <article className="perf-metric"><span>Average lap</span><strong>{time(summary.avg)}</strong><small>Lap-weighted average</small></article>
            <article className="perf-metric"><span>Consistency</span><strong>{summary.spread == null ? "—" : summary.spread.toFixed(3) + " s"}</strong><small>Population standard deviation</small></article>
            <article className="perf-metric"><span>Fuel / lap</span><strong>{summary.fuelAvg == null ? "—" : summary.fuelAvg.toFixed(2) + " L"}</strong><small>{summary.fuelCount} fuel samples</small></article>
            <article className="perf-metric"><span>Included laps</span><strong>{summary.count}</strong><small>{summary.sessions} contributing / {matching.length} matching sessions</small></article>
          </div>
          {summary.count === 0 ? <div className="perf-panel">No usable on-track laps in the selected recordings. Review the saved session exclusions in Solo Data or Team Event Data.</div> : <>
            <div className="perf-panel">
              <div className="perf-panel-head"><div><h2>PACE DEVELOPMENT.</h2><p>Last {recent.length} contributing sessions, ordered by recording timestamp. Bars show each session’s gap to the best included lap.</p></div>
                <div className="perf-delta"><span>Latest vs first saved best</span><strong className={summary.change == null ? "" : summary.change < 0 ? "perf-faster" : summary.change > 0 ? "perf-slower" : ""}>{summary.change == null ? "—" : signedSeconds(summary.change)}</strong></div>
              </div>
              <div className="perf-legend"><span><i/>Best lap</span><span><i/>Average lap</span></div>
              <div className="perf-trend">
                {recent.map(r => {
                  const bestGap = (r.summary.best ?? 0) - (summary.best ?? 0);
                  const avgGap = (r.summary.avg ?? 0) - (summary.best ?? 0);
                  const width = (gap:number) => maximumGap > 0 ? Math.max(0,Math.min(100,gap/maximumGap*100)) + "%" : "0%";
                  return <div key={r.record.id} className="perf-trend-row">
                    <span className="perf-date">{r.recorded.slice(0,10)}<small>{r.recorded.slice(11,16)}</small></span>
                    <div className="perf-bars" aria-label={"Best gap " + signedSeconds(bestGap) + ", average gap " + signedSeconds(avgGap)}>
                      <div><i style={{width:width(bestGap)}}/></div><div><i style={{width:width(avgGap)}}/></div>
                    </div><span className="perf-gap">{signedSeconds(bestGap)}<small>{signedSeconds(avgGap)}</small></span>
                  </div>;
                })}
              </div>
            </div>
            <div className="perf-panel">
              <div className="perf-panel-head"><div><h2>SESSION BREAKDOWN.</h2><p>Complete included laps from each matching saved recording.</p></div><span>{matching.length} recordings</span></div>
              <div className="perf-table-wrap" role="region" aria-label="Session performance results" tabIndex={0}>
                <table><thead><tr><th scope="col">Recorded (filename)</th><th scope="col">Best</th><th scope="col">Average</th><th scope="col">Consistency</th><th scope="col">Fuel / lap</th><th scope="col">Laps</th><th scope="col">Review</th></tr></thead>
                  <tbody>{matching.slice().sort((a,b)=>b.recorded.localeCompare(a.recorded)).map(r=><tr key={r.record.id}>
                    <th scope="row" title={r.record.file_name}>{r.recorded}</th>
                    <td className={r.summary.best!=null && r.summary.best===summary.best?"perf-faster":undefined}>{time(r.summary.best)}</td><td>{time(r.summary.avg)}</td>
                    <td>{r.summary.spread==null?"—":r.summary.spread.toFixed(3)+" s"}</td>
                    <td>{r.summary.fuelAvg==null?"—":r.summary.fuelAvg.toFixed(2)+" L"}<small>{r.summary.fuelCount} samples</small></td>
                    <td>{r.summary.count}</td><td>{r.record.review_status}</td>
                  </tr>)}</tbody>
                </table>
              </div>
            </div>
          </>}
        </>}
      </>}
    </section>
  );
}
