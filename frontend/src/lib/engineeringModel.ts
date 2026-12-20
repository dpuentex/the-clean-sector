import { analysisRows, realSession, stats } from "./telemetryAnalysis";
import type { AnalysisSession } from "./telemetryAnalysis";
import { parseRecordingName } from "./performanceModel";

export type EngineeringSession = AnalysisSession & { member_id: string; race_event_id: string };
export type SetupRevision = { id:string; setup_name:string; revision:number; status:string };
export type SetupLink = { session_id:string; team_setup_id:string | null };
export const categories = [
  { id:"event_solo_practice", label:"Solo testing" },
  { id:"event_team_practice", label:"Team practice" },
  { id:"event_team_race", label:"Team race" },
];
export const UNLINKED = "__unlinked__";
export function prepareEvidence(sessions: EngineeringSession[], eventId:string, links:SetupLink[]) {
  const linkMap = new Map(links.map(l => [l.session_id,l.team_setup_id]));
  return sessions.filter(s => s.race_event_id === eventId && realSession(s) &&
    s.review_status === "verified" && categories.some(c => c.id === s.session_type)).flatMap(s => {
    const identity = parseRecordingName(s.file_name);
    if (!identity) return [];
    return [{ session:s, ...identity, group:JSON.stringify([identity.car,identity.track]), setupId:linkMap.get(s.id) ?? UNLINKED, rows:analysisRows(s) }];
  });
}
export type Evidence = ReturnType<typeof prepareEvidence>[number];
export function summarizeEvidence(records:Evidence[]) {
  const rows = records.flatMap(r=>r.rows);
  const summary = stats(rows);
  const paired = rows.filter(r=>r.eligible && r.fuelUsed !== null && r.fuelUsed > 0);
  const fuel = paired.map(r=>r.fuelUsed as number).sort((a,b)=>a-b);
  const meanFuel = fuel.length ? fuel.reduce((a,b)=>a+b,0)/fuel.length : null;
  const p90 = fuel.length ? fuel[Math.ceil(fuel.length*.9)-1] : null;
  const pairedPace = paired.length ? paired.reduce((a,b)=>a+b.lapTime,0)/paired.length : null;
  return { ...summary, contributing: records.filter(r=>r.rows.some(l=>l.eligible)).length,
    fuelSamples:fuel.length, meanFuel, p90, pairedPace };
}
export function estimateStint(tank:number, reserve:number, fuel:number|null, pace:number|null) {
  if (!Number.isFinite(tank) || !Number.isFinite(reserve) || tank <= 0 || reserve < 0 ||
      reserve >= tank || fuel === null || !Number.isFinite(fuel) || fuel <= 0) return null;
  const usable = tank-reserve;
  let laps = Math.floor(usable/fuel + 1e-10);
  if (!Number.isSafeInteger(laps)) return null;
  if (laps*fuel > usable + 1e-9) laps--;
  return { laps, fuelUsed:laps*fuel, time:pace!==null && Number.isFinite(pace) && pace>0 ? laps*pace : null };
}
