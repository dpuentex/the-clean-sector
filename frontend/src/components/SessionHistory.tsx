import { useEffect, useState } from "react";
import { supabase } from "../lib/supabase";

import type { LapResult } from "../lib/telemetry/lapAnalyzer.worker";

import "../styles/telemetry.css";

type SavedSession = {
  id: string;
  file_name: string;
  created_at: string;
  review_status: string;
  laps: unknown;
  race_events: {
    name: string;
  } | null;
  team_members: {
    full_name: string;
  } | null;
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

  return `${minutes}:${String(secs).padStart(2, "0")}.${String(ms).padStart(
    3,
    "0",
  )}`;
}

function SessionHistory() {
  const [sessions, setSessions] = useState<SavedSession[]>([]);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;

    async function fetchSessions() {
      try {
        const { data, error } = await supabase
          .from("telemetry_sessions")
          .select(
            `
            id,
            file_name,
            created_at,
            review_status,
            laps,
            race_events(name),
            team_members(full_name)
          `,
          )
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
  }, []);

  const filteredSessions = sessions.filter((session) => {
    const query = search.toLowerCase();

    return (
      session.file_name.toLowerCase().includes(query) ||
      (session.team_members?.full_name ?? "").toLowerCase().includes(query) ||
      (session.race_events?.name ?? "General Race / Practice")
        .toLowerCase()
        .includes(query)
    );
  });

  if (loading) {
    return (
      <section className="dashboard-empty">Loading session history...</section>
    );
  }

  if (error) {
    return (
      <section className="dashboard-empty" role="alert">
        {error}
      </section>
    );
  }

  return (
    <section className="session-history">
      <div className="session-history-header">
        <div>
          <h2>SESSION HISTORY.</h2>

          <p>{sessions.length} recently saved telemetry sessions</p>
        </div>

        <input
          type="search"
          placeholder="Search sessions..."
          aria-label="Search telemetry sessions"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
        />
      </div>

      {filteredSessions.length === 0 && (
        <div className="dashboard-empty">
          <h2>No sessions found.</h2>
          <p>Saved telemetry sessions will appear here.</p>
        </div>
      )}

      {filteredSessions.map((session) => {
        const laps = Array.isArray(session.laps)
          ? session.laps.filter(isLapResult)
          : [];

        const trackLaps = laps.filter((lap) => lap.pitStatus === "track");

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

        return (
          <article className="session-history-card" key={session.id}>
            <div className="session-card-header">
              <div>
                <span className="session-event">
                  {session.race_events?.name ?? "General Race / Practice"}
                </span>

                <h3>{session.file_name}</h3>

                <p>
                  {session.team_members?.full_name ?? "Team member"}
                  {" · "}
                  {new Date(session.created_at).toLocaleString()}
                </p>
              </div>

              <span
                className={
                  session.review_status === "verified"
                    ? "session-verified"
                    : "session-unverified"
                }
              >
                {session.review_status.toUpperCase()}
              </span>
            </div>

            <div className="telemetry-stats">
              <div>
                <span>COMPLETE LAPS</span>
                <strong>{laps.length}</strong>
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
                  {averageFuel !== null ? `${averageFuel.toFixed(2)} L` : "—"}
                </strong>
              </div>
            </div>

            <button
              className="session-details-button"
              aria-expanded={expanded}
              onClick={() => setExpandedId(expanded ? null : session.id)}
            >
              {expanded ? "HIDE LAP BREAKDOWN" : "VIEW LAP BREAKDOWN"}
            </button>

            {expanded && (
              <div className="telemetry-table-wrapper">
                <table className="telemetry-lap-table">
                  <thead>
                    <tr>
                      <th>Lap</th>
                      <th>Lap Time</th>
                      <th>Fuel Used</th>
                      <th>Timing</th>
                      <th>Status</th>
                    </tr>
                  </thead>

                  <tbody>
                    {laps.map((lap, index) => (
                      <tr key={`${lap.lap}-${index}`}>
                        <td>{lap.lap}</td>

                        <td
                          className={
                            lap.lapTime === fastest && lap.pitStatus === "track"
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
                          {lap.timingSource === "reported"
                            ? "Reported"
                            : "Estimated"}
                        </td>

                        <td>
                          {lap.pitStatus === "pit"
                            ? "PIT ROAD"
                            : lap.pitStatus === "track"
                              ? "ON TRACK"
                              : "UNKNOWN"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </article>
        );
      })}
    </section>
  );
}

export default SessionHistory;
