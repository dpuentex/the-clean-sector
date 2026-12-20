import RaceReadiness from "./RaceReadiness";
import { useEffect, useState } from "react";
import { supabase } from "../lib/supabase";
import { daysToWeekend, eventDates, nextRace, raceLength, useRaceCalendar } from "../lib/raceCalendar";
import type { RaceCalendarEvent } from "../lib/raceCalendar";
import type { CalendarDestination } from "./RaceCalendar";
import { getRaceArtwork } from "../lib/raceArtwork";
import daytonaImage from "../assets/images/daytona-porsche.png";
import "../styles/command-center.css";

type Props = {
  onNavigate: (page: string) => void;
  onOpenEvent?: (page: CalendarDestination, id: string) => void;
};

type Metrics = {
  eventId: string | undefined;
  loading: boolean;
  roster: number | null;
  strategies: number | null;
  setups: number | null;
  telemetry: number | null;
  availability: number | null;
};

type CountResult = { count: number | null; error: unknown };
const countValue = (result: CountResult) => result.error ? null : result.count;

function useCommandMetrics(eventId: string | undefined, refresh: number) {
  const [metrics, setMetrics] = useState<Metrics>({
    eventId, loading: true, roster: null, strategies: null, setups: null,
    telemetry: null, availability: null,
  });

  useEffect(() => {
    let cancelled = false;
    setMetrics({ eventId, loading: true, roster: null, strategies: null, setups: null, telemetry: null, availability: null });

    async function load() {
      // These are read-only queries, scoped by the existing RLS policies.
      // A denied or failed query is unavailable, never a fabricated zero.
      const roster = await Promise.resolve(supabase.from("team_members")
        .select("id", { count: "exact", head: true })).then(countValue).catch(() => null);
      const eventCounts = eventId ? await Promise.all([
        Promise.resolve(supabase.from("race_strategies").select("id", { count: "exact", head: true })
          .eq("race_event_id", eventId)).then(countValue).catch(() => null),
        Promise.resolve(supabase.from("race_setups").select("id", { count: "exact", head: true })
          .eq("race_event_id", eventId).eq("status", "approved")).then(countValue).catch(() => null),
        Promise.resolve(supabase.from("telemetry_sessions").select("id", { count: "exact", head: true })
          .eq("race_event_id", eventId).eq("review_status", "verified").eq("is_test", false)
          .in("session_type", ["event_solo_practice","event_team_practice","event_team_race"]).neq("file_name","TCS-SYNTHETIC-test-session.ibt"))
          .then(countValue).catch(() => null),
        Promise.resolve(supabase.from("driver_availability").select("driver_id")
          .eq("race_event_id", eventId)).then(({ data, error }) =>
          error ? null : new Set((data ?? []).map((row) => row.driver_id).filter(Boolean)).size
        ).catch(() => null),
      ]) : [null, null, null, null];
      if (!cancelled) {
        setMetrics({
          eventId, loading: false, roster,
          strategies: eventCounts[0], setups: eventCounts[1],
          telemetry: eventCounts[2], availability: eventCounts[3],
        });
      }
    }
    void load();
    return () => { cancelled = true; };
  }, [eventId, refresh]);

  return metrics.eventId === eventId ? metrics : {
    eventId, loading: true, roster: null, strategies: null, setups: null,
    telemetry: null, availability: null,
  };
}

const toolLinks = [
  { page: "Race Calendar", label: "Race calendar", description: "Event weekends and race entries" },
  { page: "Telemetry", label: "Upload telemetry", description: "Import and analyze driving sessions" },
  { page: "Solo Data", label: "Solo data", description: "Personal practice and race records" },
  { page: "Race Strategy", label: "Race strategy", description: "Fuel, stops and driver stints" },
  { page: "Setups", label: "Setup library", description: "Shared setups and revisions" },
  { page: "Team Event Data", label: "Team event data", description: "Shared testing and verified telemetry" },
  { page: "Team Members", label: "Team roster", description: "Registered profiles and access roles" },
];

