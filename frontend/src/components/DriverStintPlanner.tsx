import { useEffect, useRef, useState } from "react";
import { supabase } from "../lib/supabase";
import { availabilityStatus } from "./DriverAvailability";
import type { AvailabilityState } from "./DriverAvailability";

type ScheduledStint = {
  number: number;
  start: number;
  end: number;
  laps: number;
  cumulativeLaps: number;
  fuelAdded: number;
  fuelStart: number;
  fuelEnd: number;
};

type Member = {
  id: string;
  full_name: string;
  role: "admin" | "driver" | "crew";
};

type AssignmentRow = {
  stint_number: number;
  driver_id: string | null;
};

type Assignments = Record<number, string | null>;
type DriverTotal = { stints: number; laps: number; seconds: number; longestBlock: number; shortestGap: number | null };

function summarizeAssignments(stints: ScheduledStint[], assignments: Assignments) {
  const totals = new Map<string, DriverTotal>();
  let unassigned = 0;
  let unassignedSeconds = 0;
  let totalSeconds = 0;
  let previousId: string | null = null;
  let blockSeconds = 0;
  const lastEnd = new Map<string, number>();

  for (const stint of stints) {
    const seconds = stint.end - stint.start;
    totalSeconds += seconds;
    const driverId = assignments[stint.number];
    if (!driverId) {
      unassigned++;
      unassignedSeconds += seconds;
      previousId = null;
      blockSeconds = 0;
      continue;
    }
    const total = totals.get(driverId) ?? { stints: 0, laps: 0, seconds: 0, longestBlock: 0, shortestGap: null };
    if (previousId === driverId) {
      blockSeconds += seconds;
    } else {
      blockSeconds = seconds;
      const priorEnd = lastEnd.get(driverId);
      if (priorEnd !== undefined) {
        const gap = Math.max(0, stint.start - priorEnd);
        total.shortestGap = total.shortestGap === null ? gap : Math.min(total.shortestGap, gap);
      }
    }
    total.longestBlock = Math.max(total.longestBlock, blockSeconds);
    previousId = driverId;
    lastEnd.set(driverId, stint.end);
    total.stints++;
    total.laps += stint.laps;
    total.seconds += seconds;
    totals.set(driverId, total);
  }

  return { totals, unassigned, unassignedSeconds, totalSeconds };
}

function clock(seconds: number) {
  const rounded = Math.round(seconds);
  return String(Math.floor(rounded / 3600)).padStart(2, "0") + ":" +
    String(Math.floor(rounded / 60) % 60).padStart(2, "0") + ":" +
    String(rounded % 60).padStart(2, "0");
}

type TimeMode = "local" | "utc";

function startInputValue(iso: string | null, mode: TimeMode) {
  if (!iso) return "";
  const date = new Date(iso);
  if (!Number.isFinite(date.getTime())) return "";
  if (mode === "utc") return date.toISOString().slice(0, 19);
  const pad = (n: number) => String(n).padStart(2, "0");
  return String(date.getFullYear()).padStart(4, "0") + "-" +
    pad(date.getMonth() + 1) + "-" + pad(date.getDate()) + "T" +
    pad(date.getHours()) + ":" + pad(date.getMinutes()) + ":" + pad(date.getSeconds());
}

function parseStartInput(value: string, mode: TimeMode): string | null {
  const match = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2})?$/.test(value);
  if (!match) return null;
  const normalized = value.length === 16 ? value + ":00" : value;
  const date = new Date(normalized + (mode === "utc" ? "Z" : ""));
  if (!Number.isFinite(date.getTime())) return null;
  const iso = date.toISOString();
  // Reject nonexistent wall-clock times and dates normalized by Date.
  return startInputValue(iso, mode) === normalized ? iso : null;
}

function localScheduleTime(iso: string, elapsed: number) {
  const date = new Date(new Date(iso).getTime() + Math.round(elapsed * 1000));
  return new Intl.DateTimeFormat(undefined, {
    month: "short", day: "numeric", hour: "2-digit", minute: "2-digit",
    second: "2-digit", hourCycle: "h23", timeZoneName: "short",
  }).format(date);
}

const PAGE_SIZE = 40;
const FETCH_SIZE = 500;

