import { useEffect, useRef, useState } from "react";
import { supabase } from "../lib/supabase";

export type AvailabilityWindow = {
  id: string;
  driver_id: string;
  available_from: string;
  available_until: string;
};

type Driver = { id: string; full_name: string; role: "driver" | "admin" | "crew" };

type AvailabilityData = {
  eventId: string;
  revision: number;
  windows: AvailabilityWindow[];
  drivers: Driver[];
  userId: string;
  error: string;
};

export function useEventAvailability(eventId: string) {
  const [revision, setRevision] = useState(0);
  const [data, setData] = useState<AvailabilityData | null>(null);
  useEffect(() => {
    if (!eventId) return;
    let cancelled = false;
    async function load() {
      try {
        const [roster, user] = await Promise.all([
          supabase.from("team_members").select("id, full_name, role").in("role", ["driver", "admin"]).order("full_name"),
          supabase.auth.getUser(),
        ]);
        if (cancelled) return;
        if (roster.error || user.error || !user.data.user) throw roster.error ?? user.error ?? new Error("No user");
        const rows: AvailabilityWindow[] = [];
        for (let offset = 0; ; offset += 500) {
          const result = await supabase.from("driver_availability")
            .select("id, driver_id, available_from, available_until")
            .eq("race_event_id", eventId)
            .order("available_from").order("id")
            .range(offset, offset + 499);
          if (cancelled) return;
          if (result.error) throw result.error;
          const batch = (result.data ?? []) as AvailabilityWindow[];
          rows.push(...batch);
          if (batch.length < 500) break;
        }
        if (!cancelled) setData({
          eventId, revision, windows: rows, drivers: (roster.data ?? []) as Driver[],
          userId: user.data.user.id, error: "",
        });
      } catch {
        if (!cancelled) setData({ eventId, revision, windows: [], drivers: [], userId: "", error: "Unable to load driver availability. Refresh to try again." });
      }
    }
    void load();
    return () => { cancelled = true; };
  }, [eventId, revision]);
  const current = data?.eventId === eventId && data.revision === revision ? data : null;
  return {
    windows: current?.windows ?? [],
    drivers: current?.drivers ?? [],
    userId: current?.userId ?? "",
    loading: Boolean(eventId && !current),
    error: current?.error ?? "",
    ready: Boolean(current && !current.error),
    reload: () => setRevision((old) => old + 1),
  };
}

export type AvailabilityState = ReturnType<typeof useEventAvailability>;

// A stint is covered if its whole driving interval is inside the union of windows.
// Adjacent or overlapping windows can jointly cover one stint.
export function availabilityStatus(windows: AvailabilityWindow[], driverId: string,
  raceStartAt: string | null, stintStart: number, stintEnd: number,
  ready: boolean): "unassigned" | "unknown" | "no_start" | "available" | "conflict" {
  if (!driverId) return "unassigned";
  if (!ready) return "unknown";
  const spans = windows.filter((row) => row.driver_id === driverId)
    .map((row) => [Date.parse(row.available_from), Date.parse(row.available_until)])
    .filter(([a, b]) => Number.isFinite(a) && Number.isFinite(b) && b > a)
    .sort((a, b) => a[0] - b[0]);
  if (!spans.length) return "unknown";
  if (!raceStartAt || !Number.isFinite(Date.parse(raceStartAt))) return "no_start";
  const start = Date.parse(raceStartAt) + stintStart * 1000;
  const end = Date.parse(raceStartAt) + stintEnd * 1000;
  let coveredUntil = start;
  for (const [from, until] of spans) {
    if (until <= coveredUntil) continue;
    if (from > coveredUntil) break;
    coveredUntil = until;
    if (coveredUntil >= end) return "available";
  }
  return "conflict";
}

function inputValue(iso: string, mode: "local" | "utc") {
  const date = new Date(iso);
  if (mode === "utc") return date.toISOString().slice(0, 19);
  const pad = (n: number) => String(n).padStart(2, "0");
  return String(date.getFullYear()).padStart(4, "0") + "-" +
    pad(date.getMonth() + 1) + "-" + pad(date.getDate()) + "T" +
    pad(date.getHours()) + ":" + pad(date.getMinutes()) + ":" + pad(date.getSeconds());
}

