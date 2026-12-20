import { useState } from "react";
import type { ChangeEvent } from "react";

import { readIBTMetadata } from "../lib/telemetry/ibtReader";

import type { IBTMetadata } from "../lib/telemetry/ibtReader";
import LapAnalysis from "./LapAnalysis";
import "../styles/telemetry.css";

function Telemetry() {
  const [metadata, setMetadata] = useState<IBTMetadata | null>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function handleFileChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];

    if (!file) return;

    setLoading(true);
    setError("");
    setMetadata(null);
    setSelectedFile(null);

    try {
      const result = await readIBTMetadata(file);

      setMetadata(result);
      setSelectedFile(file);
    } catch (error) {
      setError(
        error instanceof Error
          ? error.message
          : "Unable to read telemetry file.",
      );
    } finally {
      setLoading(false);
      event.target.value = "";
    }
  }

  function formatDuration(seconds: number) {
    const total = Math.floor(seconds);
    const hours = Math.floor(total / 3600);
    const minutes = Math.floor((total % 3600) / 60);
    const remainingSeconds = total % 60;

    return `${hours}h ${minutes}m ${remainingSeconds}s`;
  }

  const requiredChannels = [
    "SessionTime",
    "Lap",
    "LapCompleted",
    "LapLastLapTime",
    "LapCurrentLapTime",
    "LapDistPct",
    "Speed",
    "FuelLevel",
    "Throttle",
    "Brake",
    "Gear",
    "TrackTemp",
    "AirTemp",
  ];

  return (
    <section className="telemetry">
      <div className="telemetry-upload">
        <h2>IMPORT TELEMETRY.</h2>

        <p>Select an iRacing telemetry recording for local analysis.</p>

        <label className="telemetry-file-label">
          {loading ? "READING FILE..." : "SELECT .IBT FILE"}

          <input
            type="file"
            accept=".ibt"
            onChange={handleFileChange}
            disabled={loading}
          />
        </label>

        <p className="telemetry-privacy">
          Your original telemetry file stays on your computer.
        </p>

        {error && (
          <p className="telemetry-error" role="alert">
            {error}
          </p>
        )}
      </div>
      {selectedFile && (
        <LapAnalysis
          key={`${selectedFile.name}-${selectedFile.lastModified}`}
          file={selectedFile}
        />
      )}
      {metadata && (
        <>
          <section className="telemetry-results">
            <div className="telemetry-file-header">
              <span className="telemetry-status">FILE READ SUCCESSFULLY</span>

              <h2>{metadata.fileName}</h2>
            </div>

            <div className="telemetry-stats">
              <div>
                <span>FILE SIZE</span>
                <strong>{metadata.fileSizeMB.toFixed(2)} MB</strong>
              </div>

              <div>
                <span>SAMPLE RATE</span>
                <strong>{metadata.tickRate} Hz</strong>
              </div>

              <div>
                <span>CHANNELS</span>
                <strong>{metadata.variableCount}</strong>
              </div>

              <div>
                <span>DATA RECORDS</span>
                <strong>{metadata.recordCount.toLocaleString()}</strong>
              </div>

              <div>
                <span>RECORDING DURATION</span>
                <strong>{formatDuration(metadata.durationSeconds)}</strong>
              </div>

              <div>
                <span>FORMAT VERSION</span>
                <strong>{metadata.version}</strong>
              </div>
            </div>

            {metadata.recordCount !== metadata.reportedRecordCount && (
              <p className="telemetry-error">
                The reported and calculated recording lengths differ. Further
                validation is required.
              </p>
            )}
          </section>

          <section className="telemetry-channels">
            <h2>TELEMETRY CHANNELS.</h2>

            <div className="telemetry-channel-list">
              {requiredChannels.map((name) => {
                const available = metadata.channels.some(
                  (channel) => channel.name === name,
                );

                return (
                  <div className="telemetry-channel" key={name}>
                    <span>{name}</span>

                    <span
                      className={
                        available ? "channel-available" : "channel-missing"
                      }
                    >
                      {available ? "AVAILABLE" : "NOT FOUND"}
                    </span>
                  </div>
                );
              })}
            </div>
          </section>
        </>
      )}
    </section>
  );
}

export default Telemetry;

