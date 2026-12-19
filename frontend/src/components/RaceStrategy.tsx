import { useEffect, useState } from "react";
import { supabase } from "../lib/supabase";
import DriverStintPlanner from "./DriverStintPlanner";
import DriverAvailability, { useEventAvailability } from "./DriverAvailability";
import type { AvailabilityState } from "./DriverAvailability";
import "../styles/race-strategy.css";
import { eventDates, raceLength, nextRace } from "../lib/raceCalendar";
import type { CalendarFields } from "../lib/raceCalendar";

type RaceEvent = CalendarFields & {
  id: string;
  name: string;
  track: string;
  car: string;
  status: "upcoming" | "active" | "completed";
};

type SavedSession = {
  member_id: string;
  file_name: string;
  is_test: boolean;
  review_status: string;
  laps: unknown;
  excluded_lap_indices: number[] | null;
  team_members: { full_name: string } | null;
};

type Sample = { lapTime: number; fuelUsed: number | null };

type Stint = {
  number: number;
  start: number;
  end: number;
  laps: number;
  cumulativeLaps: number;
  fuelStart: number;
  fuelUsed: number;
  fuelEnd: number;
  fuelAdded: number;
};

type Plan = {
  fullStintLaps: number;
  fullStintSeconds: number;
  projectedLaps: number;
  pitStops: number;
  totalFuelUsed: number;
  totalFuelAdded: number;
  finishFuel: number;
  finishTime: number;
  stints: Stint[];
};

const categories = {
  event_solo_practice: "Solo Test",
  event_team_practice: "Team Practice",
  event_team_race: "Team Race",
} as const;
type Category = keyof typeof categories;

function lapSamples(session: SavedSession): Sample[] {
  if (session.review_status !== "verified" ||
      session.is_test !== false ||
      session.file_name === "TCS-SYNTHETIC-test-session.ibt" ||
      !Array.isArray(session.laps)) return [];
  const excluded = new Set(session.excluded_lap_indices ?? []);
  return session.laps.flatMap((value: unknown, index: number) => {
    if (excluded.has(index) || typeof value !== "object" || value === null) return [];
    const lap = value as Partial<Sample> & { pitStatus?: string };
    if (lap.pitStatus !== "track" || typeof lap.lapTime !== "number" ||
        !Number.isFinite(lap.lapTime) || lap.lapTime <= 0) return [];
    const fuelUsed = typeof lap.fuelUsed === "number" &&
      Number.isFinite(lap.fuelUsed) && lap.fuelUsed > 0 ? lap.fuelUsed : null;
    return [{ lapTime: lap.lapTime, fuelUsed }];
  });
}

function summarize(sessions: SavedSession[]) {
  const samples = sessions.flatMap(lapSamples);
  const fuel = samples.flatMap((lap) => lap.fuelUsed === null ? [] : [lap.fuelUsed]);
  return {
    laps: samples.length,
    fuelSamples: fuel.length,
    pace: samples.length ? samples.reduce((sum, lap) => sum + lap.lapTime, 0) / samples.length : null,
    fuel: fuel.length ? fuel.reduce((sum, liters) => sum + liters, 0) / fuel.length : null,
  };
}

function parsePace(value: string): number {
  const input = value.trim();
  if (!input) return NaN;
  if (!input.includes(":")) return Number(input);
  const parts = input.split(":");
  if (parts.length !== 2 || !/^\d+$/.test(parts[0]) || !/^\d+(\.\d+)?$/.test(parts[1])) return NaN;
  const seconds = Number(parts[1]);
  return seconds < 60 ? Number(parts[0]) * 60 + seconds : NaN;
}

function formatLap(seconds: number) {
  const ms = Math.round(seconds * 1000);
  return Math.floor(ms / 60000) + ":" +
    String(Math.floor(ms / 1000) % 60).padStart(2, "0") + "." +
    String(ms % 1000).padStart(3, "0");
}

function formatClock(seconds: number) {
  const rounded = Math.round(seconds);
  return String(Math.floor(rounded / 3600)).padStart(2, "0") + ":" +
    String(Math.floor(rounded / 60) % 60).padStart(2, "0") + ":" +
    String(rounded % 60).padStart(2, "0");
}

