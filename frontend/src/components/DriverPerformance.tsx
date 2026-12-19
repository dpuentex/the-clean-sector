import { useState } from "react";
import "../styles/driver-comparison.css";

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


type DriverSummary = {
  key: string;
  name: string;
  sessionType: string;
  sessions: number;
  laps: number;
  fastest: number;
  average: number;
  deviation: number | null;
  averageFuel: number | null;
  fuelSamples: number;
};

type SortKey = "average" | "fastest" | "deviation" | "averageFuel" | "laps";

function summarize(key: string, sessions: PerformanceSession[]): DriverSummary {
  const first = sessions[0];
  const laps = sessions.flatMap(getIncludedLaps);
  const average = laps.reduce((sum, lap) => sum + lap.lapTime, 0) / laps.length;
  const fuel = laps.flatMap((lap) => lap.fuelUsed === null ? [] : [lap.fuelUsed]);
  return {
    key,
    name: first.team_members?.full_name ?? "Team member",
    sessionType: first.session_type,
    sessions: sessions.length,
    laps: laps.length,
    fastest: laps.reduce((best, lap) => Math.min(best, lap.lapTime), Infinity),
    average,
    deviation: laps.length > 1
      ? Math.sqrt(laps.reduce((sum, lap) => sum + (lap.lapTime - average) ** 2, 0) / laps.length)
      : null,
    averageFuel: fuel.length > 0
      ? fuel.reduce((sum, value) => sum + value, 0) / fuel.length
      : null,
    fuelSamples: fuel.length,
  };
}

function compareSummaries(a: DriverSummary, b: DriverSummary, sort: SortKey) {
  const av = a[sort];
  const bv = b[sort];
  if (av === null) return bv === null ? a.name.localeCompare(b.name) : 1;
  if (bv === null) return -1;
  return (sort === "laps" ? bv - av : av - bv) || a.name.localeCompare(b.name);
}