function parseInput(value: string, mode: "local" | "utc") {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2})?$/.test(value)) return null;
  const normalized = value.length === 16 ? value + ":00" : value;
  const date = new Date(normalized + (mode === "utc" ? "Z" : ""));
  if (!Number.isFinite(date.getTime())) return null;
  const iso = date.toISOString();
  return inputValue(iso, mode) === normalized ? iso : null;
}

function displayTime(value: string) {
  return new Intl.DateTimeFormat(undefined, {
    year: "numeric", month: "short", day: "numeric", hour: "2-digit",
    minute: "2-digit", hourCycle: "h23", timeZoneName: "short",
  }).format(new Date(value));
}

function DriverAvailability({ eventId, role, state }: {
  eventId: string;
  role: "admin" | "driver" | "crew";
  state: AvailabilityState;
}) {
  const [selectedDriver, setSelectedDriver] = useState("");
  const [from, setFrom] = useState("");
  const [until, setUntil] = useState("");
  const [mode, setMode] = useState<"local" | "utc">("local");
  const [editing, setEditing] = useState<AvailabilityWindow | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const lock = useRef(false);
  const canManage = role === "admin" || role === "crew";
  const options = state.drivers.filter((driver) => canManage || driver.id === state.userId);
  const driverId = selectedDriver || options.find((driver) => driver.id === state.userId)?.id || options[0]?.id || "";
  const canEdit = (id: string) => canManage || id === state.userId;
  const start = parseInput(from, mode);
  const end = parseInput(until, mode);
  const valid = Boolean(start && end && Date.parse(end) > Date.parse(start));
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone || "Local time";

  function reset() {
    setEditing(null); setFrom(""); setUntil("");
  }

  function changeMode(next: "local" | "utc") {
    setFrom(start ? inputValue(start, next) : "");
    setUntil(end ? inputValue(end, next) : "");
    setMode(next);
  }

  async function save() {
    if (!valid || !start || !end || !state.ready || lock.current ||
        !options.some((driver) => driver.id === driverId)) return;
    lock.current = true; setBusy(true); setError(""); setMessage("");
    try {
      if (editing) {
        const { data, error } = await supabase.from("driver_availability")
          .update({ available_from: start, available_until: end })
          .eq("id", editing.id).eq("race_event_id", eventId).select("id").maybeSingle();
        if (error || !data) throw error ?? new Error("Window not updated");
      } else {
        const { error } = await supabase.from("driver_availability").insert({
          race_event_id: eventId, driver_id: driverId, available_from: start, available_until: end,
        });
        if (error) throw error;
      }
      reset(); setMessage("Availability saved for the team."); state.reload();
    } catch { setError("Unable to save this availability window. Refresh to verify and check your permissions."); }
    finally { lock.current = false; setBusy(false); }
  }

  async function deleteWindow(window: AvailabilityWindow) {
    if (!state.ready || !canEdit(window.driver_id) || lock.current ||
        !globalThis.confirm("Remove this availability window?")) return;
    lock.current = true; setBusy(true); setError(""); setMessage("");
    try {
      const { data, error } = await supabase.from("driver_availability")
        .delete().eq("id", window.id).eq("race_event_id", eventId).select("id").maybeSingle();
      if (error || !data) throw error ?? new Error("Window not deleted");
      if (editing?.id === window.id) reset();
      setMessage("Availability window removed."); state.reload();
    } catch { setError("Unable to remove this window. Check your permissions."); }
    finally { lock.current = false; setBusy(false); }
  }

  return (
    <div className="strategy-panel strategy-availability">
      <div className="strategy-panel-heading">
        <div><h2>DRIVER AVAILABILITY.</h2><p>Availability is shared by every strategy for this event. Times below use {zone}.</p></div>
        <button type="button" className="strategy-button secondary" disabled={busy || state.loading}
          onClick={() => { setMessage(""); state.reload(); }}>REFRESH AVAILABILITY</button>
      </div>
      {state.loading && <p className="strategy-note" role="status">Loading availability...</p>}
      {(state.error || error) && <p className="strategy-error" role="alert">{state.error || error}</p>}
      {message && <p className="strategy-success" role="status">{message}</p>}
      {state.ready && <>
        {options.length > 0 && (
          <form className="strategy-save-form" onSubmit={(event) => { event.preventDefault(); void save(); }}>
            <h3>{editing ? "EDIT AVAILABILITY WINDOW" : "ADD AVAILABILITY WINDOW"}</h3>
            <div className="strategy-grid two">
              <div className="strategy-field">
                <label htmlFor="availability-driver">DRIVER</label>
                <select id="availability-driver" value={driverId} disabled={busy || Boolean(editing) || !canManage}
                  onChange={(event) => setSelectedDriver(event.target.value)}>
                  {options.map((driver) => <option key={driver.id} value={driver.id}>{driver.full_name}</option>)}
                </select>
              </div>
              <div className="strategy-field">
                <label htmlFor="availability-mode">TIME ENTRY ZONE</label>
                <select id="availability-mode" value={mode} disabled={busy}
                  onChange={(event) => changeMode(event.target.value as "local" | "utc")}>
                  <option value="local">My local timezone</option><option value="utc">UTC</option>
                </select>
              </div>
              <div className="strategy-field">
                <label htmlFor="availability-from">AVAILABLE FROM</label>
                <input id="availability-from" type="datetime-local" step={1} value={from} required
                  disabled={busy} onChange={(event) => setFrom(event.target.value)} />
              </div>
              <div className="strategy-field">
                <label htmlFor="availability-until">AVAILABLE UNTIL</label>
                <input id="availability-until" type="datetime-local" step={1} value={until} required
                  disabled={busy} onChange={(event) => setUntil(event.target.value)} />
              </div>
            </div>
            {from && until && !valid && <p className="strategy-error">Enter valid times with the end after the start. Use UTC if local time is ambiguous or unavailable.</p>}
            {valid && start && end && <p className="strategy-note">Local preview: {displayTime(start)} – {displayTime(end)}</p>}
            <div className="strategy-card-actions">
              <button className="strategy-button" type="submit" disabled={!valid || busy}>{editing ? "SAVE CHANGES" : "ADD WINDOW"}</button>
              {editing && <button className="strategy-button secondary" type="button" disabled={busy}
                onClick={reset}>CANCEL</button>}
            </div>
            <p className="strategy-note">Enter all windows when the driver can race. Use the actual dates when availability spans midnight. Use UTC for ambiguous daylight-saving times.</p>
          </form>
        )}
        <div className="strategy-availability-list">
          {state.drivers.map((driver) => {
            const windows = state.windows.filter((window) => window.driver_id === driver.id);
            return (
              <article key={driver.id} className="strategy-availability-person">
                <div className="strategy-availability-heading">
                  <h3>{driver.full_name}</h3>
                  <span className={windows.length ? "strategy-availability-good" : "strategy-availability-unknown"}>{windows.length ? windows.length + (windows.length === 1 ? " window" : " windows") : "UNKNOWN"}</span>
                </div>
                {!windows.length && <p className="strategy-note">No availability submitted.</p>}
                {windows.map((window) => (
                  <div className="strategy-availability-window" key={window.id}>
                    <div><strong>{displayTime(window.available_from)}</strong><small>to {displayTime(window.available_until)}</small></div>
                    {canEdit(driver.id) && <div className="strategy-card-actions">
                      <button type="button" className="strategy-button secondary" disabled={busy}
                        onClick={() => { setEditing(window); setSelectedDriver(driver.id); setFrom(inputValue(window.available_from, mode)); setUntil(inputValue(window.available_until, mode)); }}>EDIT</button>
                      <button type="button" className="strategy-button secondary strategy-danger" disabled={busy}
                        onClick={() => void deleteWindow(window)}>REMOVE</button>
                    </div>}
                  </div>
                ))}
              </article>
            );
          })}
          {!state.drivers.length && <p className="strategy-note">No registered drivers available.</p>}
        </div>
      </>}
    </div>
  );
}

export default DriverAvailability;
