type Stint = {
  number: number;
  start: number;
  end: number;
  laps: number;
  cumulativeLaps: number;
  fuelStart: number;
  fuelUsed: number;
  fuelEnd: number;
  fuelAdded: number;
};

type Plan = {
  fullStintLaps: number;
  fullStintSeconds: number;
  projectedLaps: number;
  pitStops: number;
  totalFuelUsed: number;
  totalFuelAdded: number;
  finishFuel: number;
  finishTime: number;
  stints: Stint[];
};

// Whole laps with a reserve at the end of each fuel stint.
function capacityLaps(fuel: number, reserve: number, burn: number) {
  return Math.max(0, Math.floor((fuel - reserve) / burn + 1e-9));
}

// A timed-race model: finish the first full lap at or beyond the clock.
// Pit loss is modeled between laps, and refills are to the tank limit.
export function calculatePlan(hours: number, pace: number, burn: number, tank: number,
  startFuel: number, reserve: number, pitLoss: number): Plan | null {
  if (![hours, pace, burn, tank, startFuel, reserve, pitLoss].every(Number.isFinite) ||
      hours < 0.01 || hours > 48 || pace < 15 || pace > 1800 ||
      burn <= 0 || tank <= 0 || startFuel <= 0 || startFuel > tank ||
      reserve < 0 || reserve >= startFuel || pitLoss < 0 || pitLoss > 3600) return null;
  const fullStintLaps = capacityLaps(tank, reserve, burn);
  if (!Number.isSafeInteger(fullStintLaps) || !fullStintLaps || !capacityLaps(startFuel, reserve, burn)) return null;
  const duration = hours * 3600;
  let elapsed = 0;
  let fuel = startFuel;
  let laps = 0;
  let fuelAdded = 0;
  let addedBefore = 0;
  const stints: Stint[] = [];
  while (elapsed < duration - 1e-8) {
    const available = capacityLaps(fuel, reserve, burn);
    // At least one lap: even if time expires during the modeled pit loss,
    // the next timing-line crossing completes the race.
    const required = Math.max(1, Math.ceil((duration - elapsed) / pace - 1e-9));
    const count = Math.min(available, required);
    if (count < 1) return null;
    const start = elapsed;
    const used = count * burn;
    const fuelEnd = Math.max(0, fuel - used);
    elapsed += count * pace;
    laps += count;
    stints.push({
      number: stints.length + 1, start, end: elapsed, laps: count,
      cumulativeLaps: laps, fuelStart: fuel, fuelUsed: used,
      fuelEnd, fuelAdded: addedBefore,
    });
    if (elapsed >= duration - 1e-8) {
      fuel = fuelEnd;
      break;
    }
    elapsed += pitLoss;
    addedBefore = tank - fuelEnd;
    fuelAdded += addedBefore;
    fuel = tank;
    // Model one final lap after a stop that crosses the scheduled race time.
    if (elapsed >= duration - 1e-8) {
      const finalStart = elapsed;
      elapsed += pace;
      laps += 1;
      fuel = tank - burn;
      stints.push({
        number: stints.length + 1, start: finalStart, end: elapsed,
        laps: 1, cumulativeLaps: laps, fuelStart: tank,
        fuelUsed: burn, fuelEnd: fuel, fuelAdded: addedBefore,
      });
      break;
    }
  }
  return {
    fullStintLaps, fullStintSeconds: fullStintLaps * pace,
    projectedLaps: laps, pitStops: stints.length - 1,
    totalFuelUsed: laps * burn, totalFuelAdded: fuelAdded,
    finishFuel: fuel, finishTime: elapsed, stints,
  };
}


export type ReadinessStrategy = {
  id: string; name: string; duration_hours: number; average_lap_seconds: number;
  fuel_per_lap: number; tank_limit: number; starting_fuel: number; fuel_reserve: number;
  pit_loss_seconds: number; race_start_at: string | null;
};
export type Assignment = { stint_number: number; driver_id: string | null };
export type Availability = { driver_id: string; available_from: string; available_until: string };
export type Driver = {id: string; role: string};
export function evaluateSchedule(s: ReadinessStrategy, assignments: Assignment[], windows: Availability[], drivers: Driver[]) {
  const plan = calculatePlan(Number(s.duration_hours), Number(s.average_lap_seconds), Number(s.fuel_per_lap), Number(s.tank_limit), Number(s.starting_fuel), Number(s.fuel_reserve), Number(s.pit_loss_seconds));
  if(!plan)return null;
  const roster = new Set(drivers.filter(d=>d.role==="driver"||d.role==="admin").map(d=>d.id));
  const assigned = new Map(assignments.map(row=>[row.stint_number,row.driver_id]));
  const validIds = new Set(plan.stints.map(stint=>stint.number));
  const stale = assignments.filter(row=>row.driver_id&&!validIds.has(row.stint_number)).length;
  const start = s.race_start_at ? Date.parse(s.race_start_at) : NaN;
  const spans = new Map<string,[number,number][]>();
  for(const w of windows){
    const a=Date.parse(w.available_from),b=Date.parse(w.available_until);
    if(!roster.has(w.driver_id)||!Number.isFinite(a)||!Number.isFinite(b)||b<=a)continue;
    const list=spans.get(w.driver_id)??[];list.push([a,b]);spans.set(w.driver_id,list);
  }
  for(const list of spans.values())list.sort((a,b)=>a[0]-b[0]);
  let covered=0,missing=0,unknown=0,conflicts=0,confirmed=0,invalid=0;
  let assignedSeconds=0,totalSeconds=0;
  const driverIds=new Set<string>();
  for(const stint of plan.stints){
    const seconds=stint.end-stint.start;totalSeconds+=seconds;
    const id=assigned.get(stint.number);
    if(!id){missing++;continue;}
    if(!roster.has(id)){invalid++;continue;}
    covered++;assignedSeconds+=seconds;driverIds.add(id);
    const list=spans.get(id);
    if(!Number.isFinite(start)||!list?.length){unknown++;continue;}
    const from=start+stint.start*1000,until=start+stint.end*1000;
    let cursor=from;
    for(const [a,b] of list){
      if(b<=cursor)continue;
      if(a>cursor)break;
      cursor=b;if(cursor>=until)break;
    }
    if(cursor>=until)confirmed++;else conflicts++;
  }
  return {total:plan.stints.length,covered,missing,invalid,unknown,conflicts,confirmed,stale,hasStart:Number.isFinite(start),driverCount:driverIds.size,assignedSeconds,totalSeconds};
}