function CommandCenter({ onNavigate, onOpenEvent }: Props) {
  const { events, today, loading, error, reload } = useRaceCalendar(false);
  const [refresh, setRefresh] = useState(0);
  const race = nextRace(events, today);
  const metrics = useCommandMetrics(race?.id, refresh);
  const nextDays = daysToWeekend(race?.event_start_date ?? null, today);
  const raceArt = race ? getRaceArtwork(race) : undefined;
  const image = race?.slug === "daytona-24h-2027" ? daytonaImage : raceArt?.src;
  const season = race?.season ?? Math.max(...events.map(e => e.season ?? 0), 0);
  const seasonEvents = events.filter(e => e.season === season);
  const completed = seasonEvents.filter(e => e.status === "completed").length;
  const history = events.filter(e => e.status === "completed")
    .sort((a,b) => (b.season ?? 0) - (a.season ?? 0) ||
      (b.event_end_date ?? "").localeCompare(a.event_end_date ?? ""));
  const last=history[0];
  const lastArt = last ? getRaceArtwork(last) : undefined;
  const upcoming = events.filter(e => e.id !== race?.id && e.status === "upcoming" &&
    (!e.event_end_date || e.event_end_date >= today))
    .sort((a,b) => (a.event_start_date ?? "9999").localeCompare(b.event_start_date ?? "9999")).slice(0, 3);

  function open(page: CalendarDestination, event: RaceCalendarEvent | undefined = race) {
    if (event && onOpenEvent) onOpenEvent(page, event.id);
    else onNavigate(page);
  }

  function refreshAll() { reload(); setRefresh(n => n + 1); }

  return (
    <div className="cc">
      <div className="cc-toolbar">
        <div className="cc-season-label"><span className="cc-dot" />{season || "TEAM"} SEASON OPERATIONS</div>
        <button type="button" className="cc-outline" onClick={refreshAll} disabled={loading || metrics.loading}>
          {loading || metrics.loading ? "Refreshing…" : "Refresh ↻"}
        </button>
      </div>

      {loading ? <section className="cc-message" role="status">Loading race calendar…</section> :
        error ? <section className="cc-message" role="alert">{error} <button type="button" className="cc-outline" onClick={refreshAll}>Retry</button></section> :
        race ? (
        <section className="cc-hero" aria-label="Next team race">
          {image && <img className="cc-hero-image" src={image} alt={race?.slug === "daytona-24h-2027" ? "The Clean Sector Porsche at Daytona" : raceArt?.alt ?? race.name} />}
          <div className="cc-hero-shade" aria-hidden="true" />
          <div className="cc-hero-main">
            <span className="cc-event-status"><span className="cc-dot" />{race.status === "active" ? "CURRENT RACE" : "NEXT RACE"}</span>
            <h2>{race.name}.</h2>
            <p className="cc-track">{race.track}</p>
            <p className="cc-car">{race.car}</p>
            <div className="cc-hero-facts">
              <div><span>EVENT WEEKEND</span><strong>{eventDates(race)}</strong></div>
              <div><span>{race.distance_km != null && race.duration_hours == null ? "DISTANCE" : "DURATION"}</span><strong>{raceLength(race)}</strong></div>
            </div>
            <div className="cc-actions">
              <button className="cc-primary" type="button" onClick={() => open("Race Strategy")}>Open race strategy ↗</button>
              <button className="cc-outline" type="button" onClick={() => onNavigate("Race Calendar")}>Season calendar</button>
            </div>
          </div>
          <div className="cc-countdown">
            <span>{race.status === "active" ? "EVENT STATUS" : nextDays === null ? "EVENT DATE" : nextDays === 0 ? "EVENT WEEKEND" : "DAYS UNTIL WEEKEND"}</span>
            <strong className={race.status === "active" || nextDays == null || nextDays === 0 ? "cc-countdown-word" : ""}>
              {race.status === "active" ? "ACTIVE" : nextDays == null ? "TBC" : nextDays === 0 ? "NOW" : String(nextDays).padStart(2, "0")}
            </strong>
            <small>{race.status === "active" ? "Team event marked active" : "Event weekend · local calendar date"}</small>
          </div>
        </section>
        ) : <section className="cc-message">No upcoming team event. <button className="cc-outline" type="button" onClick={() => onNavigate("Race Calendar")}>View calendar</button></section>}

      <div className="cc-summary">
        <button type="button" className="cc-summary-tile" onClick={() => onNavigate("Team Members")}><span>REGISTERED PROFILES</span><strong>{metrics.loading ? "…" : metrics.roster ?? "—"}</strong></button>
        <button type="button" className="cc-summary-tile" onClick={() => onNavigate("Race Calendar")}><span>SEASON EVENTS</span><strong>{loading || error ? "—" : seasonEvents.length}</strong></button>
        <button type="button" className="cc-summary-tile" onClick={() => onNavigate("Race Calendar")}><span>SEASON COMPLETED</span><strong>{loading || error ? "—" : `${completed}/${seasonEvents.length}`}</strong></button>
        <button type="button" className="cc-summary-tile" onClick={() => onNavigate("Race Calendar")}><span>LAST RESULT</span><strong>{last?.finish_position != null ? `P${last.finish_position}` : last ? "DONE" : "—"}</strong></button>
      </div>

      {!loading && !error && race && <RaceReadiness key={race.id} event={race} refresh={refresh} counts={metrics} open={page=>open(page)} />}

      <div className="cc-split">
        <section className="cc-panel">
          <div className="cc-panel-heading"><h3>SEASON RUNNING ORDER.</h3><button className="cc-text-button" type="button" onClick={() => onNavigate("Race Calendar")}>Full calendar ↗</button></div>
          {loading ? <p className="cc-note">Loading events…</p> : error ? <p className="cc-note">Calendar unavailable.</p> :
          upcoming.length ? <div className="cc-race-list">{upcoming.map(event => {
            const art = getRaceArtwork(event);
            return <button type="button" className="cc-race-row" key={event.id} onClick={() => open("Race Strategy", event)}>
              {art ? <img src={art.src} alt="" loading="lazy" /> : <span className="cc-race-placeholder" />}
              <span><small>{eventDates(event)}</small><strong>{event.name}</strong></span><span className="cc-race-length">{raceLength(event)} <span aria-hidden="true">↗</span></span>
            </button>;
          })}</div> : <p className="cc-note">No further events scheduled.</p>}
        </section>
        <section className="cc-panel cc-last-panel">
          <div className="cc-panel-heading"><h3>RACE HISTORY.</h3><button className="cc-text-button" type="button" onClick={() => onNavigate("Race Calendar")}>Results ↗</button></div>
          {last ? <div className="cc-last-art">
            {lastArt && <img src={lastArt.src} alt={lastArt.alt} loading="lazy" />}
            <div><span>{last.season ?? ""}</span><strong>{last.finish_position != null ? `P${last.finish_position}` : "COMPLETED"}</strong><h4>{last.name}</h4><p>{last.car}</p></div>
          </div> : <p className="cc-note">No completed races available.</p>}
          {history.length>1&&<div className="cc-history-list">{history.slice(1,6).map(event=>{const art=getRaceArtwork(event);return <button key={event.id} type="button" className="cc-race-row" onClick={()=>onNavigate("Race Calendar")}>{art?<img src={art.src} alt="" loading="lazy"/>:<span className="cc-race-placeholder"/>}<span><small>{eventDates(event)}</small><strong>{event.name}</strong></span><span className="cc-history-result">{event.finish_position!=null?"P"+event.finish_position:"Completed"}</span></button>;})}</div>}
        </section>
      </div>

      <section className="cc-panel">
        <div className="cc-panel-heading"><h3>TEAM OPERATIONS.</h3></div>
        <div className="cc-tool-grid">{toolLinks.map(tool => (
          <button className="cc-tool" type="button" key={tool.page} onClick={() => onNavigate(tool.page)}>
            <div><strong>{tool.label}</strong><small>{tool.description}</small></div><span aria-hidden="true">↗</span>
          </button>
        ))}</div>
      </section>
    </div>
  );
}

export default CommandCenter;
