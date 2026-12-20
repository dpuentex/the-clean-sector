export type AnalysisSession = {
  id: string;
  file_name: string;
  session_type: string;
  created_at: string;
  review_status: string;
  is_test: boolean;
  laps: unknown;
  excluded_lap_indices: number[];
  team_members: { full_name: string } | null;
};

export type AnalysisLap = {
  index: number;
  lap: number;
  lapTime: number;
  fuelUsed: number | null;
  eligible: boolean;
  reason: string;
};

export type Metric = "lapTime" | "fuelUsed";

export function analysisRows(session: AnalysisSession): AnalysisLap[] {
  if (!Array.isArray(session.laps)) return [];
  const excluded = new Set(session.excluded_lap_indices ?? []);
  return session.laps.flatMap((value: unknown, index: number) => {
    if (!value || typeof value !== "object") return [];
    const row = value as Record<string, unknown>;
    const { lap, lapTime, fuelUsed, pitStatus } = row;
    if (typeof lap !== "number" || !Number.isInteger(lap) ||
      typeof lapTime !== "number" || !Number.isFinite(lapTime) || lapTime <= 0 ||
      !(fuelUsed === null || typeof fuelUsed === "number" && Number.isFinite(fuelUsed) && fuelUsed >= 0) ||
      !["track", "pit", "unknown"].includes(String(pitStatus))) return [];
    const reason = excluded.has(index) ? "Excluded" : pitStatus === "pit" ? "Pit road" : pitStatus !== "track" ? "Unknown pit status" : "";
    return [{ index, lap, lapTime, fuelUsed: fuelUsed as number | null, eligible: !reason, reason }];
  });
}

export function realSession(s: AnalysisSession) {
  return s.is_test === false && s.file_name !== "TCS-SYNTHETIC-test-session.ibt";
}
export function formatTime(seconds: number) {
  const ms = Math.round(seconds * 1000);
  return Math.floor(ms / 60000) + ":" + String(Math.floor(ms / 1000) % 60).padStart(2,"0") + "." + String(ms % 1000).padStart(3,"0");
}
export function stats(rows: AnalysisLap[]) {
  const valid = rows.filter(r => r.eligible);
  const laps = valid.map(r => r.lapTime);
  const fuel = valid.flatMap(r => r.fuelUsed === null ? [] : [r.fuelUsed]);
  const mean = (a: number[]) => a.length ? a.reduce((s,v) => s+v,0)/a.length : null;
  const avg = mean(laps);
  const best = laps.length ? laps.reduce((a,b) => Math.min(a,b)) : null;
  return { count: laps.length, avg, best, spread: avg !== null && laps.length > 1 ? Math.sqrt(laps.reduce((s,v) => s+(v-avg)**2,0)/laps.length) : null,
    fuelAvg: mean(fuel), fuelCount: fuel.length, fuelTotal: fuel.reduce((s,v) => s+v,0) };
}

export function metricValue(row: AnalysisLap | undefined, metric: Metric) {
  if (!row?.eligible) return null;
  return row[metric];
}
