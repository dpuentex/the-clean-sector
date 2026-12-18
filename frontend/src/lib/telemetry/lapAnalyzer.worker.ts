import { readIBTMetadata } from "./ibtReader";
import type { TelemetryChannel } from "./ibtReader";

export type LapResult = {
  lap: number;
  lapTime: number;
  timingSource: "reported" | "estimated";
  fuelUsed: number | null;
  pitStatus: "pit" | "track" | "unknown";
};

type WorkerResponse =
  | { type: "progress"; progress: number }
  | { type: "complete"; laps: LapResult[] }
  | { type: "error"; message: string };

const worker = self as unknown as {
  onmessage: ((event: MessageEvent<File>) => void) | null;
  postMessage: (message: WorkerResponse) => void;
};

function readValue(
  view: DataView,
  rowOffset: number,
  channel: TelemetryChannel,
): number {
  const offset = rowOffset + channel.offset;

  switch (channel.type) {
    case 0:
      return view.getInt8(offset);
    case 1:
      return view.getUint8(offset);
    case 2:
      return view.getInt32(offset, true);
    case 3:
      return view.getUint32(offset, true);
    case 4:
      return view.getFloat32(offset, true);
    case 5:
      return view.getFloat64(offset, true);
    default:
      throw new Error("Unsupported telemetry channel type.");
  }
}

async function analyzeLaps(file: File): Promise<LapResult[]> {
  const metadata = await readIBTMetadata(file);

  if (
    metadata.reportedRecordCount !== metadata.recordCount ||
    (file.size - metadata.dataOffset) % metadata.recordSize !== 0
  ) {
    throw new Error("The telemetry recording may be incomplete.");
  }

  function findChannel(name: string) {
    return metadata.channels.find(
      (channel) => channel.name === name && channel.count === 1,
    );
  }

  const sessionTime = findChannel("SessionTime");
  const lapCompleted = findChannel("LapCompleted");
  const lastLapTime = findChannel("LapLastLapTime");
  const fuelLevel = findChannel("FuelLevel");
  const onPitRoad = findChannel("OnPitRoad");
  const sessionNum = findChannel("SessionNum");

  if (!sessionTime || !lapCompleted) {
    throw new Error("Required lap timing channels are missing.");
  }

  const laps: LapResult[] = [];

  const chunkBytes = 8 * 1024 * 1024;

  if (metadata.recordSize > chunkBytes) {
    throw new Error("Unsupported telemetry record size.");
  }

  const rowsPerChunk = Math.max(
    1,
    Math.floor(chunkBytes / metadata.recordSize),
  );

  let previousCompleted: number | null = null;
  let previousTime: number | null = null;
  let previousSession: number | null = null;
  let previousFuel: number | null = null;

  let lapStartTime: number | null = null;
  let lapStartFuel: number | null = null;
  let pitDetected = false;
  let fuelIncrease = 0;

  for (let row = 0; row < metadata.recordCount; row += rowsPerChunk) {
    const rowCount = Math.min(rowsPerChunk, metadata.recordCount - row);

    const start = metadata.dataOffset + row * metadata.recordSize;

    const end = start + rowCount * metadata.recordSize;

    const buffer = await file.slice(start, end).arrayBuffer();
    const view = new DataView(buffer);

    for (let index = 0; index < rowCount; index++) {
      const rowOffset = index * metadata.recordSize;

      const time = readValue(view, rowOffset, sessionTime);

      const completed = readValue(view, rowOffset, lapCompleted);

      const session = sessionNum
        ? readValue(view, rowOffset, sessionNum)
        : null;

      const rawFuel = fuelLevel ? readValue(view, rowOffset, fuelLevel) : null;

      const fuel =
        rawFuel !== null && Number.isFinite(rawFuel) && rawFuel >= 0
          ? rawFuel
          : null;

      const inPit = onPitRoad
        ? readValue(view, rowOffset, onPitRoad) !== 0
        : false;

      if (!Number.isFinite(time) || !Number.isInteger(completed)) {
        lapStartTime = null;
        previousCompleted = null;
        previousTime = null;
        previousFuel = null;
        continue;
      }

      const discontinuity =
        (previousTime !== null &&
          (time < previousTime || time - previousTime > 0.5)) ||
        (previousSession !== null && session !== previousSession) ||
        (previousCompleted !== null &&
          (completed < previousCompleted || completed > previousCompleted + 1));

      if (discontinuity) {
        lapStartTime = null;
        lapStartFuel = null;
        pitDetected = false;
        fuelIncrease = 0;
        previousFuel = null;
        previousCompleted = null;
      }

      if (inPit) {
        pitDetected = true;
      }

      if (fuel !== null && previousFuel !== null && fuel > previousFuel) {
        fuelIncrease += fuel - previousFuel;
      }

      const lapFinished =
        previousCompleted !== null && completed === previousCompleted + 1;

      if (lapFinished) {
        // Ignore the first partial lap in the recording.
        if (lapStartTime !== null && completed > 0) {
          const elapsed = time - lapStartTime;

          const reportedTime = lastLapTime
            ? readValue(view, rowOffset, lastLapTime)
            : null;

          const reportedTimeMatches =
            reportedTime !== null &&
            Number.isFinite(reportedTime) &&
            reportedTime > 0 &&
            Math.abs(reportedTime - elapsed) < 0.2;

          const lapTime = reportedTimeMatches ? reportedTime! : elapsed;

          let fuelUsed: number | null = null;

          if (
            fuel !== null &&
            lapStartFuel !== null &&
            fuelIncrease < 0.25 &&
            lapStartFuel >= fuel &&
            fuelLevel?.unit.toLowerCase() === "l"
          ) {
            fuelUsed = lapStartFuel - fuel;
          }

          if (Number.isFinite(lapTime) && lapTime > 0) {
            laps.push({
              lap: completed,
              lapTime,
              timingSource: reportedTimeMatches ? "reported" : "estimated",
              fuelUsed,
              pitStatus: !onPitRoad ? "unknown" : pitDetected ? "pit" : "track",
            });
          }
        }

        // Begin tracking the next complete lap.
        lapStartTime = time;
        lapStartFuel = fuel;
        pitDetected = inPit;
        fuelIncrease = 0;
      }

      previousCompleted = completed;
      previousTime = time;
      previousSession = session;
      previousFuel = fuel;
    }

    worker.postMessage({
      type: "progress",
      progress: Math.min(
        100,
        Math.round(((row + rowCount) / metadata.recordCount) * 100),
      ),
    });
  }

  return laps;
}

worker.onmessage = async (event: MessageEvent<File>) => {
  try {
    const laps = await analyzeLaps(event.data);

    worker.postMessage({
      type: "complete",
      laps,
    });
  } catch (error) {
    worker.postMessage({
      type: "error",
      message:
        error instanceof Error ? error.message : "Unable to analyze recording.",
    });
  }
};
