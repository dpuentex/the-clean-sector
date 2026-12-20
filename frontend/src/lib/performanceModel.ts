import { analysisRows, realSession, stats } from "./telemetryAnalysis";
import type { AnalysisSession } from "./telemetryAnalysis";

export type PerformanceRecord = AnalysisSession & { member_id: string };
export const sessionTypes = [
  { id: "general_practice", label: "Solo practice" },
  { id: "general_race", label: "Solo race" },
  { id: "event_solo_practice", label: "Verified event solo test" },
] as const;
export function parseRecordingName(name: string) {
  // iRacing's standard recording filename: car_track YYYY-MM-DD HH-MM-SS.ibt.
  // Do not guess metadata for renamed files. Do not collapse track configurations.
  const m = /^([a-z0-9]+)_(.+?)\s+(\d{4}-\d{2}-\d{2})\s+(\d{2}-\d{2}-\d{2})\.ibt$/i.exec(name.trim());
  if (!m) return null;
  const car = m[1].toLowerCase();
  const track = m[2].trim().toLowerCase();
  const recorded = m[3] + " " + m[4].replace(/-/g, ":");
  if (!track) return null;
  return { car, track, recorded };
}
export function carLabel(car: string) {
  const known: Record<string,string> = { porsche992rgt3: "Porsche 911 GT3 R (992)", porsche9922cup: "Porsche 911 GT3 Cup (992.2)" };
  return known[car] ?? car;
}
export function eligibleRecord(s: PerformanceRecord) {
  return realSession(s) && s.review_status !== "rejected" &&
    (s.session_type === "general_race" || s.session_type === "general_practice" ||
      (s.session_type === "event_solo_practice" && s.review_status === "verified"));
}
export function prepareRecords(records: PerformanceRecord[]) {
  return records.filter(eligibleRecord).flatMap(record => {
    const combination = parseRecordingName(record.file_name);
    if (!combination) return [];
    const rows = analysisRows(record);
    return [{ record, ...combination, rows, summary: stats(rows) }];
  });
}
export type PreparedRecord = ReturnType<typeof prepareRecords>[number];
export function selectRecords(records: PreparedRecord[], car: string, track: string, type: string) {
  return records.filter(r => r.car === car && r.track === track && r.record.session_type === type);
}
export function summarizeRecords(records: PreparedRecord[]) {
  const valid = records.filter(r => r.summary.count > 0);
  const rows = valid.flatMap(r => r.rows);
  const result = stats(rows);
  const chronological = valid.slice().sort((a,b) => a.recorded.localeCompare(b.recorded) ||
    a.record.created_at.localeCompare(b.record.created_at) || a.record.id.localeCompare(b.record.id));
  const first = chronological[0];
  const latest = chronological[chronological.length-1];
  const best = chronological.reduce<PreparedRecord | undefined>((current, next) =>
    current === undefined || (next.summary.best ?? Infinity) < (current.summary.best ?? Infinity) ? next : current, undefined);
  const change = first && latest && chronological.length > 1 && first.summary.best !== null && latest.summary.best !== null
    ? latest.summary.best - first.summary.best : null;
  return { ...result, sessions: valid.length, chronological, first, latest, bestRecord: best, change };
}
