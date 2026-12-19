type PerformanceSession = {
  member_id: string;
  file_name: string;
  session_type: string;
  review_status: string;
  is_test: boolean;
  laps: unknown;
  excluded_lap_indices: number[];
  team_members: { full_name: string } | null;
};

type PerformanceProps = {
  sessions: PerformanceSession[];
};

type PerformanceLap = {
  lapTime: number;
  fuelUsed: number | null;
  pitStatus: string;
};

const categoryLabels: Record<string, string> = {
  event_solo_practice: "Solo Test",
  event_team_practice: "Team Practice",
  event_team_race: "Team Race",
};

function isPerformanceLap(value: unknown): value is PerformanceLap {
  if (typeof value !== "object" || value === null) return false;
  const lap = value as Partial<PerformanceLap>;
  return (
    typeof lap.lapTime === "number" &&
    Number.isFinite(lap.lapTime) &&
    lap.lapTime > 0 &&
    lap.pitStatus === "track" &&
    (lap.fuelUsed === null ||
      (typeof lap.fuelUsed === "number" &&
        Number.isFinite(lap.fuelUsed) &&
        lap.fuelUsed >= 0))
  );
}

function getIncludedLaps(session: PerformanceSession): PerformanceLap[] {
  if (!Array.isArray(session.laps)) return [];
  const excluded = new Set(session.excluded_lap_indices ?? []);
  return session.laps.flatMap((value: unknown, index: number) =>
    !excluded.has(index) && isPerformanceLap(value) ? [value] : [],
  );
}

function formatLapTime(seconds: number) {
  const totalMs = Math.round(seconds * 1000);
  const minutes = Math.floor(totalMs / 60000);
  const secs = Math.floor((totalMs % 60000) / 1000);
  const ms = totalMs % 1000;
  return `${minutes}:${String(secs).padStart(2, "0")}.${String(ms).padStart(3, "0")}`;
}

function DriverPerformance({ sessions }: PerformanceProps) {
  const realSessions = sessions.filter(
    (session) =>
      session.is_test === false &&
      session.file_name !== "TCS-SYNTHETIC-test-session.ibt",
  );

  const eligibleSessions = realSessions.filter(
    (session) =>
      session.review_status === "verified" &&
      getIncludedLaps(session).length > 0,
  );

  const pendingCount = realSessions.filter(
    (session) => session.review_status === "unverified",
  ).length;

  const groupedSessions = new Map<string, PerformanceSession[]>();

  for (const session of eligibleSessions) {
    const key = `${session.member_id}-${session.session_type}`;
    const group = groupedSessions.get(key) ?? [];
    group.push(session);
    groupedSessions.set(key, group);
  }

  if (eligibleSessions.length === 0) {
    return (
      <section className="dashboard-empty">
        <h2>No verified performance data available.</h2>
        <p>
          {pendingCount > 0
            ? `${pendingCount} session(s) awaiting verification. Open a lap breakdown to review the session if you are an admin.`
            : "Import and verify real event telemetry with included on-track laps to generate driver performance reports."}
        </p>
        <p>Unverified, rejected and synthetic sessions are excluded.</p>
      </section>
    );
  }

  return (
    <section className="driver-performance">
      <h2>DRIVER PERFORMANCE.</h2>
      <p className="telemetry-analysis-note">
        Verified matching sessions only. Pit laps, excluded laps, rejected
        sessions and synthetic data are not counted.
      </p>
      {pendingCount > 0 && (
        <p className="telemetry-analysis-note">
          {pendingCount} matching session(s) awaiting verification.
        </p>
      )}
      {Array.from(groupedSessions.entries()).map(([key, driverSessions]) => {
        const firstSession = driverSessions[0];
        const laps = driverSessions.flatMap(getIncludedLaps);
        const fastest = laps.reduce(
          (best, lap) => Math.min(best, lap.lapTime),
          Infinity,
        );
        const average =
          laps.reduce((sum, lap) => sum + lap.lapTime, 0) / laps.length;
        const deviation =
          laps.length > 1
            ? Math.sqrt(
                laps.reduce(
                  (sum, lap) => sum + Math.pow(lap.lapTime - average, 2),
                  0,
                ) / laps.length,
              )
            : null;

        const fuelLaps = laps.filter((lap) => lap.fuelUsed !== null);
        const averageFuel =
          fuelLaps.length > 0
            ? fuelLaps.reduce((sum, lap) => sum + (lap.fuelUsed ?? 0), 0) /
              fuelLaps.length
            : null;

        return (
          <article key={key} className="session-history-card">
            <div className="session-card-header">
              <div>
                <span className="session-event">
                  {categoryLabels[firstSession.session_type] ??
                    firstSession.session_type}
                </span>
                <h3>{firstSession.team_members?.full_name ?? "Team member"}</h3>
                <p>{driverSessions.length} verified session(s)</p>
              </div>
              <span className="session-verified">VERIFIED</span>
            </div>
            <div className="telemetry-stats">
              <div>
                <span>ON-TRACK LAPS</span>
                <strong>{laps.length}</strong>
              </div>
              <div>
                <span>FASTEST LAP</span>
                <strong>{formatLapTime(fastest)}</strong>
              </div>
              <div>
                <span>AVERAGE LAP</span>
                <strong>{formatLapTime(average)}</strong>
              </div>
              <div>
                <span>FUEL / LAP</span>
                <strong>
                  {averageFuel !== null ? `${averageFuel.toFixed(2)} L` : "—"}
                </strong>
              </div>
              <div>
                <span>LAP TIME DEVIATION</span>
                <strong>
                  {deviation !== null ? `${deviation.toFixed(3)}s` : "—"}
                </strong>
              </div>
              <div>
                <span>FUEL SAMPLE LAPS</span>
                <strong>{fuelLaps.length}</strong>
              </div>
            </div>
          </article>
        );
      })}
    </section>
  );
}

export default DriverPerformance;
