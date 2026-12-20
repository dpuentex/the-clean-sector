import { useEffect, useRef, useState } from "react";
import { eventDates, raceLength, nextRace, daysToWeekend, useRaceCalendar } from "../lib/raceCalendar";
import type { RaceCalendarEvent } from "../lib/raceCalendar";
import { getRaceArtwork } from "../lib/raceArtwork";
import "../styles/race-calendar.css";
import "../styles/calendar-journey.css";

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
    <section id={onOpenEvent ? undefined : "calendar"} className={`tcs-calendar ${onOpenEvent ? "tcs-calendar-private" : "tcs-calendar-public tcs-calendar-cinematic"}`}>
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
          {onOpenEvent && upcoming && visible.some((e) => e.id === upcoming.id) && (
            <div className="tcs-calendar-next">
              <div><span>{upcoming.status === "active" ? "CURRENT RACE" : "NEXT EVENT"}</span><h3>{upcoming.name}</h3><p>{eventDates(upcoming)}</p></div>
              {countdown !== null && upcoming.status !== "active" && <div className="tcs-countdown"><strong>{countdown === 0 ? "EVENT WEEKEND" : countdown}</strong>{countdown > 0 && <span>DAYS UNTIL EVENT WEEKEND</span>}</div>}
            </div>
          )}
          {!onOpenEvent && visible.length > 0 ? (
            <CalendarJourney key={selected} events={visible} today={today} nextId={upcoming?.id} />
          ) : <div className="tcs-calendar-grid">
            {visible.map((event) => {
              const art = getRaceArtwork(event);
              const isNext = event.id === upcoming?.id;
              const awaiting = event.status === "upcoming" && event.event_end_date && event.event_end_date < today;
              const statusLabel = awaiting ? "AWAITING RESULT"
                : event.status === "active" ? "RACE ACTIVE"
                : isNext ? "NEXT RACE" : event.status.toUpperCase();
              return (
                <article key={event.id} className={`tcs-calendar-card${isNext ? " is-next" : ""}`}>
                  <div className="tcs-calendar-art">
                    {art ? <img src={art.src} alt={art.alt} loading="lazy" decoding="async" />
                      : <div className="tcs-calendar-fallback" aria-hidden="true">{event.track}</div>}
                    <span className={`tcs-calendar-status tcs-status-${awaiting ? "awaiting" : event.status}`}>{statusLabel}</span>
                  </div>
                  <div className="tcs-calendar-card-content">
                    <div className="tcs-calendar-card-top">
                      <span>{eventDates(event)}</span>
                      <strong>{event.finish_position != null && event.status === "completed" ? `P${event.finish_position}` : raceLength(event)}</strong>
                    </div>
                    <h3>{event.name}</h3>
                    <p>{event.track}</p>
                    <div className="tcs-calendar-card-bottom"><span>{event.car}</span></div>
                    {onOpenEvent && <div className="tcs-calendar-actions">
                      <button type="button" onClick={() => onOpenEvent("Team Event Data", event.id)}>Telemetry</button>
                      <button type="button" onClick={() => onOpenEvent("Race Strategy", event.id)}>Strategy</button>
                      <button type="button" onClick={() => onOpenEvent("Setups", event.id)}>Setups</button>
                    </div>}
                  </div>
                </article>
              );
            })}
          </div>}
          {!visible.length && <p>No events for this season.</p>}
          <p className="tcs-calendar-note">Dates are event weekends, not confirmed session start times. Car selections and unconfirmed durations may change. AI-assisted race artwork; liveries shown are illustrative.</p>
        </>
      )}
    </section>
  );
}

const monthFormat = new Intl.DateTimeFormat("en-US", { month: "short", timeZone: "UTC" });
const pad = (n: number) => String(n).padStart(2, "0");