function DriverStintPlanner({ strategyId, strategyName, stints, canManage, availability }: {
  strategyId: string;
  strategyName: string;
  stints: ScheduledStint[];
  canManage: boolean;
  availability: AvailabilityState;
}) {
  const [members, setMembers] = useState<Member[]>([]);
  const [assignments, setAssignments] = useState<Assignments>({});
  const [loading, setLoading] = useState(true);
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [revision, setRevision] = useState(0);
  const [page, setPage] = useState(0);
  const [rangeStart, setRangeStart] = useState("1");
  const [rangeEnd, setRangeEnd] = useState(String(Math.min(stints.length, 2)));
  const [rangeDriver, setRangeDriver] = useState("");
  const [raceStartAt, setRaceStartAt] = useState<string | null>(null);
  const [timeMode, setTimeMode] = useState<TimeMode>("local");
  const [startDraft, setStartDraft] = useState("");
  const [showLocalTimes, setShowLocalTimes] = useState(true);
  const saving = useRef(false);
  const panel = useRef<HTMLElement>(null);

  useEffect(() => {
    panel.current?.scrollIntoView({ block: "nearest" });
  }, []);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      setLoading(true); setReady(false); setError("");
      try {
        const [roster, strategy] = await Promise.all([
          supabase.from("team_members").select("id, full_name, role").order("full_name"),
          supabase.from("race_strategies").select("race_start_at").eq("id", strategyId).single(),
        ]);
        if (cancelled) return;
        if (roster.error) throw roster.error;
        if (strategy.error || !strategy.data) throw strategy.error ?? new Error("Strategy not found");
        const startAt = strategy.data.race_start_at ? new Date(strategy.data.race_start_at as string).toISOString() : null;
        const all: AssignmentRow[] = [];
        for (let offset = 0; ; offset += FETCH_SIZE) {
          const result = await supabase.from("race_strategy_stints")
            .select("stint_number, driver_id")
            .eq("strategy_id", strategyId)
            .order("stint_number")
            .range(offset, offset + FETCH_SIZE - 1);
          if (cancelled) return;
          if (result.error) throw result.error;
          const rows = (result.data ?? []) as AssignmentRow[];
          all.push(...rows);
          if (rows.length < FETCH_SIZE) break;
        }
        if (cancelled) return;
        setRaceStartAt(startAt);
        setTimeMode("local");
        setStartDraft(startInputValue(startAt, "local"));
        setMembers((roster.data ?? []) as Member[]);
        setAssignments(Object.fromEntries(all.map((row) => [row.stint_number, row.driver_id])));
        setReady(true);
      } catch {
        if (!cancelled) setError("Unable to load the saved start time, team roster or assignments. Refresh to try again.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void load();
    return () => { cancelled = true; };
  }, [strategyId, revision]);

  const drivers = members.filter((member) => member.role === "driver" || member.role === "admin");
  const driverNames = new Map(members.map((member) => [member.id, member.full_name]));
  const summary = summarizeAssignments(stints, assignments);
  const statuses = new Map(stints.map((stint) => [
    stint.number,
    availabilityStatus(availability.windows, assignments[stint.number] ?? "",
      raceStartAt, stint.start, stint.end, availability.ready),
  ]));
  const conflicts = [...statuses.values()].filter((status) => status === "conflict").length;
  const unknown = [...statuses.values()].filter((status) => status === "unknown" || status === "no_start").length;
  const statusLabels = {
    unassigned: "—", available: "Available", conflict: "Outside window",
    unknown: "Unknown", no_start: "Set race start",
  };
  const validStart = Number(rangeStart);
  const validEnd = Number(rangeEnd);
  const validRange = Number.isInteger(validStart) && Number.isInteger(validEnd) &&
    validStart >= 1 && validEnd >= validStart && validEnd <= stints.length;
  const pages = Math.max(1, Math.ceil(stints.length / PAGE_SIZE));
  const visibleStints = stints.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE);

  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone || "Local time";
  const parsedStart = parseStartInput(startDraft, timeMode);
  const localTimesVisible = Boolean(raceStartAt && showLocalTimes);
  const finishElapsed = stints.length ? stints[stints.length - 1].end : 0;

  function changeTimeMode(mode: TimeMode) {
    // Preserve the instant when switching the display/input timezone.
    setStartDraft(startInputValue(parsedStart ?? raceStartAt, mode));
    setTimeMode(mode);
  }

  async function saveStartTime(next: string | null) {
    if (!canManage || !ready || loading || saving.current) return;
    saving.current = true;
    setBusy(true); setError(""); setMessage("");
    try {
      const { data, error } = await supabase.from("race_strategies")
        .update({ race_start_at: next }).eq("id", strategyId)
        .select("race_start_at").single();
      if (error || !data) throw error ?? new Error("Strategy not updated");
      const value = data.race_start_at ? new Date(data.race_start_at as string).toISOString() : null;
      setRaceStartAt(value);
      setStartDraft(startInputValue(value, timeMode));
      setShowLocalTimes(true);
      setMessage(value ? "Race start time saved for the team." : "Race start time cleared.");
    } catch {
      setError("Unable to save the race start time. Refresh to verify the current schedule and your permissions.");
    } finally {
      saving.current = false;
      setBusy(false);
    }
  }

  async function saveAssignments(numbers: number[], driverId: string) {
    if (!canManage || !ready || loading || saving.current || !numbers.length) return;
    if (driverId && !drivers.some((driver) => driver.id === driverId)) return;
    if (numbers.some((number) => !Number.isInteger(number) || number < 1 || number > stints.length)) return;
    saving.current = true;
    setBusy(true); setError(""); setMessage("");
    try {
      const rows = numbers.map((number) => ({
        strategy_id: strategyId, stint_number: number, driver_id: driverId || null,
      }));
      const { error } = await supabase.from("race_strategy_stints")
        .upsert(rows, { onConflict: "strategy_id,stint_number" });
      if (error) throw error;
      setAssignments((old) => ({
        ...old,
        ...Object.fromEntries(rows.map((row) => [row.stint_number, row.driver_id])),
      }));
      setMessage(numbers.length === 1 ? "Stint assignment saved." : numbers.length + " stint assignments saved.");
    } catch {
      setError("Unable to save assignments. Refresh to verify the current schedule and check your permissions.");
    } finally {
      saving.current = false;
      setBusy(false);
    }
  }

  function assignRange() {
    if (!validRange || !rangeDriver) return;
    const id = rangeDriver === "__unassigned__" ? "" : rangeDriver;
    const numbers = stints.filter((stint) => stint.number >= validStart && stint.number <= validEnd)
      .map((stint) => stint.number);
    if (numbers.some((number) => assignments[number] && assignments[number] !== id) &&
        !window.confirm("Replace existing driver assignments in this range?")) return;
    void saveAssignments(numbers, id);
  }

  return (
    <section ref={panel} className="strategy-driver-planner" aria-label="Driver stint planner">
      <div className="strategy-panel-heading">
        <div>
          <h2>DRIVER STINT PLANNER.</h2>
          <p>{strategyName} · {stints.length} fuel stints</p>
        </div>
        <button type="button" className="strategy-button secondary" disabled={loading || busy}
          onClick={() => { setMessage(""); setReady(false); setLoading(true); setRevision((old) => old + 1); availability.reload(); }}>
          REFRESH SCHEDULE
        </button>
      </div>
      {loading && <p className="strategy-note" role="status">Loading team roster and assignments...</p>}
      {error && <p className="strategy-error" role="alert">{error}</p>}
      {message && <p className="strategy-success" role="status">{message}</p>}
      {ready && !loading && <>
        <section className="strategy-race-clock">
          <h3 className="strategy-driver-subheading">RACE START &amp; LOCAL SCHEDULE.</h3>
          <p className="strategy-note">Your browser timezone: {zone}. Enter the real-world race start, not the simulated track time.</p>
          {raceStartAt ? (
            <div className="strategy-race-clock-summary">
              <div className="strategy-stat">
                <span>RACE START · LOCAL</span>
                <strong>{localScheduleTime(raceStartAt, 0)}</strong>
                <small>{new Date(raceStartAt).toISOString().replace("T", " ").replace(".000Z", " UTC")}</small>
              </div>
              <div className="strategy-stat">
                <span>ESTIMATED FINISH · LOCAL</span>
                <strong>{localScheduleTime(raceStartAt, finishElapsed)}</strong>
                <small>{clock(finishElapsed)} race elapsed</small>
              </div>
            </div>
          ) : <p className="strategy-note">No real-world start time saved. Stints currently show race elapsed time.</p>}
          {canManage && (
            <form className="strategy-start-form" onSubmit={(event) => { event.preventDefault(); if (parsedStart) void saveStartTime(parsedStart); }}>
              <div className="strategy-start-inputs">
                <div className="strategy-field">
                  <label htmlFor="strategy-time-mode">TIME ENTRY ZONE</label>
                  <select id="strategy-time-mode" value={timeMode} disabled={busy}
                    onChange={(event) => changeTimeMode(event.target.value as TimeMode)}>
                    <option value="local">My local timezone</option>
                    <option value="utc">UTC</option>
                  </select>
                </div>
                <div className="strategy-field">
                  <label htmlFor="strategy-race-start">RACE START DATE &amp; TIME</label>
                  <input id="strategy-race-start" type="datetime-local" step={1} value={startDraft}
                    disabled={busy} required onChange={(event) => setStartDraft(event.target.value)} />
                </div>
              </div>
              {parsedStart && <p className="strategy-note">Local preview: {localScheduleTime(parsedStart, 0)} · UTC: {new Date(parsedStart).toISOString().replace("T", " ").replace(".000Z", " UTC")}</p>}
              {startDraft && !parsedStart && <p className="strategy-error">Enter a valid date and time. Use UTC if a local daylight-saving change makes the time unavailable.</p>}
              <div className="strategy-card-actions">
                <button className="strategy-button" type="submit" disabled={busy || !parsedStart || parsedStart === raceStartAt}>
                  SAVE START TIME
                </button>
                {raceStartAt && <button className="strategy-button secondary" type="button" disabled={busy}
                  onClick={() => { if (window.confirm("Clear the saved race start time? Driver assignments will remain.")) void saveStartTime(null); }}>
                  CLEAR START TIME
                </button>}
              </div>
              <p className="strategy-note">Use UTC for ambiguous local times during a daylight-saving change. The saved timestamp is shared; each teammate sees their own local timezone.</p>
            </form>
          )}
          {raceStartAt && <label className="strategy-time-toggle">
            <input type="checkbox" checked={showLocalTimes} onChange={(event) => setShowLocalTimes(event.target.checked)} />
            Show local date and time in the stint schedule
          </label>}
        </section>
        <div className="strategy-stats strategy-assignment-stats">
          <div className="strategy-stat"><span>ASSIGNED STINTS</span><strong>{stints.length - summary.unassigned} / {stints.length}</strong></div>
          <div className="strategy-stat"><span>UNASSIGNED STINTS</span><strong>{summary.unassigned}</strong><small>{clock(summary.unassignedSeconds)} driving time</small></div>
          <div className="strategy-stat"><span>PLANNED DRIVING TIME</span><strong>{clock(summary.totalSeconds)}</strong><small>Excludes modeled pit loss</small></div>
        </div>
        <div className="strategy-availability-checks">
          <div><span>AVAILABILITY CONFLICTS</span><strong className={conflicts ? "strategy-availability-conflict" : ""}>{availability.ready && raceStartAt ? conflicts : "—"}</strong></div>
          <div><span>ASSIGNED STINTS WITHOUT CONFIRMATION</span><strong>{unknown}</strong></div>
        </div>
        {!availability.ready ? <p className="strategy-note">Availability is not loaded. Refresh availability or schedule to check assignments.</p>
          : !raceStartAt ? <p className="strategy-note">Save a race start time to compare assignments with submitted availability.</p>
          : <p className="strategy-note">A conflict means the full driving stint is not covered by submitted windows. Unknown means availability has not been submitted. Assignments remain editable; warnings do not block saving.</p>}
        <h3 className="strategy-driver-subheading">DRIVER TOTALS.</h3>
        <div className="strategy-driver-totals">
          {[...new Set([...drivers.map((driver) => driver.id), ...summary.totals.keys()])].map((id) => {
            const total = summary.totals.get(id) ?? { stints: 0, laps: 0, seconds: 0, longestBlock: 0, shortestGap: null };
            return (
              <article className="strategy-driver-total" key={id}>
                <h4>{driverNames.get(id) ?? "Unavailable member"}</h4>
                <strong>{clock(total.seconds)}</strong>
                <small>{total.stints} stints · {total.laps} laps</small>
                <div className="strategy-driver-breakdown">
                  <span>Longest consecutive driving block <b>{clock(total.longestBlock)}</b></span>
                  <span>Shortest gap between blocks <b>{total.shortestGap === null ? "—" : clock(total.shortestGap)}</b></span>
                </div>
              </article>
            );
          })}
          {!drivers.length && !summary.totals.size && <p className="strategy-note">No registered drivers available.</p>}
        </div>
        {canManage ? (
          <form className="strategy-range-form" onSubmit={(event) => { event.preventDefault(); assignRange(); }}>
            <h3 className="strategy-driver-subheading">ASSIGN CONSECUTIVE STINTS.</h3>
            <div className="strategy-range-fields">
              <div className="strategy-field">
                <label htmlFor="range-start">FIRST STINT</label>
                <input id="range-start" type="number" min={1} max={stints.length} step={1} value={rangeStart}
                  onChange={(event) => setRangeStart(event.target.value)} />
              </div>
              <div className="strategy-field">
                <label htmlFor="range-end">LAST STINT</label>
                <input id="range-end" type="number" min={1} max={stints.length} step={1} value={rangeEnd}
                  onChange={(event) => setRangeEnd(event.target.value)} />
              </div>
              <div className="strategy-field">
                <label htmlFor="range-driver">DRIVER</label>
                <select id="range-driver" value={rangeDriver} onChange={(event) => setRangeDriver(event.target.value)}>
                  <option value="">Select driver</option>
                  {drivers.map((driver) => <option key={driver.id} value={driver.id}>{driver.full_name}</option>)}
                  <option value="__unassigned__">Clear assignments</option>
                </select>
              </div>
              <button className="strategy-button" type="submit" disabled={busy || !validRange || !rangeDriver}>
                {busy ? "SAVING..." : "ASSIGN RANGE"}
              </button>
            </div>
            <p className="strategy-note">Pick a range to assign one driver to multiple fuel stints, or clear that range. Changes save immediately.</p>
          </form>
        ) : <p className="strategy-note">Read-only schedule. Crew and admin can change driver assignments.</p>}
        <h3 className="strategy-driver-subheading">STINT SCHEDULE.</h3>
        <p className="strategy-note">Times are projected, not live timing. {localTimesVisible ? "Local date and time are calculated from the saved start; elapsed times appear below." : "Times are shown as race elapsed."} {canManage ? "Assign drivers in the table or use a consecutive range above." : ""}</p>
        <div className="strategy-table-scroll" tabIndex={0} role="region" aria-label="Driver stint schedule">
          <table className="strategy-table strategy-driver-table">
            <thead><tr><th>Stint</th><th>Driver</th><th>Availability</th><th>{localTimesVisible ? "Start (local)" : "Start"}</th><th>{localTimesVisible ? "End (local)" : "End"}</th><th>Drive time</th><th>Laps</th><th>Total laps</th><th>Fuel at start</th><th>Fuel at end</th><th>Refuel before</th></tr></thead>
            <tbody>{visibleStints.map((stint) => {
              const id = assignments[stint.number] ?? "";
              const status = statuses.get(stint.number) ?? "unknown";
              return (
                <tr key={stint.number}>
                  <td>{stint.number}</td>
                  <td>{canManage ? (
                    <select aria-label={"Driver for stint " + stint.number} disabled={busy}
                      value={id} onChange={(event) => void saveAssignments([stint.number], event.target.value)}>
                      <option value="">Unassigned</option>
                      {id && !drivers.some((driver) => driver.id === id) &&
                        <option value={id} disabled>{driverNames.get(id) ?? "Unavailable member"}</option>}
                      {drivers.map((driver) => <option key={driver.id} value={driver.id}>{driver.full_name}</option>)}
                    </select>
                  ) : id ? driverNames.get(id) ?? "Unavailable member" : <span className="strategy-unassigned">Unassigned</span>}</td>
                  <td><span className={"strategy-availability-badge status-" + status}>{statusLabels[status]}</span></td>
                  <td>{localTimesVisible && raceStartAt ? <div className="strategy-timed-cell"><strong>{localScheduleTime(raceStartAt, stint.start)}</strong><small>{clock(stint.start)} elapsed</small></div> : clock(stint.start)}</td>
                  <td>{localTimesVisible && raceStartAt ? <div className="strategy-timed-cell"><strong>{localScheduleTime(raceStartAt, stint.end)}</strong><small>{clock(stint.end)} elapsed</small></div> : clock(stint.end)}</td>
                  <td>{clock(stint.end - stint.start)}</td>
                  <td>{stint.laps}</td><td>{stint.cumulativeLaps}</td>
                  <td>{stint.fuelStart.toFixed(2)} L</td><td>{stint.fuelEnd.toFixed(2)} L</td>
                  <td>{stint.number === 1 ? "—" : stint.fuelAdded.toFixed(2) + " L"}</td>
                </tr>
              );
            })}</tbody>
          </table>
        </div>
        {pages > 1 && (
          <div className="strategy-schedule-pagination">
            <button type="button" className="strategy-button secondary" disabled={page === 0 || busy}
              onClick={() => setPage((old) => old - 1)}>PREVIOUS</button>
            <span>Page {page + 1} of {pages}</span>
            <button type="button" className="strategy-button secondary" disabled={page + 1 >= pages || busy}
              onClick={() => setPage((old) => old + 1)}>NEXT</button>
          </div>
        )}
        <p className="strategy-note">Driving totals and consecutive blocks exclude modeled pit loss. Gaps between blocks are estimated time away from driving, not guaranteed rest. This planner does not enforce event-specific minimum or maximum driving time, rest periods or mandatory driver swaps. Check event rules separately.</p>
      </>}
    </section>
  );
}

export default DriverStintPlanner;
