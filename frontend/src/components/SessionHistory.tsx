import PersonalSetups from "./PersonalSetups";
import { EventSetupLibrary } from "./SetupLibrary";
import SavedTracePanel from "./SavedTracePanel";
import SetupLinkControl from "./SetupLinkControl";
import "../styles/unified-workspace.css";
import { recordingDisplay } from "../lib/recordingDisplay";
import { useEffect, useState } from "react";
import { supabase } from "../lib/supabase";
import type { LapResult } from "../lib/telemetry/lapAnalyzer.worker";

import DriverPerformance from "./DriverPerformance";
import TelemetryAnalysis, { SessionChartPreview } from "./TelemetryAnalysis";

import "../styles/telemetry.css";
import "../styles/event-library.css";
import "../styles/session-review.css";
import { eventDates, raceLength } from "../lib/raceCalendar";
import type { CalendarFields } from "../lib/raceCalendar";

type SessionType =
  | "general_race"
  | "general_practice"
  | "event_solo_practice"
  | "event_team_practice"
  | "event_team_race";

type SessionHistoryProps = {
  scope: "personal" | "team";
  memberId: string;
  initialEventId?: string;
};

type RaceEvent = CalendarFields & {
  id: string;
  name: string;
  track: string;
  car: string;
  status: "upcoming" | "active" | "completed";
};

type TeamDriver = {
  id: string;
  full_name: string;
  role: string;
  country: string | null;
};

type SavedSession = {
  id: string;
  member_id: string;
  race_event_id: string | null;
  file_name: string;
  file_size_bytes: number;
  tick_rate: number;
  record_count: number;
  session_type: SessionType;
  created_at: string;
  review_status: string;
  reviewed_by: string | null;
  reviewed_at: string | null;
  review_notes: string;
  excluded_lap_indices: number[];
  is_test: boolean;
  laps: unknown;
  race_events: {
    name: string;
  } | null;
  team_members: {
    full_name: string;
  } | null;
};

const sessionLabels: Record<SessionType, string> = {
  general_race: "Solo Race",
  general_practice: "Solo Practice",
  event_solo_practice: "Solo Test",
  event_team_practice: "Team Practice",
  event_team_race: "Team Race",
};

function isLapResult(value: unknown): value is LapResult {
  if (typeof value !== "object" || value === null) {
    return false;
  }

  const lap = value as Partial<LapResult>;

  return (
    typeof lap.lap === "number" &&
    Number.isInteger(lap.lap) &&
    typeof lap.lapTime === "number" &&
    Number.isFinite(lap.lapTime) &&
    lap.lapTime > 0 &&
    (lap.fuelUsed === null ||
      (typeof lap.fuelUsed === "number" &&
        Number.isFinite(lap.fuelUsed) &&
        lap.fuelUsed >= 0)) &&
    (lap.pitStatus === "track" ||
      lap.pitStatus === "pit" ||
      lap.pitStatus === "unknown")
  );
}

function formatLapTime(seconds: number) {
  const totalMs = Math.round(seconds * 1000);
  const minutes = Math.floor(totalMs / 60000);
  const secs = Math.floor((totalMs % 60000) / 1000);
  const ms = totalMs % 1000;

  return `${minutes}:${String(secs).padStart(2, "0")}.${String(ms).padStart(3, "0")}`;
}

type ReviewStatus = "unverified" | "verified" | "rejected";

type ReviewFields = Pick<
  SavedSession,
  | "review_status"
  | "reviewed_by"
  | "reviewed_at"
  | "review_notes"
  | "excluded_lap_indices"
>;

// Preserve original JSON array indices, even if an invalid row is skipped.
function getLapRows(laps: unknown): { index: number; lap: LapResult }[] {
  if (!Array.isArray(laps)) return [];
  return laps.flatMap((value: unknown, index: number) =>
    isLapResult(value) ? [{ index, lap: value }] : [],
  );
}

type BreakdownProps = {
  session: SavedSession;
  canReview: boolean;
  onSaved: (id: string, review: ReviewFields) => void;
};

