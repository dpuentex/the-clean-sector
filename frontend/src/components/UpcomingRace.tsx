import "../styles/upcoming-race.css";
import { getRaceArtwork } from "../lib/raceArtwork";
import {
  nextRace,
  eventDates,
  raceLength,
  daysToWeekend,
} from "../lib/raceCalendar";
import type { RaceCalendarEvent } from "../lib/raceCalendar";
import daytonaOriginal from "../assets/images/daytona-porsche.png";

function UpcomingRace({
  events,
  loading,
  error,
  today,
}: {
  events: RaceCalendarEvent[];
  loading: boolean;
  error: string;
  today: string;
}) {
  const race = nextRace(events, today);
  const artwork = race ? getRaceArtwork(race) : undefined;
  const isDaytona = race?.slug === "daytona-24h-2027";
  const image = isDaytona ? daytonaOriginal : artwork?.src;
  const days = daysToWeekend(race?.event_start_date ?? null, today);
  return (
    <section
      className={`upcoming-race ${image ? "" : "race-no-image"}`}
      id="racing"
    >
      {image && (
        <>
          <img src={image} alt={artwork?.alt ?? ""} className="race-image" />
          <div className="race-overlay"></div>
        </>
      )}
      <div className="race-content">
        <p className="race-label">
          {race?.status === "active" ? "CURRENT RACE" : "NEXT RACE"}
          {race ? ` — ${eventDates(race)}` : ""}
        </p>
        {loading ? (
          <h2>LOADING RACE...</h2>
        ) : error ? (
          <>
            <h2>RACE CALENDAR.</h2>
            <p className="race-description">
              Race information is temporarily unavailable.
            </p>
          </>
        ) : !race ? (
          <>
            <h2>NO UPCOMING RACES.</h2>
            <p className="race-description">
              Check the season calendar for race results.
            </p>
          </>
        ) : (
          <>
            <h2>{race.name.toUpperCase()}.</h2>
            <p className="race-description">{race.track}</p>
            <div className="race-details">
              <div>
                <span>MACHINE</span>
                <h3>{race.car}</h3>
              </div>
              <div>
                <span>EVENT WEEKEND</span>
                <h3>{eventDates(race)}</h3>
              </div>
              <div>
                <span>
                  {race.distance_km != null ? "DISTANCE" : "DURATION"}
                </span>
                <h3>{raceLength(race)}</h3>
              </div>
            </div>
            <p className="race-status">
              <span className="status-dot"></span>
              {race.status === "active"
                ? "RACE ACTIVE"
                : days == null
                  ? "TEAM PREPARATIONS UNDERWAY"
                  : days === 0
                    ? "EVENT WEEKEND"
                    : `${days} DAYS UNTIL EVENT WEEKEND`}
            </p>
          </>
        )}
        <p className="race-status">
          <a href="#calendar" style={{ color: "inherit" }}>
            VIEW RACE CALENDAR →
          </a>
        </p>
      </div>
    </section>
  );
}

export default UpcomingRace;