function DriverComparison({ summaries }: { summaries: DriverSummary[] }) {
  const [sort, setSort] = useState<SortKey>("average");

  return (
    <section className="driver-comparison" aria-label="Driver comparison">
      <div className="driver-comparison-heading">
        <div>
          <h2>DRIVER COMPARISON.</h2>
          <p>Compare verified sessions within the same event and category.</p>
        </div>
        <div className="driver-comparison-sort">
          <label htmlFor="comparison-sort">SORT BY</label>
          <select id="comparison-sort" value={sort}
            onChange={(event) => setSort(event.target.value as SortKey)}>
            <option value="average">Average lap</option>
            <option value="fastest">Fastest lap</option>
            <option value="deviation">Consistency</option>
            <option value="averageFuel">Fuel / lap</option>
            <option value="laps">Most laps</option>
          </select>
        </div>
      </div>

      {Object.entries(categoryLabels).map(([category, label]) => {
        const rows = summaries.filter((driver) => driver.sessionType === category);
        if (!rows.length) return null;
        const shared = category !== "event_solo_practice";
        const sorted = [...rows].sort((a, b) => compareSummaries(a, b, sort));
        const bestAverage = rows.reduce((best, driver) => Math.min(best, driver.average), Infinity);
        const bestLap = rows.reduce((best, driver) => Math.min(best, driver.fastest), Infinity);

        return (
          <div className="driver-comparison-category" key={category}>
            <div className="driver-comparison-category-header">
              <h3>{label.toUpperCase()}</h3>
              <span>{rows.length} {shared ? "submitter" : "driver"}{rows.length !== 1 ? "s" : ""}</span>
            </div>
            {shared && (
              <p className="driver-comparison-note">
                Shared-car sessions are grouped by uploader. Laps may include
                multiple drivers, so these are recording-level comparisons,
                not individual driver rankings.
              </p>
            )}
            {rows.length === 1 && (
              <p className="driver-comparison-note">
                Only one matching {shared ? "submitter" : "driver"} has verified
                data. Select All Drivers or verify more recordings to compare.
              </p>
            )}
            <div className="driver-comparison-scroll" tabIndex={0}
              role="region" aria-label={label + " comparison table"}>
              <table className="driver-comparison-table">
                <thead>
                  <tr>
                    <th scope="col">{shared ? "Uploaded by" : "Driver"}</th>
                    <th scope="col">Best lap</th>
                    <th scope="col">Avg. lap</th>
                    <th scope="col" title="Gap to the quickest average in the current category">Avg. gap</th>
                    <th scope="col" title="Standard deviation of included lap times">Consistency</th>
                    <th scope="col">Fuel / lap</th>
                    <th scope="col">Laps</th>
                    <th scope="col">Sessions</th>
                  </tr>
                </thead>
                <tbody>
                  {sorted.map((driver) => (
                    <tr key={driver.key}>
                      <th scope="row">{driver.name}</th>
                      <td className={driver.fastest === bestLap && rows.length > 1 ? "comparison-best-lap" : undefined}>
                        {formatLapTime(driver.fastest)}
                      </td>
                      <td className={driver.average === bestAverage && rows.length > 1 ? "comparison-best-average" : undefined}>
                        {formatLapTime(driver.average)}
                      </td>
                      <td className="comparison-gap">
                        {rows.length === 1 ? "—" : driver.average === bestAverage
                          ? "0.000s" : "+" + (driver.average - bestAverage).toFixed(3) + "s"}
                      </td>
                      <td>{driver.deviation === null ? "—" : driver.deviation.toFixed(3) + "s"}</td>
                      <td>
                        {driver.averageFuel === null ? "—" : driver.averageFuel.toFixed(2) + " L"}
                        {driver.fuelSamples > 0 && <small>{driver.fuelSamples} samples</small>}
                      </td>
                      <td>{driver.laps}</td>
                      <td>{driver.sessions}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        );
      })}
      <p className="driver-comparison-note comparison-footnote">
        Lower lap times, deviation and fuel use are not necessarily better if
        conditions, car setup, fuel saving or traffic differ. Results reflect the
        current session filters and are not adjusted for those factors.
      </p>
    </section>
  );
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
    const key = session.member_id + "-" + session.session_type;
    const group = groupedSessions.get(key) ?? [];
    group.push(session);
    groupedSessions.set(key, group);
  }

  const summaries = Array.from(groupedSessions.entries())
    .map(([key, group]) => summarize(key, group));

  if (summaries.length === 0) {
    return (
      <section className="dashboard-empty">
        <h2>No verified performance data available.</h2>
        <p>
          {pendingCount > 0
            ? pendingCount + " session(s) awaiting verification. Open a lap breakdown to review the session if you are an admin."
            : "Import and verify real event telemetry with included on-track laps to generate driver performance reports."}
        </p>
        <p>Unverified, rejected and synthetic sessions are excluded.</p>
      </section>
    );
  }

  return (
    <>
      <DriverComparison summaries={summaries} />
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
        {summaries.map((driver) => (
          <article key={driver.key} className="session-history-card">
            <div className="session-card-header">
              <div>
                <span className="session-event">
                  {categoryLabels[driver.sessionType] ?? driver.sessionType}
                </span>
                <h3>{driver.name}</h3>
                <p>{driver.sessions} verified session(s)</p>
              </div>
              <span className="session-verified">VERIFIED</span>
            </div>
            {driver.sessionType !== "event_solo_practice" && (
              <p className="telemetry-analysis-note">
                Uploaded recordings may contain laps by multiple drivers.
              </p>
            )}
            <div className="telemetry-stats">
              <div><span>ON-TRACK LAPS</span><strong>{driver.laps}</strong></div>
              <div><span>FASTEST LAP</span><strong>{formatLapTime(driver.fastest)}</strong></div>
              <div><span>AVERAGE LAP</span><strong>{formatLapTime(driver.average)}</strong></div>
              <div>
                <span>FUEL / LAP</span>
                <strong>{driver.averageFuel !== null ? driver.averageFuel.toFixed(2) + " L" : "—"}</strong>
              </div>
              <div>
                <span>LAP TIME DEVIATION</span>
                <strong>{driver.deviation !== null ? driver.deviation.toFixed(3) + "s" : "—"}</strong>
              </div>
              <div><span>FUEL SAMPLE LAPS</span><strong>{driver.fuelSamples}</strong></div>
            </div>
          </article>
        ))}
      </section>
    </>
  );
}

export default DriverPerformance;