function SessionLapBreakdown({ session, canReview, onSaved }: BreakdownProps) {
  const [excluded, setExcluded] = useState<number[]>(() => [
    ...(session.excluded_lap_indices ?? []),
  ]);
  const [notes, setNotes] = useState(session.review_notes ?? "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const rows = getLapRows(session.laps);
  const selected = new Set(excluded);
  const includedTrack = rows.filter(
    ({ index, lap }) => !selected.has(index) && lap.pitStatus === "track",
  );
  const fastest = includedTrack.reduce<number | null>(
    (best, { lap }) =>
      best === null ? lap.lapTime : Math.min(best, lap.lapTime),
    null,
  );

  function toggleLap(index: number) {
    setExcluded((current) =>
      current.includes(index)
        ? current.filter((value) => value !== index)
        : [...current, index].sort((a, b) => a - b),
    );
    setError("");
  }

  async function saveReview(status: ReviewStatus) {
    if (!canReview || saving) return;
    if (status === "verified" && includedTrack.length === 0) {
      setError("Include at least one valid on-track lap before verifying.");
      return;
    }
    if (status === "rejected" && !notes.trim()) {
      setError("Enter a reason for rejecting this session.");
      return;
    }
    setSaving(true);
    setError("");
    try {
      let query = supabase
        .from("telemetry_sessions")
        .update({
          review_status: status,
          review_notes: notes.trim(),
          excluded_lap_indices: excluded,
        })
        .eq("id", session.id);
      query = session.reviewed_at
        ? query.eq("reviewed_at", session.reviewed_at)
        : query.is("reviewed_at", null);
      const { data, error } = await query
        .select(
          "review_status, reviewed_by, reviewed_at, review_notes, excluded_lap_indices",
        )
        .single();
      if (error || !data) {
        throw new Error(
          error?.message ?? "No session was updated. Refresh and try again.",
        );
      }
      onSaved(session.id, data as ReviewFields);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to save review.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="session-lap-review">
      {canReview && (
        <div className="session-review-intro">
          <h4>SESSION REVIEW.</h4>
          <p>
            Uncheck a lap to exclude it from performance calculations. Original
            lap data stays saved.
          </p>
          <p>
            {includedTrack.length} included on-track laps · {excluded.length}{" "}
            excluded
          </p>
        </div>
      )}
      <SessionChartPreview session={{ ...session, excluded_lap_indices: excluded }} />
      <div className="telemetry-table-wrapper">
        <table className="telemetry-lap-table">
          <thead>
            <tr>
              {canReview && <th>Include</th>}
              <th>Lap</th>
              <th>Lap Time</th>
              <th>Fuel Used</th>
              <th>Timing</th>
              <th>Status</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(({ lap, index }) => {
              const isExcluded = selected.has(index);
              return (
                <tr
                  key={index}
                  className={isExcluded ? "session-lap-excluded" : undefined}
                >
                  {canReview && (
                    <td>
                      <input
                        className="session-review-checkbox"
                        type="checkbox"
                        aria-label={`Include lap ${lap.lap}, record ${index + 1}`}
                        checked={!isExcluded}
                        disabled={saving}
                        onChange={() => toggleLap(index)}
                      />
                    </td>
                  )}
                  <td>{lap.lap}</td>
                  <td
                    className={
                      !isExcluded &&
                      lap.pitStatus === "track" &&
                      lap.lapTime === fastest
                        ? "fastest-lap"
                        : ""
                    }
                  >
                    {formatLapTime(lap.lapTime)}
                  </td>
                  <td>
                    {lap.fuelUsed !== null
                      ? `${lap.fuelUsed.toFixed(2)} L`
                      : "—"}
                  </td>
                  <td>
                    {lap.timingSource === "reported" ? "Reported" : "Estimated"}
                  </td>
                  <td>
                    {lap.pitStatus === "pit"
                      ? "PIT ROAD"
                      : lap.pitStatus === "track"
                        ? "ON TRACK"
                        : "UNKNOWN"}
                    {isExcluded && (
                      <span className="session-excluded-label">EXCLUDED</span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {canReview && (
        <div className="session-review-form">
          <label htmlFor={`review-notes-${session.id}`}>REVIEW NOTES</label>
          <textarea
            id={`review-notes-${session.id}`}
            value={notes}
            disabled={saving}
            maxLength={2000}
            rows={3}
            placeholder="Timing issues, incidents, conditions or reasons for exclusions..."
            onChange={(event) => setNotes(event.target.value)}
          />
          <p className="telemetry-analysis-note">
            Changes are saved when you select a review action.
          </p>
          <div className="session-review-card-actions">
            <button
              type="button"
              className="session-review-action review-approve"
              disabled={saving || includedTrack.length === 0}
              onClick={() => void saveReview("verified")}
            >
              {saving ? "SAVING..." : "VERIFY SESSION"}
            </button>
            <button
              type="button"
              className="session-review-action review-reject"
              disabled={saving}
              onClick={() => void saveReview("rejected")}
            >
              REJECT SESSION
            </button>
            <button
              type="button"
              className="session-review-action"
              disabled={saving}
              onClick={() => void saveReview("unverified")}
            >
              SAVE AS UNVERIFIED
            </button>
          </div>
          {error && (
            <p className="session-review-error" role="alert">
              {error}
            </p>
          )}
        </div>
      )}
    </div>
  );
}

function DeleteTestSession({
  session,
  onDeleted,
}: {
  session: SavedSession;
  onDeleted: (id: string) => void;
}) {
  const [deleting, setDeleting] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState("");

  async function deleteSession() {
    if (deleting || !session.is_test) return;
    setDeleting(true);
    setError("");
    try {
      const { data, error } = await supabase
        .from("telemetry_sessions")
        .delete()
        .eq("id", session.id)
        .eq("is_test", true)
        .select("id")
        .single();
      if (error || !data)
        throw new Error(error?.message ?? "No test session was deleted.");
      onDeleted(session.id);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Unable to delete test data.",
      );
    } finally {
      setDeleting(false);
    }
  }

  return (
    <div className="session-test-delete">
      {confirming ? (
        <>
          <p>Delete this saved synthetic session? This cannot be undone.</p>
          <button
            type="button"
            className="session-review-action review-reject"
            disabled={deleting}
            onClick={() => void deleteSession()}
          >
            {deleting ? "DELETING..." : "CONFIRM DELETE"}
          </button>
          <button
            type="button"
            className="session-review-action"
            disabled={deleting}
            onClick={() => {
              setConfirming(false);
              setError("");
            }}
          >
            CANCEL
          </button>
        </>
      ) : (
        <button
          type="button"
          className="session-review-action review-reject"
          onClick={() => setConfirming(true)}
        >
          DELETE TEST DATA
        </button>
      )}
      {error && (
        <p className="session-review-error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

function SessionHistory({ scope, memberId, initialEventId }: SessionHistoryProps) {
  const [sessions, setSessions] = useState<SavedSession[]>([]);
  const [events, setEvents] = useState<RaceEvent[]>([]);
  const [drivers, setDrivers] = useState<TeamDriver[]>([]);

  const [selectedEventId, setSelectedEventId] = useState(scope === "team" ? initialEventId ?? "" : "");
  const [seasonFilter, setSeasonFilter] = useState("all");
  const [selectedDriverId, setSelectedDriverId] = useState("all");

  const [workspaceTab, setWorkspaceTab] = useState<"sessions" | "setups">("sessions");
  const [detailTab, setDetailTab] = useState<"laps" | "trace" | "setup">("laps");
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("all");

  const [loading, setLoading] = useState(true);
  const [loadingEvents, setLoadingEvents] = useState(true);
  const [loadingDrivers, setLoadingDrivers] = useState(true);

  const [error, setError] = useState("");
  const [eventsError, setEventsError] = useState("");
  const [driversError, setDriversError] = useState("");

  const isPersonal = scope === "personal";
  const isAdmin =
    !isPersonal &&
    drivers.some((driver) => driver.id === memberId && driver.role === "admin");

  function applyReview(id: string, review: ReviewFields) {
    setSessions((current) =>
      current.map((session) =>
        session.id === id ? { ...session, ...review } : session,
      ),
    );
  }

  function removeSession(id: string) {
    setSessions((current) => current.filter((session) => session.id !== id));
    setExpandedId((current) => (current === id ? null : current));
  }

  const selectedEvent = events.find((event) => event.id === selectedEventId);

  // LOAD RACE EVENTS AND TEAM DRIVERS

  useEffect(() => {
    if (scope !== "team") return;

    let cancelled = false;

    async function fetchEvents() {
      setLoadingEvents(true);
      setEventsError("");

      try {
        const { data, error } = await supabase
          .from("race_events")
          .select("id, name, track, car, duration_hours, status, season, event_start_date, event_end_date, distance_km")
          .order("event_start_date", { ascending: true, nullsFirst: false });

        if (cancelled) return;

        if (error) {
          setEventsError("Unable to load race events.");
        } else {
          setEvents(data ?? []);
        }
      } catch {
        if (!cancelled) {
          setEventsError("Unable to connect to the database.");
        }
      } finally {
        if (!cancelled) {
          setLoadingEvents(false);
        }
      }
    }

    async function fetchDrivers() {
      setLoadingDrivers(true);
      setDriversError("");
      setDrivers([]);

      try {
        const { data, error } = await supabase
          .from("team_members")
          .select("id, full_name, role, country")
          .in("role", ["admin", "driver"])
          .order("full_name", { ascending: true });

        if (cancelled) return;

        if (error) {
          setDriversError("Unable to load team drivers.");
        } else {
          setDrivers(data ?? []);
        }
      } catch {
        if (!cancelled) {
          setDriversError("Unable to connect to the database.");
        }
      } finally {
        if (!cancelled) {
          setLoadingDrivers(false);
        }
      }
    }

    void fetchEvents();
    void fetchDrivers();

    return () => {
      cancelled = true;
    };
  }, [scope, memberId]);

  // LOAD FILTERED TELEMETRY SESSIONS

  useEffect(() => {
    if (scope === "team" && !selectedEventId) {
      return;
    }

    let cancelled = false;

    async function fetchSessions() {
      setLoading(true);
      setError("");
      setSessions([]);

      try {
        let query = supabase.from("telemetry_sessions").select(`
            id,
            member_id,
            race_event_id,
            file_name,
            file_size_bytes,
            tick_rate,
            record_count,
            session_type,
            created_at,
            review_status,
            reviewed_by,
            reviewed_at,
            review_notes,
            excluded_lap_indices,
            is_test,
            laps,
            race_events(name),
            team_members(full_name)
          `);

        if (scope === "personal") {
          query = query
            .eq("member_id", memberId)
            .in("session_type", ["general_race", "general_practice"]);
        } else {
          query = query
            .eq("race_event_id", selectedEventId)
            .in("session_type", [
              "event_solo_practice",
              "event_team_practice",
              "event_team_race",
            ]);

          if (selectedDriverId !== "all") {
            query = query.eq("member_id", selectedDriverId);
          }
        }

        if (category !== "all") {
          query = query.eq("session_type", category);
        }

        const { data, error } = await query
          .order("created_at", { ascending: false })
          .limit(50);

        if (cancelled) return;

        if (error) {
          setError("Unable to load saved sessions.");
        } else {
          setSessions((data ?? []) as unknown as SavedSession[]);
        }
      } catch {
        if (!cancelled) {
          setError("Unable to connect to the database.");
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }

    void fetchSessions();

    return () => {
      cancelled = true;
    };
  }, [scope, memberId, selectedEventId, selectedDriverId, category]);

  function openEvent(eventId: string) {
    setWorkspaceTab("sessions");
    setSessions([]);
    setSearch("");
    setCategory("all");
    setSelectedDriverId("all");
    setExpandedId(null);
    setError("");
    setLoading(true);
    setSelectedEventId(eventId);
  }

  function closeEvent() {
    setWorkspaceTab("sessions");
    setSelectedEventId("");
    setSelectedDriverId("all");
    setSessions([]);
    setSearch("");
    setCategory("all");
    setExpandedId(null);
    setError("");
  }

  const filteredSessions = sessions.filter((session) => {
    const query = search.trim().toLowerCase();
    const display = recordingDisplay(session.file_name);

    return (
      (display ? [display.track, display.car, display.recorded].join(" ").toLowerCase().includes(query) : false) ||
      session.file_name.toLowerCase().includes(query) ||
      (session.team_members?.full_name ?? "").toLowerCase().includes(query) ||
      (session.race_events?.name ?? "").toLowerCase().includes(query) ||
      (sessionLabels[session.session_type] ?? session.session_type)
        .toLowerCase()
        .includes(query)
    );
  });

  // TEAM EVENT LIBRARY

  if (!isPersonal && !selectedEventId) {
    if (loadingEvents) {
      return (
        <section className="dashboard-empty">Loading race events...</section>
      );
    }

    if (eventsError) {
      return (
        <section className="dashboard-empty" role="alert">
          {eventsError}
        </section>
      );
    }

    return (
      <section className="event-library">
        <div className="session-history-header">
          <div>
            <h2>RACE EVENTS.</h2>
            <p>Select an event to access its telemetry and setups.</p>
            <label className="tcs-calendar-controls">Season <select value={seasonFilter} onChange={(e) => setSeasonFilter(e.target.value)}><option value="all">All seasons</option>{Array.from(new Set(events.flatMap(e => e.season == null ? [] : [e.season]))).sort((a,b) => b-a).map(year => <option key={year} value={year}>{year}</option>)}</select></label>
          </div>
        </div>

        {events.length === 0 && (
          <div className="dashboard-empty">
            <h2>No race events available.</h2>
          </div>
        )}

        <div className="event-library-grid">
          {events.filter(event => seasonFilter === "all" || String(event.season) === seasonFilter).map((event) => (
            <button
              className="event-folder"
              key={event.id}
              onClick={() => openEvent(event.id)}
            >
              <div className="event-folder-top">
                <span className={`event-folder-status status-${event.status}`}>
                  {event.status.toUpperCase()}
                </span>

                <span className="event-folder-arrow">→</span>
              </div>

              <h3>{event.name.toUpperCase()}.</h3>

              <p>{event.car}</p>
              <p>{eventDates(event)}</p>

              <div className="event-folder-footer">
                <span>{event.track}</span>
                <strong>{raceLength(event)}</strong>
              </div>
            </button>
          ))}
        </div>
      </section>
    );
  }

  const roleValue = drivers.find(d => d.id === memberId)?.role;
  const role = roleValue === "admin" || roleValue === "crew" ? roleValue : "driver";
  const workspaceTabs = <div className="tcs-workspace-tabs" aria-label="Data workspace">
    <button type="button" aria-pressed={workspaceTab==="sessions"} onClick={()=>setWorkspaceTab("sessions")}>SESSIONS & ANALYSIS</button>
    <button type="button" aria-pressed={workspaceTab==="setups"} onClick={()=>setWorkspaceTab("setups")}>{isPersonal?"MY SETUPS":"EVENT SETUPS"}</button>
  </div>;
  if(workspaceTab==="setups") return <section className="session-history">
    {!isPersonal&&<button className="event-back-button" onClick={closeEvent}>← ALL RACE EVENTS</button>}
    {workspaceTabs}
    {isPersonal?<PersonalSetups memberId={memberId}/>:selectedEvent&&<EventSetupLibrary key={selectedEvent.id} raceEvent={selectedEvent} memberId={memberId} role={role}/>}
  </section>;
  // SESSION HISTORY

  return (
    <section className="session-history">
      {!isPersonal && (
        <>
          <button className="event-back-button" onClick={closeEvent}>
            ← ALL RACE EVENTS
          </button>

          {selectedEvent && (
            <div className="event-detail-header">
              <span
                className={`event-folder-status status-${selectedEvent.status}`}
              >
                {selectedEvent.status.toUpperCase()}
              </span>

              <h2>{selectedEvent.name.toUpperCase()}.</h2>

              <p>{selectedEvent.car}</p>

              <div className="event-detail-meta">
                <span>{selectedEvent.track}</span>
                <span>{eventDates(selectedEvent)}</span>
                <span>{raceLength(selectedEvent)}</span>
              </div>
            </div>
          )}
        </>
      )}

      {workspaceTabs}
      <div className="session-history-header">
        <div>
          <h2>
            {isPersonal ? "SOLO SESSION HISTORY." : "EVENT SESSION HISTORY."}
          </h2>

          <p>
            {loading
              ? "Loading sessions..."
              : `${filteredSessions.length} saved sessions`}
          </p>
        </div>

        <input
          type="search"
          placeholder="Search sessions..."
          aria-label="Search telemetry sessions"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
        />
      </div>

      <div className="session-history-filters">
        {!isPersonal && (
          <div className="telemetry-save-field">
            <label htmlFor="history-driver">DRIVER</label>

            <select
              id="history-driver"
              value={selectedDriverId}
              disabled={loadingDrivers}
              onChange={(event) => {
                setSessions([]);
                setExpandedId(null);
                setLoading(true);
                setSelectedDriverId(event.target.value);
              }}
            >
              <option value="all">
                {loadingDrivers ? "Loading drivers..." : "All Drivers"}
              </option>

              {drivers.map((driver) => (
                <option key={driver.id} value={driver.id}>
                  {driver.full_name}
                </option>
              ))}
            </select>

            {driversError && <p role="alert">{driversError}</p>}
          </div>
        )}

        <div className="telemetry-save-field">
          <label htmlFor="history-category">SESSION CATEGORY</label>

          <select
            id="history-category"
            value={category}
            onChange={(event) => {
              setSessions([]);
              setExpandedId(null);
              setLoading(true);
              setCategory(event.target.value);
            }}
          >
            <option value="all">All Sessions</option>

            {isPersonal ? (
              <>
                <option value="general_race">Solo Race</option>

                <option value="general_practice">Solo Practice</option>
              </>
            ) : (
              <>
                <option value="event_solo_practice">Solo Test</option>

                <option value="event_team_practice">Team Practice</option>

                <option value="event_team_race">Team Race</option>
              </>
            )}
          </select>
        </div>
      </div>

      {loading ? (
        <div className="dashboard-empty">Loading session history...</div>
      ) : error ? (
        <div className="dashboard-empty" role="alert">
          {error}
        </div>
      ) : (
        <>
          <TelemetryAnalysis key={scope + ":" + selectedEventId + ":" + selectedDriverId + ":" + category} sessions={filteredSessions} scope={scope} />
          {!isPersonal && <DriverPerformance sessions={filteredSessions} />}

          {filteredSessions.length === 0 && (
            <div className="dashboard-empty">
              <h2>No sessions found.</h2>

              <p>No saved sessions match your selection.</p>
            </div>
          )}

          {filteredSessions.map((session) => {
            const rows = getLapRows(session.laps);
            const excluded = new Set(session.excluded_lap_indices ?? []);
            const trackLaps = rows
              .filter(
                ({ index, lap }) =>
                  !excluded.has(index) && lap.pitStatus === "track",
              )
              .map(({ lap }) => lap);

            const fastest =
              trackLaps.length > 0
                ? Math.min(...trackLaps.map((lap) => lap.lapTime))
                : null;

            const average =
              trackLaps.length > 0
                ? trackLaps.reduce((sum, lap) => sum + lap.lapTime, 0) /
                  trackLaps.length
                : null;

            const fuelLaps = trackLaps.filter((lap) => lap.fuelUsed !== null);

            const averageFuel =
              fuelLaps.length > 0
                ? fuelLaps.reduce((sum, lap) => sum + (lap.fuelUsed ?? 0), 0) /
                  fuelLaps.length
                : null;

            const expanded = expandedId === session.id;

            const isTest =
              session.is_test ||
              session.file_name === "TCS-SYNTHETIC-test-session.ibt";
            const display = isTest ? null : recordingDisplay(session.file_name);

            return (
              <article className="session-history-card" key={session.id}>
                <div className="session-card-header">
                  <div>
                    <span className="session-event">
                      {sessionLabels[session.session_type]}
                    </span>

                    <h3 className="tcs-session-title">{isTest ? "Synthetic test recording" : display?.track ?? "Telemetry recording"}</h3>
                    {display && <p className="tcs-session-car">{display.car}</p>}
                    <p className="tcs-session-meta">
                      {session.team_members?.full_name ?? "Team member"}
                      {" · "}
                      {display ? "Recorded " + display.recorded : "Uploaded " + new Date(session.created_at).toLocaleString()}
                    </p>
                  </div>

                  <span
                    className={
                      isTest
                        ? "session-test"
                        : session.review_status === "verified"
                          ? "session-verified"
                          : session.review_status === "rejected"
                            ? "session-rejected"
                            : "session-unverified"
                    }
                  >
                    {isTest ? "TEST DATA" : session.review_status.toUpperCase()}
                  </span>
                </div>

                <div className="telemetry-stats">
                  <div>
                    <span>COMPLETE LAPS</span>
                    <strong>{rows.length}</strong>
                  </div>

                  <div>
                    <span>FASTEST LAP</span>

                    <strong>
                      {fastest !== null ? formatLapTime(fastest) : "—"}
                    </strong>
                  </div>

                  <div>
                    <span>AVERAGE LAP</span>

                    <strong>
                      {average !== null ? formatLapTime(average) : "—"}
                    </strong>
                  </div>

                  <div>
                    <span>FUEL / LAP</span>

                    <strong>
                      {averageFuel !== null
                        ? `${averageFuel.toFixed(2)} L`
                        : "—"}
                    </strong>
                  </div>
                </div>

                {isTest && (
                  <p className="telemetry-analysis-note">
                    Synthetic recording. Excluded from driver performance
                    reports.
                  </p>
                )}

                {session.review_status === "rejected" && !isTest && (
                  <p className="telemetry-analysis-note">
                    Rejected session. Excluded from performance reports.
                  </p>
                )}

                {excluded.size > 0 && (
                  <p className="telemetry-analysis-note">
                    {excluded.size} lap(s) excluded from performance
                    calculations.
                  </p>
                )}

                {session.reviewed_at && (
                  <p className="telemetry-analysis-note">
                    Reviewed {new Date(session.reviewed_at).toLocaleString()}
                  </p>
                )}

                {session.review_notes && (
                  <p className="session-review-note">{session.review_notes}</p>
                )}

                <div className="session-review-card-actions">
                  <button
                    className="session-details-button"
                    aria-expanded={expanded}
                    onClick={() => {setDetailTab("laps");setExpandedId(expanded ? null : session.id);}}
                  >
                    {expanded ? "CLOSE SESSION" : "OPEN SESSION"}
                  </button>

                  {isAdmin && session.is_test === true && (
                    <DeleteTestSession
                      session={session}
                      onDeleted={removeSession}
                    />
                  )}
                </div>

                {expanded && <details className="tcs-recording-details">
                  <summary>Recording details</summary>
                  <dl>
                    <dt>Original file</dt><dd>{session.file_name}</dd>
                    <dt>Uploaded</dt><dd>{new Date(session.created_at).toLocaleString()}</dd>
                  </dl>
                </details>}
                {expanded && <div className="tcs-workspace-tabs" aria-label="Session details">
                  <button type="button" aria-pressed={detailTab==="laps"} onClick={()=>setDetailTab("laps")}>LAP ANALYSIS</button>
                  <button type="button" aria-pressed={detailTab==="trace"} onClick={()=>setDetailTab("trace")}>TRACE LAB</button>
                  <button type="button" aria-pressed={detailTab==="setup"} onClick={()=>setDetailTab("setup")}>SESSION SETUP</button>
                </div>}
                {expanded && detailTab==="trace" && <SavedTracePanel key={session.id} session={session} memberId={memberId} peers={sessions.filter(p=>p.id!==session.id && p.session_type===session.session_type && (isPersonal || (p.race_event_id===session.race_event_id && p.review_status==="verified" && !p.is_test && session.review_status==="verified" && !session.is_test)))}/>}
                {expanded && detailTab==="setup" && <SetupLinkControl key={session.id} sessionId={session.id} ownerId={session.member_id} memberId={memberId} eventId={session.race_event_id}/>}
                {expanded && detailTab==="laps" && (
                  <SessionLapBreakdown
                    key={session.id + ":" + (session.reviewed_at ?? "pending")}
                    session={session}
                    canReview={isAdmin && !isTest && session.is_test === false}
                    onSaved={applyReview}
                  />
                )}
              </article>
            );
          })}
        </>
      )}
    </section>
  );
}

export default SessionHistory;

