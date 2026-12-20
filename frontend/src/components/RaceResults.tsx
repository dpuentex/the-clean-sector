import { useState } from "react";
import "../styles/race-results.css";
import spaPorsche from "../assets/images/spa-porsche-cup-black.png";
import { eventDates, raceLength, useRaceCalendar } from "../lib/raceCalendar";
import type { RaceCalendarEvent } from "../lib/raceCalendar";
import { getRaceArtwork } from "../lib/raceArtwork";

// Existing, previously public result; used only while the calendar is unavailable.
const debut: RaceCalendarEvent = {
  id: "spa-12h-2026", slug: "spa-12h-2026",
  name: "12 Hours of Spa", track: "Circuit de Spa-Francorchamps",
  car: "Porsche 911 GT3 Cup (992.2)", status: "completed",
  finish_position: 6, season: 2026, event_start_date: null,
  event_end_date: null, duration_hours: 12, distance_km: null,
};

const debutDrivers = [
  "Diego Puente", "Gerardo Mendoza", "Alexander Kingston", "Evan Hollingshead",
];

const isDebut = (event: RaceCalendarEvent) => event.slug === debut.slug;
const finish = (event: RaceCalendarEvent) =>
  event.finish_position != null && event.finish_position > 0 ? `P${event.finish_position}` : "—";
const dateLabel = (event: RaceCalendarEvent) =>
  isDebut(event) && !event.event_start_date ? "November 2026" : eventDates(event);

export default function RaceResults() {
  const { events, loading, error, reload } = useRaceCalendar(true);
  const [season, setSeason] = useState("all");
  const [selectedSlug, setSelectedSlug] = useState<string | null>(null);

  const completed = (loading || error ? [debut] : events.filter(e => e.status === "completed"))
    .slice().sort((a, b) => (b.season ?? 0) - (a.season ?? 0) ||
      (b.event_start_date ?? "").localeCompare(a.event_start_date ?? "") || a.name.localeCompare(b.name));
  const years = Array.from(new Set(completed.flatMap(e => e.season == null ? [] : [e.season])));
  const filter = season === "all" || years.some(y => String(y) === season) ? season : "all";
  const visible = completed.filter(e => filter === "all" || String(e.season) === filter);
  const selected = visible.find(e => e.slug === selectedSlug) ?? visible[0];
  const art = selected ? isDebut(selected)
    ? { src: spaPorsche, alt: "The Clean Sector Porsche 911 GT3 Cup at Spa" }
    : getRaceArtwork(selected) : undefined;

  return (
    <section className="race-results" id="results" aria-labelledby="history-heading">
      <header className="results-header">
        <div>
          <h2 id="history-heading">OUR RACING HISTORY.</h2>
          <p>From our first endurance race to every finish that follows.</p>
        </div>
        <label className="history-filter">
          <span>Season</span>
          <select value={filter} onChange={e => { setSeason(e.target.value); setSelectedSlug(null); }}>
            <option value="all">All seasons</option>
            {years.map(y => <option key={y} value={y}>{y}</option>)}
          </select>
        </label>
      </header>

      {loading && <p className="history-notice" role="status">Updating race archive…</p>}
      {error && <div className="history-notice" role="status">
        Showing our original published Spa result. The live archive is unavailable.
        <button type="button" onClick={reload}>Retry</button>
      </div>}

      {selected ? (
        <div className="history-layout">
          <div className="history-timeline" aria-label="Completed races">
            {visible.map(event => (
              <button key={event.slug} type="button" className="history-entry"
                aria-pressed={selected.slug === event.slug}
                onClick={() => setSelectedSlug(event.slug)}>
                <span className="history-point" aria-hidden="true" />
                <span className="history-entry-copy">
                  <small>{dateLabel(event)}</small>
                  <strong>{event.name}</strong>
                  {isDebut(event) && <span>Endurance debut</span>}
                </span>
                <b>{finish(event)}</b>
              </button>
            ))}
          </div>

          <article className="result-card history-feature" aria-live="polite">
            <div className="history-stage" key={selected.slug}>
              {art && <img className="history-art" src={art.src} alt={art.alt}
                loading="lazy" decoding="async" />}
              <div className="history-shade" aria-hidden="true" />
              {isDebut(selected) && <div className="history-milestone">FIRST TEAM EVENT</div>}
              <div className="history-title">
                {isDebut(selected) && <span className="history-series">Creventic 992 Endurance Cup</span>}
                <h3>{selected.name}</h3>
                <p>{selected.track}</p>
              </div>
              <div className="history-finish">
                <strong>{finish(selected)}</strong>
                <span>{finish(selected) === "—" ? "RESULT NOT RECORDED" : "FINISH"}</span>
              </div>
              {art && <span className="history-art-caption">Illustrative race artwork</span>}
            </div>
            <div className="history-info">
              <dl className="history-facts">
                <div><dt>Car</dt><dd>{selected.car}</dd></div>
                <div><dt>Race length</dt><dd>{raceLength(selected)}</dd></div>
                {isDebut(selected) && <div><dt>Start</dt><dd>Pit lane</dd></div>}
              </dl>
              {isDebut(selected) && <div className="history-debut">
                <div>
                  <h4>Where it all began.</h4>
                  <p>Our first endurance event as The Clean Sector. We started from the pits and brought the Porsche Cup home at Spa{finish(selected) !== "—" ? ` in ${finish(selected)}.` : "."}</p>
                </div>
                <div className="history-lineup">
                  <h4>Driver lineup</h4>
                  <ul>{debutDrivers.map(name => <li key={name}>{name}</li>)}</ul>
                </div>
              </div>}
            </div>
          </article>
        </div>
      ) : <p className="history-notice">No completed races have been published for this season yet.</p>}
      <a className="history-calendar-link" href="#calendar">View race calendar <span aria-hidden="true">↗</span></a>
    </section>
  );
}
