import { carLabel, parseRecordingName } from "./performanceModel";

// Display only: keep the original filename and all matching/identity checks intact.
export function recordingDisplay(fileName: string) {
  const parsed = parseRecordingName(fileName);
  if (!parsed) return null;
  const track = parsed.track
    .replace(/[_-]+/g, " ")
    .replace(/\bgrandprix\b/g, "grand prix")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/\b\w/g, letter => letter.toUpperCase());
  const [date, time] = parsed.recorded.split(" ");
  // Filename time has no timezone. Format the date without shifting the clock.
  const calendar = new Date(date + "T00:00:00Z");
  const validDate = Number.isFinite(calendar.getTime()) &&
    calendar.toISOString().slice(0, 10) === date;
  const dateLabel = validDate
    ? new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" }).format(calendar)
    : date;
  return { track: track || parsed.track, car: carLabel(parsed.car), recorded: dateLabel + " · " + time };
}