// Whole laps with a reserve at the end of each fuel stint.
function capacityLaps(fuel: number, reserve: number, burn: number) {
  return Math.max(0, Math.floor((fuel - reserve) / burn + 1e-9));
}

// A timed-race model: finish the first full lap at or beyond the clock.
// Pit loss is modeled between laps, and refills are to the tank limit.
function calculatePlan(hours: number, pace: number, burn: number, tank: number,
  startFuel: number, reserve: number, pitLoss: number): Plan | null {
  if (![hours, pace, burn, tank, startFuel, reserve, pitLoss].every(Number.isFinite) ||
      hours < 0.01 || hours > 48 || pace < 15 || pace > 1800 ||
      burn <= 0 || tank <= 0 || startFuel <= 0 || startFuel > tank ||
      reserve < 0 || reserve >= startFuel || pitLoss < 0 || pitLoss > 3600) return null;
  const fullStintLaps = capacityLaps(tank, reserve, burn);
  if (!Number.isSafeInteger(fullStintLaps) || !fullStintLaps || !capacityLaps(startFuel, reserve, burn)) return null;
  const duration = hours * 3600;
  let elapsed = 0;
  let fuel = startFuel;
  let laps = 0;
  let fuelAdded = 0;
  let addedBefore = 0;
  const stints: Stint[] = [];
  while (elapsed < duration - 1e-8) {
    const available = capacityLaps(fuel, reserve, burn);
    // At least one lap: even if time expires during the modeled pit loss,
    // the next timing-line crossing completes the race.
    const required = Math.max(1, Math.ceil((duration - elapsed) / pace - 1e-9));
    const count = Math.min(available, required);
    if (count < 1) return null;
    const start = elapsed;
    const used = count * burn;
    const fuelEnd = Math.max(0, fuel - used);
    elapsed += count * pace;
    laps += count;
    stints.push({
      number: stints.length + 1, start, end: elapsed, laps: count,
      cumulativeLaps: laps, fuelStart: fuel, fuelUsed: used,
      fuelEnd, fuelAdded: addedBefore,
    });
    if (elapsed >= duration - 1e-8) {
      fuel = fuelEnd;
      break;
    }
    elapsed += pitLoss;
    addedBefore = tank - fuelEnd;
    fuelAdded += addedBefore;
    fuel = tank;
    // Model one final lap after a stop that crosses the scheduled race time.
    if (elapsed >= duration - 1e-8) {
      const finalStart = elapsed;
      elapsed += pace;
      laps += 1;
      fuel = tank - burn;
      stints.push({
        number: stints.length + 1, start: finalStart, end: elapsed,
        laps: 1, cumulativeLaps: laps, fuelStart: tank,
        fuelUsed: burn, fuelEnd: fuel, fuelAdded: addedBefore,
      });
      break;
    }
  }
  return {
    fullStintLaps, fullStintSeconds: fullStintLaps * pace,
    projectedLaps: laps, pitStops: stints.length - 1,
    totalFuelUsed: laps * burn, totalFuelAdded: fuelAdded,
    finishFuel: fuel, finishTime: elapsed, stints,
  };
}

type ScenarioInputs = {
  hours: string;
  pace: string;
  burn: string;
  tank: string;
  startFuel: string;
  reserve: string;
  pitLoss: string;
};

const initialInputs: ScenarioInputs = {
  hours: "", pace: "", burn: "", tank: "", startFuel: "",
  reserve: "2", pitLoss: "45",
};

function StrategyStat({ label, value, detail }: { label: string; value: string; detail?: string }) {
  return (
    <div className="strategy-stat">
      <span>{label}</span>
      <strong>{value}</strong>
      {detail && <small>{detail}</small>}
    </div>
  );
}

type SavedStrategy = {
  id: string;
  race_event_id: string;
  name: string;
  notes: string;
  duration_hours: number;
  average_lap_seconds: number;
  fuel_per_lap: number;
  tank_limit: number;
  starting_fuel: number;
  fuel_reserve: number;
  pit_loss_seconds: number;
  created_at: string;
};

