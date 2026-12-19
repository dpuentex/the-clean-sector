import { useState } from "react";
import { eventDates, raceLength, nextRace, daysToWeekend, useRaceCalendar } from "../lib/raceCalendar";
import type { RaceCalendarEvent } from "../lib/raceCalendar";
import "../styles/race-calendar.css";

export type CalendarDestination = "Team Event Data" | "Race Strategy" | "Setups";

type Props = {
  events: RaceCalendarEvent[];
  loading: boolean;
  error: string;
  today: string;
  reload: () => void;
  onOpenEvent?: (page: CalendarDestination, id: string) => void;
};

export function RaceCalendar({ events, loading, error, today, reload, onOpenEvent }: Props) {
  const [season, setSeason] = useState("latest");
  const years = Array.from(new Set(events.flatMap((e) => e.season == null ? [] : [e.season]))).sort((a,b) => b-a);
  const selected = season === "latest" ? String(years[0] ?? "all") : season;
  const visible = events.filter((e) => selected === "all" || String(e.season) === selected)
    .sort((a,b) => (a.event_start_date ?? "9999").localeCompare(b.event_start_date ?? "9999"));
  const upcoming = nextRace(events, today);
  const countdown = daysToWeekend(upcoming?.event_start_date ?? null, today);

  return (
    <section id={onOpenEvent ? undefined : "calendar"} className={`tcs-calendar ${onOpenEvent ? "tcs-calendar-private" : "tcs-calendar-public"}`}>
      <div className="tcs-calendar-header">
        <div>
          <h2>{selected === "all" ? "RACE CALENDAR." : `${selected} RACE CALENDAR.`}</h2>
          <p>{visible.length} {visible.length === 1 ? "event" : "events"} · iRacing endurance racing</p>
        </div>
        <div className="tcs-calendar-controls">
          <label>Season
            <select value={selected} onChange={(e) => setSeason(e.target.value)}>
              <option value="all">All seasons</option>
              {years.map((year) => <option key={year} value={year}>{year}</option>)}
            </select>
          </label>
          {onOpenEvent && <button type="button" onClick={reload}>Refresh</button>}
        </div>
      </div>
      {loading ? <p role="status">Loading race calendar...</p> : error ? (
        <div role="alert"><p>{error}</p><button type="button" onClick={reload}>Retry</button></div>
      ) : (
        <>
          {upcoming && visible.some((e) => e.id === upcoming.id) && (
            <div className="tcs-calendar-next">
              <div><span>{upcoming.status === "active" ? "CURRENT RACE" : "NEXT EVENT"}</span><h3>{upcoming.name}</h3><p>{eventDates(upcoming)}</p></div>
              {countdown !== null && upcoming.status !== "active" && <div className="tcs-countdown"><strong>{countdown === 0 ? "EVENT WEEKEND" : countdown}</strong>{countdown > 0 && <span>DAYS UNTIL EVENT WEEKEND</span>}</div>}
            </div>
          )}
          <div className="tcs-calendar-grid">
            {visible.map((event) => (
              <article key={event.id} className="tcs-calendar-card">
                <div className="tcs-calendar-card-top">
                  <span>{eventDates(event)}</span>
                  <span className={`tcs-calendar-status tcs-status-${event.status}`}>{event.status === "upcoming" && event.event_end_date && event.event_end_date < today ? "AWAITING RESULT" : event.status.toUpperCase()}</span>
                </div>
                <h3>{event.name}</h3>
                <p>{event.track}</p>
                <div className="tcs-calendar-card-bottom"><span>{event.car}</span><strong>{event.finish_position != null && event.status === "completed" ? `P${event.finish_position}` : raceLength(event)}</strong></div>
                {onOpenEvent && <div className="tcs-calendar-actions">
                  <button type="button" onClick={() => onOpenEvent("Team Event Data", event.id)}>Telemetry</button>
                  <button type="button" onClick={() => onOpenEvent("Race Strategy", event.id)}>Strategy</button>
                  <button type="button" onClick={() => onOpenEvent("Setups", event.id)}>Setups</button>
                </div>}
              </article>
            ))}
          </div>
          {!visible.length && <p>No events for this season.</p>}
          <p className="tcs-calendar-note">Dates are event weekends, not confirmed session start times. Car selections and unconfirmed durations may change.</p>
        </>
      )}
    </section>
  );
}

export default function TeamRaceCalendar({ onOpenEvent }: { onOpenEvent: NonNullable<Props["onOpenEvent"]> }) {
  const calendar = useRaceCalendar(false);
  return <RaceCalendar {...calendar} onOpenEvent={onOpenEvent} />;
}
