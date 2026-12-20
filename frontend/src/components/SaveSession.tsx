import "../styles/unified-workspace.css";
import { useEffect, useState } from "react";
import { supabase } from "../lib/supabase";
import { eventDates } from "../lib/raceCalendar";
import type { CalendarFields } from "../lib/raceCalendar";
import { processTrace, storeTrace } from "../lib/telemetry/savedTraces";
import { readIBTMetadata } from "../lib/telemetry/ibtReader";
import type { LapResult } from "../lib/telemetry/lapAnalyzer.worker";

type SessionType =
  | "general_race"
  | "general_practice"
  | "event_solo_practice"
  | "event_team_practice"
  | "event_team_race";

type RaceEvent = Pick<CalendarFields, "season" | "event_start_date" | "event_end_date"> & {
  id: string;
  name: string;
  status: string;
};

type SaveSessionProps = {
  file: File;
  laps: LapResult[];
};

function SaveSession({ file, laps }: SaveSessionProps) {
  const [events, setEvents] = useState<RaceEvent[]>([]);
  const [sessionType, setSessionType] = useState<SessionType | "">("");
  const [eventId, setEventId] = useState("");
  const [loadingEvents, setLoadingEvents] = useState(true);
  const [saving, setSaving] = useState(false);
  const [traceEnabled, setTraceEnabled] = useState(true);
  const [progress, setProgress] = useState("");
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState("");
  const [eventsError, setEventsError] = useState("");

  const isEventSession =
    sessionType === "event_solo_practice" ||
    sessionType === "event_team_practice" ||
    sessionType === "event_team_race";

  const canSave =
    sessionType !== "" &&
    (!isEventSession ||
      (!loadingEvents && events.some((event) => event.id === eventId))) &&
    laps.length > 0 &&
    !saving &&
    !saved;

  useEffect(() => {
    let cancelled = false;

    async function fetchEvents() {
      try {
        const { data, error } = await supabase
          .from("race_events")
          .select("id, name, status, season, event_start_date, event_end_date")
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

    void fetchEvents();

    return () => {
      cancelled = true;
    };
  }, []);

  async function handleSave() {
    if (!canSave) return;

    setSaving(true);
    setError("");

    try {
      const metadata = await readIBTMetadata(file);

      const auth = await supabase.auth.getUser();
      if (auth.error || !auth.data.user) throw new Error("Sign in before saving.");
      const id = crypto.randomUUID();
      const { error } = await supabase.from("telemetry_sessions").insert({
        id,
        session_type: sessionType,
        race_event_id: isEventSession ? eventId : null,
        file_name: file.name,
        file_size_bytes: file.size,
        tick_rate: metadata.tickRate,
        record_count: metadata.recordCount,
        laps: laps,
      });

      if (error) {
        throw new Error(error.message);
      }

      setSaved(true);
      if (traceEnabled) {
        try {
          setProgress("Processing trace data...");
          const trace = await processTrace(file, p => setProgress("Processing trace data · " + p + "%"));
          setProgress("Saving compressed traces...");
          await storeTrace(auth.data.user.id, id, trace);
          setProgress("Lap traces saved.");
        } catch {
          setProgress("Session summary saved. Trace upload failed; attach the original recording in session history.");
        }
      }
    } catch (error) {
      setError(
        error instanceof Error
          ? error.message
          : "Unable to save telemetry session.",
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="telemetry-save">
      <h2>SAVE SESSION.</h2>

      <p>Select a session type before saving your telemetry.</p>

      <div className="telemetry-save-field">
        <label htmlFor="session-type">SESSION TYPE</label>

        <select
          id="session-type"
          value={sessionType}
          disabled={saving || saved}
          onChange={(event) => {
            setSessionType(event.target.value as SessionType | "");
            setEventId("");
            setError("");
          }}
        >
          <option value="">Select session type</option>

          <optgroup label="Solo Data">
            <option value="general_race">Solo Race</option>

            <option value="general_practice">Solo Practice</option>
          </optgroup>

          <optgroup label="Team Event Data">
            <option value="event_solo_practice">Solo Test</option>

            <option value="event_team_practice">Team Practice</option>

            <option value="event_team_race">Team Race</option>
          </optgroup>
        </select>
      </div>

      {isEventSession && (
        <div className="telemetry-save-field">
          <label htmlFor="race-event">ASSOCIATED EVENT</label>

          <select
            id="race-event"
            value={eventId}
            disabled={loadingEvents || saving || saved}
            onChange={(event) => {
              setEventId(event.target.value);
              setError("");
            }}
          >
            <option value="">
              {loadingEvents ? "Loading events..." : "Select a race event"}
            </option>

            {events.map((event) => (
              <option key={event.id} value={event.id}>
                {event.name} · {eventDates(event)}
              </option>
            ))}
          </select>

          {eventsError && (
            <p className="telemetry-error" role="alert">
              {eventsError}
            </p>
          )}

          {!loadingEvents && !eventsError && events.length === 0 && (
            <p>No race events available.</p>
          )}
        </div>
      )}

      {sessionType && !saved && (
        <p className="telemetry-analysis-note">
          {isEventSession
            ? "This session will be shared with approved team members in Team Event Data."
            : "This session will be stored privately in your Solo Data."}
        </p>
      )}

      <label className="tcs-workspace-check"><input type="checkbox" checked={traceEnabled} disabled={saving || saved} onChange={e => setTraceEnabled(e.target.checked)} /> Save processed lap traces for replay and comparison</label>
      {progress && <p role="status">{progress}</p>}
      <button
        className="telemetry-save-button"
        disabled={!canSave}
        onClick={handleSave}
      >
        {saved
          ? "SESSION SAVED"
          : saving
            ? "SAVING SESSION..."
            : "SAVE SESSION"}
      </button>

      {saved && (
        <p className="telemetry-success" role="status">
          Session saved. Open {isEventSession ? "Team Event Data and select its event" : "Solo Data"} to analyze it.
        </p>
      )}

      {error && (
        <p className="telemetry-error" role="alert">
          {error}
        </p>
      )}

      <p className="telemetry-analysis-note">
        Sessions are saved as unverified analysis results. Original telemetry
        files remain on your computer. Only processed traces are uploaded when enabled.
      </p>
    </section>
  );
}

export default SaveSession;

