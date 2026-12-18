import { useEffect, useState } from "react";

import type { LapResult } from "../lib/telemetry/lapAnalyzer.worker";
import SaveSession from "./SaveSession";

type LapAnalysisProps = {
  file: File;
};

type AnalysisMessage =
  | { type: "progress"; progress: number }
  | { type: "complete"; laps: LapResult[] }
  | { type: "error"; message: string };

function formatLapTime(seconds: number) {
  const totalMs = Math.round(seconds * 1000);

  const minutes = Math.floor(totalMs / 60000);

  const remainingSeconds = Math.floor((totalMs % 60000) / 1000);

  const milliseconds = totalMs % 1000;

  return `${minutes}:${String(remainingSeconds).padStart(
    2,
    "0",
  )}.${String(milliseconds).padStart(3, "0")}`;
}

function LapAnalysis({ file }: LapAnalysisProps) {
  const [laps, setLaps] = useState<LapResult[]>([]);
  const [progress, setProgress] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    const worker = new Worker(
      new URL("../lib/telemetry/lapAnalyzer.worker.ts", import.meta.url),
      { type: "module" },
    );

    worker.onmessage = (event: MessageEvent<AnalysisMessage>) => {
      const message = event.data;

      if (message.type === "progress") {
        setProgress(message.progress);
      }

      if (message.type === "complete") {
        setLaps(message.laps);
        setProgress(100);
        setLoading(false);
        worker.terminate();
      }

      if (message.type === "error") {
        setError(message.message);
        setLoading(false);
        worker.terminate();
      }
    };

    worker.onerror = () => {
      setError("The telemetry analysis worker failed.");
      setLoading(false);
      worker.terminate();
    };

    worker.postMessage(file);

    return () => {
      worker.terminate();
    };
  }, [file]);

  const trackLaps = laps.filter((lap) => lap.pitStatus === "track");

  const fastestLap =
    trackLaps.length > 0
      ? Math.min(...trackLaps.map((lap) => lap.lapTime))
      : null;

  const averageLap =
    trackLaps.length > 0
      ? trackLaps.reduce((total, lap) => total + lap.lapTime, 0) /
        trackLaps.length
      : null;

  const fuelLaps = trackLaps.filter((lap) => lap.fuelUsed !== null);

  const averageFuel =
    fuelLaps.length > 0
      ? fuelLaps.reduce((total, lap) => total + (lap.fuelUsed ?? 0), 0) /
        fuelLaps.length
      : null;

  const consistency =
    averageLap !== null && trackLaps.length > 1
      ? Math.sqrt(
          trackLaps.reduce(
            (total, lap) => total + (lap.lapTime - averageLap) ** 2,
            0,
          ) / trackLaps.length,
        )
      : null;

  if (loading) {
    return (
      <section className="telemetry-results">
        <h2>ANALYZING SESSION.</h2>

        <div className="telemetry-progress">
          <div style={{ width: `${progress}%` }}></div>
        </div>

        <p>{progress}% processed</p>
      </section>
    );
  }

  if (error) {
    return (
      <section className="telemetry-results">
        <p className="telemetry-error" role="alert">
          {error}
        </p>
      </section>
    );
  }

  return (
    <section className="telemetry-results">
      <span className="telemetry-status">ANALYSIS COMPLETE</span>

      <h2>SESSION PERFORMANCE.</h2>

      <div className="telemetry-stats">
        <div>
          <span>COMPLETE LAPS</span>
          <strong>{laps.length}</strong>
        </div>

        <div>
          <span>ON-TRACK LAPS</span>
          <strong>{trackLaps.length}</strong>
        </div>

        <div>
          <span>FASTEST LAP</span>
          <strong>
            {fastestLap !== null ? formatLapTime(fastestLap) : "—"}
          </strong>
        </div>

        <div>
          <span>AVERAGE LAP</span>
          <strong>
            {averageLap !== null ? formatLapTime(averageLap) : "—"}
          </strong>
        </div>

        <div>
          <span>AVERAGE FUEL / LAP</span>
          <strong>
            {averageFuel !== null ? `${averageFuel.toFixed(2)} L` : "—"}
          </strong>
        </div>

        <div>
          <span>LAP TIME DEVIATION</span>
          <strong>
            {consistency !== null ? `${consistency.toFixed(3)}s` : "—"}
          </strong>
        </div>
      </div>

      <h2 className="telemetry-lap-heading">LAP BREAKDOWN.</h2>

      {laps.length === 0 ? (
        <p>No complete laps were detected.</p>
      ) : (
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
                      lap.lapTime === fastestLap && lap.pitStatus === "track"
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

                  <td>{lap.timingSource}</td>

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

      <p className="telemetry-analysis-note">
        Partial laps and detected interruptions are excluded. Pace statistics
        exclude detected pit-road laps, but do not yet exclude official invalid
        laps or incident laps.
      </p>
      {laps.length > 0 && <SaveSession file={file} laps={laps} />}
    </section>
  );
}

export default LapAnalysis;
