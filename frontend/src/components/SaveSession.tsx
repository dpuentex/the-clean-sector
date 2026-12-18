import { useEffect, useState } from "react";
import { supabase } from "../lib/supabase";

import { readIBTMetadata } from "../lib/telemetry/ibtReader";

import type { LapResult } from "../lib/telemetry/lapAnalyzer.worker";

type RaceEvent = {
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
  const [eventId, setEventId] = useState("");
  const [loadingEvents, setLoadingEvents] = useState(true);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;

    async function fetchEvents() {
      try {
        const { data, error } = await supabase
          .from("race_events")
          .select("id, name, status")
          .order("created_at", { ascending: false });

        if (cancelled) return;

        if (error) {
          setError("Unable to load race events.");
        } else {
          setEvents(data ?? []);
        }
      } catch {
        if (!cancelled) {
          setError("Unable to connect to the database.");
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
    if (saving || saved || !eventId || laps.length === 0) {
      return;
    }

    setSaving(true);
    setError("");

    try {
      const metadata = await readIBTMetadata(file);

      const { error } = await supabase.from("telemetry_sessions").insert({
        race_event_id: eventId === "general" ? null : eventId,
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

      <p>
        Associate this recording with a team event or save it as a general race
        or practice session.
      </p>

      <div className="telemetry-save-field">
        <label htmlFor="race-event">ASSOCIATED EVENT</label>

        <select
          id="race-event"
          value={eventId}
          disabled={loadingEvents || saving || saved}
          onChange={(event) => setEventId(event.target.value)}
        >
          <option value="">Select an event</option>

          <option value="general">General Race / Practice</option>

          {events.map((event) => (
            <option key={event.id} value={event.id}>
              {event.name}
            </option>
          ))}
        </select>
      </div>

      <button
        className="telemetry-save-button"
        disabled={
          loadingEvents || saving || saved || !eventId || laps.length === 0
        }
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
          Session saved successfully to The Clean Sector database.
        </p>
      )}

      {error && (
        <p className="telemetry-error" role="alert">
          {error}
        </p>
      )}

      <p className="telemetry-analysis-note">
        Sessions are saved as unverified analysis results. Original telemetry
        files remain on your computer.
      </p>
    </section>
  );
}

export default SaveSession;