function savedInputs(saved: SavedStrategy): ScenarioInputs {
  return {
    hours: String(saved.duration_hours),
    pace: String(saved.average_lap_seconds),
    burn: String(saved.fuel_per_lap),
    tank: String(saved.tank_limit),
    startFuel: String(saved.starting_fuel),
    reserve: String(saved.fuel_reserve),
    pitLoss: String(saved.pit_loss_seconds),
  };
}

function savedProjection(saved: SavedStrategy) {
  return calculatePlan(Number(saved.duration_hours), Number(saved.average_lap_seconds),
    Number(saved.fuel_per_lap), Number(saved.tank_limit), Number(saved.starting_fuel),
    Number(saved.fuel_reserve), Number(saved.pit_loss_seconds));
}

function SavedStrategyLibrary({ eventId, canManage, inputs, plan, onLoad, availability }: {
  eventId: string;
  canManage: boolean;
  inputs: ScenarioInputs;
  plan: Plan | null;
  onLoad: (saved: SavedStrategy) => void;
  availability: AvailabilityState;
}) {
  const [saved, setSaved] = useState<SavedStrategy[]>([]);
  const [name, setName] = useState("");
  const [notes, setNotes] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [refresh, setRefresh] = useState(0);
  const [editing, setEditing] = useState<string | null>(null);
  const [editName, setEditName] = useState("");
  const [editNotes, setEditNotes] = useState("");
  const [deleting, setDeleting] = useState<string | null>(null);
  const [scheduleId, setScheduleId] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      setLoading(true);
      setError("");
      try {
        const result = await supabase.from("race_strategies")
          .select("id, race_event_id, name, notes, duration_hours, average_lap_seconds, fuel_per_lap, tank_limit, starting_fuel, fuel_reserve, pit_loss_seconds, created_at")
          .eq("race_event_id", eventId)
          .order("created_at", { ascending: false });
        if (cancelled) return;
        if (result.error) throw result.error;
        setSaved((result.data ?? []) as SavedStrategy[]);
      } catch {
        if (!cancelled) setError("Unable to load saved strategies. Check the database connection or permissions.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void load();
    return () => { cancelled = true; };
  }, [eventId, refresh]);

  async function saveStrategy() {
    if (!canManage || !plan || !name.trim() || busy || loading) return;
    setBusy(true); setError(""); setMessage("");
    try {
      const tank = Number(inputs.tank);
      const { error } = await supabase.from("race_strategies").insert({
        race_event_id: eventId,
        name: name.trim(),
        notes: notes.trim(),
        duration_hours: Number(inputs.hours),
        average_lap_seconds: parsePace(inputs.pace),
        fuel_per_lap: Number(inputs.burn),
        tank_limit: tank,
        starting_fuel: inputs.startFuel.trim() ? Number(inputs.startFuel) : tank,
        fuel_reserve: Number(inputs.reserve),
        pit_loss_seconds: Number(inputs.pitLoss),
      });
      if (error) throw error;
      setName(""); setNotes("");
      setMessage("Strategy saved for the team.");
      setLoading(true); setRefresh((value) => value + 1);
    } catch {
      setError("Unable to save the strategy. Check the inputs and your access permissions.");
    } finally { setBusy(false); }
  }

  async function updateStrategy(id: string) {
    if (!canManage || busy || loading || !editName.trim()) return;
    setBusy(true); setError(""); setMessage("");
    try {
      const { data, error } = await supabase.from("race_strategies")
        .update({ name: editName.trim(), notes: editNotes.trim() })
        .eq("id", id).eq("race_event_id", eventId).select("id").maybeSingle();
      if (error || !data) throw error ?? new Error("No row updated");
      setEditing(null); setMessage("Strategy updated.");
      setLoading(true); setRefresh((value) => value + 1);
    } catch { setError("Unable to update this strategy. Check your permissions."); }
    finally { setBusy(false); }
  }

  async function deleteStrategy(id: string) {
    if (!canManage || busy || loading || deleting !== id) return;
    setBusy(true); setError(""); setMessage("");
    try {
      const { data, error } = await supabase.from("race_strategies")
        .delete().eq("id", id).eq("race_event_id", eventId).select("id").maybeSingle();
      if (error || !data) throw error ?? new Error("No row deleted");
      setDeleting(null); setMessage("Strategy deleted.");
      setLoading(true); setRefresh((value) => value + 1);
    } catch { setError("Unable to delete this strategy. Check your permissions."); }
    finally { setBusy(false); }
  }

  const selectedSchedule = saved.find((item) => item.id === scheduleId);
  const schedulePlan = selectedSchedule ? savedProjection(selectedSchedule) : null;

  return (
    <div className="strategy-panel saved-strategy-library">
      <div className="strategy-panel-heading">
        <div><h2>SAVED STRATEGIES.</h2><p>Shared race plans for the selected event.</p></div>
        <button type="button" className="strategy-button secondary" disabled={busy || loading}
          onClick={() => { setMessage(""); setLoading(true); setRefresh((value) => value + 1); }}>REFRESH</button>
      </div>
      {canManage && (
        <form className="strategy-save-form" onSubmit={(event) => { event.preventDefault(); void saveStrategy(); }}>
          <h3>SAVE CURRENT SCENARIO</h3>
          <div className="strategy-field">
            <label htmlFor="saved-strategy-name">STRATEGY NAME</label>
            <input id="saved-strategy-name" value={name} maxLength={100} required
              placeholder="e.g. Plan A — Race Pace" onChange={(event) => setName(event.target.value)} />
          </div>
          <div className="strategy-field">
            <label htmlFor="saved-strategy-notes">NOTES (OPTIONAL)</label>
            <textarea id="saved-strategy-notes" rows={3} maxLength={2000} value={notes}
              placeholder="Fuel targets, assumptions or race conditions"
              onChange={(event) => setNotes(event.target.value)} />
          </div>
          {!plan && <p className="strategy-note">Complete the calculator above before saving.</p>}
          <button className="strategy-button" disabled={!plan || !name.trim() || busy || loading} type="submit">
            {busy ? "WORKING..." : "SAVE NEW STRATEGY"}
          </button>
        </form>
      )}
      {message && <p className="strategy-success" role="status">{message}</p>}
      {error && <p className="strategy-error" role="alert">{error}</p>}
      {loading ? <p className="strategy-note">Loading saved strategies...</p>
        : !error && saved.length === 0 ? <p className="strategy-note">No strategies saved for this event yet.</p> : null}
      {!loading && saved.length > 0 && (
        <div className="strategy-saved-grid">
          {saved.map((scenario) => {
            const projection = savedProjection(scenario);
            return (
              <article className="strategy-saved-card" key={scenario.id}>
                <div className="strategy-saved-heading">
                  <h3>{scenario.name}</h3>
                  <span>{new Date(scenario.created_at).toLocaleDateString()}</span>
                </div>
                {scenario.notes && <p className="strategy-saved-notes">{scenario.notes}</p>}
                <div className="strategy-saved-metrics">
                  <StrategyStat label="PACE" value={formatLap(Number(scenario.average_lap_seconds))} />
                  <StrategyStat label="FUEL / LAP" value={Number(scenario.fuel_per_lap).toFixed(3) + " L"} />
                  <StrategyStat label="PROJECTED LAPS" value={projection ? String(projection.projectedLaps) : "—"} />
                  <StrategyStat label="FUEL STOPS" value={projection ? String(projection.pitStops) : "—"} />
                  <StrategyStat label="TOTAL FUEL" value={projection ? projection.totalFuelUsed.toFixed(1) + " L" : "—"} />
                  <StrategyStat label="STINT TIME" value={projection ? formatClock(projection.fullStintSeconds) : "—"} />
                </div>
                <p className="strategy-note">{scenario.duration_hours}h · {scenario.tank_limit} L tank · {scenario.fuel_reserve} L reserve · {scenario.pit_loss_seconds}s pit loss</p>
                <div className="strategy-card-actions">
                  <button type="button" className="strategy-button" disabled={busy || !projection}
                    onClick={() => { onLoad(scenario); setMessage('Loaded "' + scenario.name + '" into the calculator above.'); }}>LOAD STRATEGY</button>
                  <button type="button" className="strategy-button secondary"
                    aria-expanded={scheduleId === scenario.id}
                    disabled={busy || !projection}
                    onClick={() => setScheduleId((old) => old === scenario.id ? null : scenario.id)}>
                    {scheduleId === scenario.id ? "HIDE DRIVER SCHEDULE" : "DRIVER SCHEDULE"}
                  </button>
                  {canManage && <>
                    <button type="button" className="strategy-button secondary" disabled={busy}
                      onClick={() => { setEditing(scenario.id); setDeleting(null); setEditName(scenario.name); setEditNotes(scenario.notes); }}>EDIT DETAILS</button>
                    <button type="button" className="strategy-button secondary strategy-danger" disabled={busy}
                      onClick={() => { setDeleting(scenario.id); setEditing(null); }}>DELETE</button>
                  </>}
                </div>
                {editing === scenario.id && canManage && (
                  <form className="strategy-inline-edit" onSubmit={(event) => { event.preventDefault(); void updateStrategy(scenario.id); }}>
                    <div className="strategy-field">
                      <label htmlFor={"edit-name-" + scenario.id}>NAME</label>
                      <input id={"edit-name-" + scenario.id} maxLength={100} required value={editName}
                        onChange={(event) => setEditName(event.target.value)} />
                    </div>
                    <div className="strategy-field">
                      <label htmlFor={"edit-notes-" + scenario.id}>NOTES</label>
                      <textarea id={"edit-notes-" + scenario.id} rows={3} maxLength={2000} value={editNotes}
                        onChange={(event) => setEditNotes(event.target.value)} />
                    </div>
                    <div className="strategy-card-actions">
                      <button type="submit" className="strategy-button" disabled={busy || !editName.trim()}>SAVE DETAILS</button>
                      <button type="button" className="strategy-button secondary" disabled={busy}
                        onClick={() => setEditing(null)}>CANCEL</button>
                    </div>
                  </form>
                )}
                {deleting === scenario.id && canManage && (
                  <div className="strategy-inline-edit">
                    <p>Delete this shared strategy and its driver assignments permanently?</p>
                    <div className="strategy-card-actions">
                      <button type="button" className="strategy-button secondary strategy-danger" disabled={busy}
                        onClick={() => void deleteStrategy(scenario.id)}>CONFIRM DELETE</button>
                      <button type="button" className="strategy-button secondary" disabled={busy}
                        onClick={() => setDeleting(null)}>CANCEL</button>
                    </div>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}
      {!loading && selectedSchedule && schedulePlan && (
        <DriverStintPlanner key={selectedSchedule.id} strategyId={selectedSchedule.id}
          strategyName={selectedSchedule.name} stints={schedulePlan.stints}
          canManage={canManage} availability={availability} />
      )}
      <p className="strategy-note">Load a saved plan to inspect its stint schedule. To change fuel or pace assumptions, load it, adjust the calculator and save a new scenario.</p>
    </div>
  );
}

function RaceStrategy({ role, initialEventId }: { role: "admin" | "driver" | "crew"; initialEventId?: string }) {
  const [events, setEvents] = useState<RaceEvent[]>([]);
  const [eventId, setEventId] = useState("");
  const availability = useEventAvailability(eventId);
  const [category, setCategory] = useState<Category>("event_solo_practice");
  const [driver, setDriver] = useState("all");
  const [sessions, setSessions] = useState<SavedSession[]>([]);
  const [eventsLoading, setEventsLoading] = useState(true);
  const [dataLoading, setDataLoading] = useState(false);
  const [eventsError, setEventsError] = useState("");
  const [dataError, setDataError] = useState("");
  const [inputs, setInputs] = useState<ScenarioInputs>(initialInputs);
  const [basis, setBasis] = useState("");
  const [showSchedule, setShowSchedule] = useState(false);

  const selectedEvent = events.find((event) => event.id === eventId);

  useEffect(() => {
    let cancelled = false;
    async function loadEvents() {
      try {
        const { data, error } = await supabase.from("race_events")
          .select("id, name, track, car, duration_hours, status, season, event_start_date, event_end_date, distance_km")
          .order("event_start_date", { ascending: true, nullsFirst: false });
        if (cancelled) return;
        if (error) throw error;
        const rows = (data ?? []) as RaceEvent[];
        setEvents(rows);
        const initial = rows.find((event) => event.id === initialEventId) ?? nextRace(rows) ?? rows[0];
        if (initial) {
          setEventId(initial.id);
          setInputs((old) => ({ ...old, hours: initial.duration_hours == null ? "" : String(initial.duration_hours) }));
        }
      } catch {
        if (!cancelled) setEventsError("Unable to load race events. Manual planning is still available.");
      } finally {
        if (!cancelled) setEventsLoading(false);
      }
    }
    void loadEvents();
    return () => { cancelled = true; };
  }, [initialEventId]);

  useEffect(() => {
    if (!eventId) return;
    let cancelled = false;
    async function loadSessions() {
      setDataLoading(true);
      setDataError("");
      setSessions([]);
      try {
        const { data, error } = await supabase.from("telemetry_sessions")
          .select("member_id, file_name, review_status, is_test, laps, excluded_lap_indices, team_members(full_name)")
          .eq("race_event_id", eventId)
          .eq("session_type", category)
          .eq("review_status", "verified")
          .eq("is_test", false)
          .order("created_at", { ascending: false })
          .limit(50);
        if (cancelled) return;
        if (error) throw error;
        setSessions((data ?? []) as unknown as SavedSession[]);
      } catch {
        if (!cancelled) setDataError("Unable to load verified telemetry. Enter the planning values manually.");
      } finally {
        if (!cancelled) setDataLoading(false);
      }
    }
    void loadSessions();
    return () => { cancelled = true; };
  }, [eventId, category]);

  const driverOptions = Array.from(new Map(
    sessions.map((session) => [session.member_id, session.team_members?.full_name ?? "Team member"]),
  ).entries()).sort((a, b) => a[1].localeCompare(b[1]));

  const telemetry = summarize(sessions.filter((session) => driver === "all" || session.member_id === driver));

  function selectEvent(id: string) {
    const event = events.find((item) => item.id === id);
    setSessions([]);
    setDataLoading(Boolean(id));
    setDriver("all");
    setEventId(id);
    setBasis("");
    setShowSchedule(false);
    setInputs({ ...initialInputs, hours: event?.duration_hours == null ? "" : String(event.duration_hours) });
  }

  function changeInput(key: keyof ScenarioInputs, value: string) {
    setInputs((old) => ({ ...old, [key]: value }));
    if (key === "pace" || key === "burn") setBasis("");
  }

  function useTelemetry() {
    if (telemetry.pace === null || telemetry.fuel === null) return;
    setInputs((old) => ({
      ...old,
      pace: formatLap(telemetry.pace!),
      burn: telemetry.fuel!.toFixed(3),
    }));
    const source = driver === "all" ? "All matching uploads"
      : driverOptions.find(([id]) => id === driver)?.[1] ?? "Selected uploader";
    setBasis(categories[category] + " · " + source + " · " +
      telemetry.laps + " pace laps / " + telemetry.fuelSamples + " fuel samples");
  }

  const complete = [inputs.hours, inputs.pace, inputs.burn, inputs.tank,
    inputs.reserve, inputs.pitLoss].every((value) => value.trim() !== "");
  const tank = Number(inputs.tank);
  const plan = complete ? calculatePlan(
    Number(inputs.hours), parsePace(inputs.pace), Number(inputs.burn), tank,
    inputs.startFuel.trim() ? Number(inputs.startFuel) : tank,
    Number(inputs.reserve), Number(inputs.pitLoss),
  ) : null;

  function loadSavedInputs(saved: SavedStrategy) {
    setInputs(savedInputs(saved));
    setBasis("Saved strategy: " + saved.name);
    setShowSchedule(false);
  }

  const fields: { key: keyof ScenarioInputs; label: string; placeholder: string;
    min?: number; max?: number; step?: string; helper: string }[] = [
    { key: "hours", label: "Race duration (hours)", placeholder: "24", min: 0.01, max: 48, step: "any", helper: "Defaults to the selected event when known; enter a planning estimate for distance or unconfirmed races." },
    { key: "pace", label: "Average lap time", placeholder: "1:46.500", helper: "m:ss.sss or seconds." },
    { key: "burn", label: "Fuel consumption (L/lap)", placeholder: "3.50", min: 0.001, step: "any", helper: "Measured average at your planned pace." },
    { key: "tank", label: "Usable tank limit (L)", placeholder: "Enter event limit", min: 0.001, step: "any", helper: "Use the actual in-sim event fuel limit." },
    { key: "startFuel", label: "Starting fuel (L)", placeholder: "Full tank", min: 0.001, step: "any", helper: "Leave blank to start with a full tank." },
    { key: "reserve", label: "Fuel reserve (L)", placeholder: "2", min: 0, step: "any", helper: "Fuel kept at the end of every stint." },
    { key: "pitLoss", label: "Pit stop time loss (s)", placeholder: "45", min: 0, max: 3600, step: "any", helper: "Extra time versus a normal lap, including service." },
  ];

  return (
    <section className="race-strategy">
      <div className="strategy-panel">
        <h2>RACE EVENT.</h2>
        <div className="strategy-field">
          <label htmlFor="strategy-event">SELECT EVENT</label>
          <select id="strategy-event" value={eventId} disabled={eventsLoading}
            onChange={(event) => selectEvent(event.target.value)}>
            <option value="">{eventsLoading ? "Loading events..." : "Custom / manual plan"}</option>
            {events.map((event) => <option key={event.id} value={event.id}>{event.name} · {eventDates(event)}</option>)}
          </select>
        </div>
        {eventsError && <p role="alert" className="strategy-error">{eventsError}</p>}
        {selectedEvent && (
          <div className="strategy-event-details">
            <div><small>{selectedEvent.status.toUpperCase()}</small><h3>{selectedEvent.name}</h3>
              <p>{selectedEvent.car} · {selectedEvent.track} · {eventDates(selectedEvent)}</p></div>
            <strong>{raceLength(selectedEvent)}</strong>
          </div>
        )}
      </div>

      {eventId && (
        <div className="strategy-panel">
          <div className="strategy-panel-heading">
            <div><h2>TELEMETRY BASELINE.</h2><p>Use only verified, included on-track laps.</p></div>
            <button type="button" className="strategy-button"
              disabled={dataLoading || telemetry.pace === null || telemetry.fuel === null}
              onClick={useTelemetry}>USE TELEMETRY VALUES</button>
          </div>
          <div className="strategy-grid two">
            <div className="strategy-field">
              <label htmlFor="strategy-category">SESSION CATEGORY</label>
              <select id="strategy-category" value={category} onChange={(event) => {
                setSessions([]); setDataLoading(true); setDriver("all");
                setCategory(event.target.value as Category);
              }}>
                {Object.entries(categories).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
              </select>
            </div>
            <div className="strategy-field">
              <label htmlFor="strategy-driver">{category === "event_solo_practice" ? "DRIVER" : "UPLOADER"}</label>
              <select id="strategy-driver" value={driver} disabled={dataLoading}
                onChange={(event) => setDriver(event.target.value)}>
                <option value="all">All matching uploads</option>
                {driverOptions.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
              </select>
            </div>
          </div>
          {dataLoading ? <p className="strategy-note">Loading verified telemetry...</p>
            : dataError ? <p role="alert" className="strategy-error">{dataError}</p>
            : telemetry.laps === 0 ? <p className="strategy-note">No verified matching laps yet. Use the manual inputs below.</p>
            : (
              <div className="strategy-stats">
                <StrategyStat label="AVERAGE PACE" value={telemetry.pace === null ? "—" : formatLap(telemetry.pace)} detail={telemetry.laps + " laps"} />
                <StrategyStat label="FUEL / LAP" value={telemetry.fuel === null ? "—" : telemetry.fuel.toFixed(3) + " L"} detail={telemetry.fuelSamples + " fuel samples"} />
              </div>
            )}
          <p className="strategy-note">Up to 50 recent verified sessions in the selected category. Shared-car recordings are grouped by uploader, not individual stint driver.</p>
        </div>
      )}

      <div className="strategy-panel">
        <h2>FUEL &amp; STINT CALCULATOR.</h2>
        <p className="strategy-note">Pace and fuel source: {basis || "Manual inputs"}. Reserve and pit loss are editable assumptions, not event defaults.</p>
        <div className="strategy-grid">
          {fields.map((field) => (
            <div className="strategy-field" key={field.key}>
              <label htmlFor={"strategy-" + field.key}>{field.label.toUpperCase()}</label>
              <input id={"strategy-" + field.key}
                type={field.key === "pace" ? "text" : "number"}
                inputMode={field.key === "pace" ? "text" : "decimal"}
                min={field.min} max={field.max} step={field.step}
                value={inputs[field.key]} placeholder={field.placeholder}
                onChange={(event) => changeInput(field.key, event.target.value)} />
              <small>{field.helper}</small>
            </div>
          ))}
        </div>
      </div>

      <div className="strategy-panel">
        <h2>PROJECTED STRATEGY.</h2>
        {!complete ? <p className="strategy-note">Enter race duration, pace, fuel burn and tank limit to calculate the race.</p>
          : !plan ? <p className="strategy-error" role="alert">Check the inputs: duration 0.01–48 hours, lap time 15–1800 seconds, positive fuel burn and tank, valid starting fuel and enough fuel for at least one lap plus reserve.</p>
          : (
            <>
              <div className="strategy-stats">
                <StrategyStat label="LAPS / FULL TANK" value={String(plan.fullStintLaps)} />
                <StrategyStat label="FULL STINT TIME" value={formatClock(plan.fullStintSeconds)} detail="Driving time" />
                <StrategyStat label="PROJECTED RACE LAPS" value={String(plan.projectedLaps)} />
                <StrategyStat label="FUEL STOPS" value={String(plan.pitStops)} />
                <StrategyStat label="TOTAL FUEL BURN" value={plan.totalFuelUsed.toFixed(1) + " L"} />
                <StrategyStat label="FUEL TO ADD" value={plan.totalFuelAdded.toFixed(1) + " L"} detail="Excludes starting fuel" />
                <StrategyStat label="EST. FINISH FUEL" value={plan.finishFuel.toFixed(2) + " L"} />
                <StrategyStat label="EST. FINISH ELAPSED" value={formatClock(plan.finishTime)} />
              </div>
              <p className="strategy-note">Estimate assumes constant pace and burn, refilling to the tank limit, no incidents or extra stops, and finishing on the next modeled lap after time expires. Actual race procedures, traffic, weather and pit service can change the result.</p>
              <button className="strategy-button secondary" type="button"
                aria-expanded={showSchedule} onClick={() => setShowSchedule((previous) => !previous)}>
                {showSchedule ? "HIDE FUEL STINT SCHEDULE" : "VIEW FUEL STINT SCHEDULE"}
              </button>
              {showSchedule && (
                <div className="strategy-table-scroll" tabIndex={0} role="region" aria-label="Fuel stint schedule">
                  <table className="strategy-table">
                    <thead><tr><th>Stint</th><th>Start (elapsed)</th><th>End</th><th>Laps</th><th>Total laps</th><th>Fuel start</th><th>Fuel used</th><th>Fuel end</th><th>Add before stint</th></tr></thead>
                    <tbody>{plan.stints.map((stint) => (
                      <tr key={stint.number}>
                        <td>{stint.number}</td><td>{formatClock(stint.start)}</td><td>{formatClock(stint.end)}</td>
                        <td>{stint.laps}</td><td>{stint.cumulativeLaps}</td><td>{stint.fuelStart.toFixed(2)} L</td>
                        <td>{stint.fuelUsed.toFixed(2)} L</td><td>{stint.fuelEnd.toFixed(2)} L</td>
                        <td>{stint.number === 1 ? "—" : stint.fuelAdded.toFixed(2) + " L"}</td>
                      </tr>
                    ))}</tbody>
                  </table>
                </div>
              )}
            </>
          )}
      </div>
      {eventId && <DriverAvailability key={eventId} eventId={eventId} role={role} state={availability} />}
      {eventId && (
        <SavedStrategyLibrary key={eventId} eventId={eventId}
          canManage={role === "admin" || role === "crew"}
          inputs={inputs} plan={plan} onLoad={loadSavedInputs} availability={availability} />
      )}
      {!eventId && <p className="strategy-note">Select a race event to save or access shared strategies.</p>}
      <p className="strategy-note">Saved scenarios preserve their inputs. Driver schedules are saved separately for each strategy; projections are recalculated locally.</p>
    </section>
  );
}

export default RaceStrategy;