function CalendarJourney({ events, today, nextId }: { events: RaceCalendarEvent[]; today: string; nextId?: string }) {
  const rootRef = useRef<HTMLDivElement>(null);
  const barRef = useRef<HTMLDivElement>(null);
  const stackRef = useRef<HTMLDivElement>(null);
  const anchors = useRef<(HTMLDivElement | null)[]>([]);
  const panels = useRef<(HTMLElement | null)[]>([]);
  const [active, setActive] = useState(0);
  const activeRef = useRef(0);
  const ids = events.map((e) => e.id).join("|");

  useEffect(() => {
    const root = rootRef.current;
    const bar = barRef.current;
    const stack = stackRef.current;
    if (!root || !bar || !stack) return;

    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
    const desktop = window.matchMedia("(min-width: 761px) and (min-height: 610px)");
    const navbar = document.querySelector<HTMLElement>(".navbar");
    let frame = 0;
    let navbarHeight = 0;
    let barHeight = 0;

    function measure() {
      if (!root || !bar) return;
      const pos = navbar ? getComputedStyle(navbar).position : "";
      navbarHeight = navbar && (pos === "fixed" || pos === "sticky")
        ? Math.max(0, navbar.offsetHeight + (parseFloat(getComputedStyle(navbar).top) || 0))
        : 0;
      root.style.setProperty("--journey-nav", navbarHeight + "px");
      barHeight = bar.offsetHeight;
      root.style.setProperty("--journey-bar", barHeight + "px");
    }

    function update() {
      frame = 0;
      if (!stack) return;
      const sticky = desktop.matches && !reduced.matches;
      const top = navbarHeight + barHeight;
      const viewHeight = Math.max(1, window.innerHeight - top);
      const focus = sticky ? top + viewHeight * 0.45 : window.innerHeight * 0.48;
      let index = 0;
      const items = anchors.current.slice(0, panels.current.length);
      items.forEach((anchor, i) => {
        if (!anchor) return;
        const y = anchor.getBoundingClientRect().top;
        if (y <= focus) index = i;
        const panel = panels.current[i];
        const next = items[i + 1];
        if (!panel) return;
        const distance = next ? Math.max(1, next.getBoundingClientRect().top - y) : viewHeight;
        const progress = Math.max(0, Math.min(1, (top - y) / distance));
        // Only transform the image; the race details and panel geometry stay fixed.
        panel.style.setProperty("--journey-zoom", sticky ? String(1 + progress * 0.065) : "1");
      });
      if (index !== activeRef.current) {
        activeRef.current = index;
        setActive(index);
      }
    }

    function schedule() {
      if (!frame) frame = window.requestAnimationFrame(update);
    }
    function resize() { measure(); schedule(); }
    const observer = new ResizeObserver(resize);
    observer.observe(bar);
    observer.observe(stack);
    if (navbar) observer.observe(navbar);
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", resize);
    desktop.addEventListener("change", resize);
    reduced.addEventListener("change", resize);
    measure();
    update();
    return () => {
      if (frame) window.cancelAnimationFrame(frame);
      observer.disconnect();
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", resize);
      desktop.removeEventListener("change", resize);
      reduced.removeEventListener("change", resize);
    };
  }, [ids]);

  function jump(index: number) {
    const target = anchors.current[index];
    if (!target) return;
    target.scrollIntoView({
      block: "start",
      behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth",
    });
  }

  return (
    <div className="tcs-journey" ref={rootRef}>
      <div className="tcs-journey-bar" ref={barRef}>
        <div className="tcs-journey-count" aria-hidden="true">
          <strong>{pad(Math.min(active + 1, events.length))}</strong><span> / {pad(events.length)}</span>
        </div>
        <nav className="tcs-journey-timeline" aria-label="Jump to race">
          {events.map((event, i) => (
            <button key={event.id} type="button" aria-label={`Round ${i + 1}: ${event.name}, ${eventDates(event)}`}
              aria-current={i === active ? "step" : undefined}
              className={i === active ? "is-current" : i < active ? "is-past" : ""}
              onClick={() => jump(i)}>
              {event.event_start_date ? monthFormat.format(new Date(event.event_start_date + "T00:00:00Z")) : String(event.season ?? "TBC")}
            </button>
          ))}
        </nav>
        <a className="tcs-journey-skip" href="#calendar-end">Skip calendar ↓</a>
      </div>
      <div className="tcs-journey-stack" ref={stackRef}>
        {events.map((event, i) => {
          const art = getRaceArtwork(event);
          const awaiting = event.status === "upcoming" && !!event.event_end_date && event.event_end_date < today;
          const status = awaiting ? "AWAITING RESULT" : event.status === "active" ? "RACE ACTIVE"
            : event.id === nextId ? "NEXT RACE" : event.status.toUpperCase();
          return (
            <div key={event.id} className="tcs-journey-step">
              <div className="tcs-journey-anchor" ref={(el) => { anchors.current[i] = el; }} />
              <article className="tcs-journey-panel" ref={(el) => { panels.current[i] = el; }}>
                <div className="tcs-journey-media">
                  {art ? <img src={art.src} alt={art.alt} loading={i === 0 ? "eager" : "lazy"} decoding="async" />
                    : <div className="tcs-journey-fallback" aria-hidden="true">{event.track}</div>}
                </div>
                <div className="tcs-journey-shade" aria-hidden="true" />
                <div className="tcs-journey-information">
                  <div className="tcs-journey-details">
                    <p className="tcs-journey-meta"><span>{eventDates(event)}</span><span className={event.id === nextId ? "tcs-journey-status next" : "tcs-journey-status"}>{status}</span></p>
                    <h3>{event.name}.</h3>
                    <p className="tcs-journey-track">{event.track}</p>
                    <p className="tcs-journey-car">{event.car}</p>
                  </div>
                  <div className="tcs-journey-duration">{event.status === "completed" && event.finish_position != null ? `P${event.finish_position}` : raceLength(event)}</div>
                </div>
                {i < events.length - 1 && <div className="tcs-journey-next-label" aria-hidden="true">NEXT · {events[i + 1].name} <span>↓</span></div>}
              </article>
            </div>
          );
        })}
      </div>
      <div id="calendar-end" className="tcs-journey-end" tabIndex={-1} />
    </div>
  );
}

export default function TeamRaceCalendar({ onOpenEvent }: { onOpenEvent: NonNullable<Props["onOpenEvent"]> }) {
  const calendar = useRaceCalendar(false);
  return <RaceCalendar {...calendar} onOpenEvent={onOpenEvent} />;
}
