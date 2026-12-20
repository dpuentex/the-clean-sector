import { calculatePlan } from "./readinessModel";
import type { ReadinessStrategy } from "./readinessModel";

export type EvidenceInputs = {fuelSamples:number; meanFuel:number|null; p90:number|null; pairedPace:number|null};
export type ScenarioInput = {pace:number; burn:number};
export type Scenario = {id:string; name:string; pace:number; burn:number; plan:NonNullable<ReturnType<typeof calculatePlan>>};
export type Assessment = {level:"review"|"limited"|"match"; title:string; detail:string};

function positive(value:unknown): value is number {
  return typeof value==="number" && Number.isFinite(value) && value>0;
}
export function numberOrInvalid(value:unknown) {
  return (typeof value==="number" || (typeof value==="string" && value.trim()!=="")) ? Number(value):NaN;
}
export function compareScenarios(saved:ReadinessStrategy, evidence:EvidenceInputs|null, whatIf:ScenarioInput|null) {
  const hours=numberOrInvalid(saved.duration_hours);
  const tank=numberOrInvalid(saved.tank_limit), start=numberOrInvalid(saved.starting_fuel);
  const reserve=numberOrInvalid(saved.fuel_reserve), loss=numberOrInvalid(saved.pit_loss_seconds);
  function scenario(id:string,name:string,pace:number,burn:number):Scenario|null {
    const plan=calculatePlan(hours,pace,burn,tank,start,reserve,loss);
    return plan?{id,name,pace,burn,plan}:null;
  }
  const baseline=scenario("saved","Saved strategy",numberOrInvalid(saved.average_lap_seconds),numberOrInvalid(saved.fuel_per_lap));
  const mean=evidence&&positive(evidence.meanFuel)&&positive(evidence.pairedPace)
    ?scenario("mean","Observed mean",evidence.pairedPace,evidence.meanFuel):null;
  const high=evidence&&positive(evidence.p90)&&positive(evidence.pairedPace)
    ?scenario("p90","Higher fuel (P90)",evidence.pairedPace,evidence.p90):null;
  const custom=whatIf?scenario("custom","Manual what-if",whatIf.pace,whatIf.burn):null;
  return {baseline,mean,high,custom};
}
export function assessStrategy(eventHours:number|null, saved:ReadinessStrategy, evidence:EvidenceInputs|null, results:ReturnType<typeof compareScenarios>):Assessment {
  if(!positive(eventHours) || Math.abs(numberOrInvalid(saved.duration_hours)-eventHours)>1e-6)
    return {level:"review",title:"Check race duration",detail:"The saved plan does not match a confirmed timed event duration. Do not use these scenarios as an event projection."};
  if(!results.baseline)
    return {level:"review",title:"Review plan inputs",detail:"The saved fuel, pace, tank or pit-loss inputs cannot produce a valid timed plan."};
  if(!evidence || evidence.fuelSamples<10 || !positive(evidence.p90) || !positive(evidence.pairedPace))
    return {level:"limited",title:"Collect more verified laps",detail:"At least 10 eligible paired fuel and pace samples are required before this advisor evaluates an observed fuel scenario. More representative long runs are still recommended."};
  if(!results.high)
    return {level:"review",title:"Observed fuel does not fit the plan",detail:"The higher observed fuel scenario cannot produce a valid stint with the selected starting fuel and reserve. Verify these inputs."};
  const base=results.baseline, high=results.high;
  const plannedBurn=base.burn;
  const notes:string[]=[];
  if(high.burn>plannedBurn+1e-8)notes.push("Observed P90 fuel exceeds the planned burn; review the fuel-per-lap assumption.");
  if(high.plan.fullStintLaps<base.plan.fullStintLaps)notes.push("P90 reduces the modeled full-tank stint by "+(base.plan.fullStintLaps-high.plan.fullStintLaps)+" lap(s).");
  if(high.plan.pitStops>base.plan.pitStops)notes.push("The P90 scenario projects "+(high.plan.pitStops-base.plan.pitStops)+" additional stop(s), with the paired observed pace.");
  if(high.pace>base.pace+1e-8)notes.push("The paired observed pace is slower than the saved assumption; confirm it on comparable long runs.");
  if(notes.length)return {level:"review",title:"Review saved strategy",detail:notes.join(" ")};
  return {level:"match",title:"No higher-burn or slower-pace flag",detail:"The observed P90 scenario does not exceed the saved burn or pace assumptions, and does not project additional stops. This is not approval of the race plan; conditions and sample mix may differ."};
}
