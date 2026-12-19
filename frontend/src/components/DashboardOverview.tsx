import { useEffect, useState } from "react";
import { supabase } from "../lib/supabase";
import { eventDates, raceLength, nextRace } from "../lib/raceCalendar";
import type { RaceCalendarEvent } from "../lib/raceCalendar";

import daytonaImage from "../assets/images/daytona-porsche.png";
import spaImage from "../assets/images/spa-porsche-cup-black.png";

type RaceEvent = RaceCalendarEvent & { start_at: string | null };

type DashboardOverviewProps = {
  onNavigate: (page: string) => void;
};

function DashboardOverview({ onNavigate }: DashboardOverviewProps) {
  const [races, setRaces] = useState<RaceEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;

    async function fetchRaces() {
      try {
        const { data, error } = await supabase
          .from("race_events")
          .select(
            "id, name, slug, track, car, duration_hours, status, finish_position, start_at, season, event_start_date, event_end_date, distance_km",
          )
          .order("event_start_date", { ascending: true, nullsFirst: false });

        if (cancelled) return;

        if (error) {
          setError("Unable to load race information.");
        } else {
          setRaces(data ?? []);
        }
      } catch {
        if (!cancelled) {
          setError("Unable to connect to the database.");
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }

    void fetchRaces();

    return () => {
      cancelled = true;
    };
  }, []);

  const upcomingRace = nextRace(races);

  const lastRace = races
    .filter((race) => race.status === "completed")
    .sort((a, b) => (b.season ?? 0) - (a.season ?? 0) || (b.event_end_date ?? b.start_at ?? "").localeCompare(a.event_end_date ?? a.start_at ?? ""))[0];

  function getRaceImage(slug: string) {
    if (slug === "daytona-24h-2027") return daytonaImage;
    if (slug === "spa-12h-2026") return spaImage;

    return null;
  }

  if (loading) {
    return (
      <section className="dashboard-empty">Loading race information...</section>
    );
  }

  if (error) {
    return (
      <section className="dashboard-empty" role="alert">
        {error}
      </section>
    );
  }

  const upcomingImage = upcomingRace ? getRaceImage(upcomingRace.slug) : null;

  return (
    <>
      {upcomingRace ? (
        <section className="dashboard-race-card">
          {upcomingImage && (
            <>
              <img src={upcomingImage} alt={upcomingRace.name} />

              <div className="dashboard-race-overlay"></div>
            </>
          )}

          <div className="dashboard-race-info">
            <span>
              {upcomingRace.status === "active"
                ? "CURRENT RACE"
                : "UPCOMING RACE"}
            </span>

            <h2>{upcomingRace.name.toUpperCase()}.</h2>

            <p>{upcomingRace.car} · {eventDates(upcomingRace)}</p>
          </div>
        </section>
      ) : (
        <section className="dashboard-empty">
          <h2>No upcoming races.</h2>
          <p>Check back for the next team event.</p>
        </section>
      )}

      <section className="dashboard-stats">
        <div className="dashboard-stat">
          <span>TEAM DRIVERS</span>
          <h2>05</h2>
        </div>

        <div className="dashboard-stat">
          <span>RACE DURATION</span>

          <h2>{upcomingRace ? raceLength(upcomingRace) : "—"}</h2>
        </div>

        <div className="dashboard-stat">
          <span>RACE EVENTS</span>
          <h2>{String(races.length).padStart(2, "0")}</h2>
        </div>

        <div className="dashboard-stat">
          <span>LAST RACE RESULT</span>

          <h2>
            {lastRace?.finish_position ? `P${lastRace.finish_position}` : "—"}
          </h2>
        </div>
      </section>

      {lastRace && (
        <section className="dashboard-last-race">
          {getRaceImage(lastRace.slug) && (
            <img
              src={getRaceImage(lastRace.slug) ?? undefined}
              alt={lastRace.name}
            />
          )}

          <div className="dashboard-last-race-info">
            <span>LAST RACE</span>

            <h2>{lastRace.name.toUpperCase()}.</h2>

            <p>{lastRace.car}</p>

            <strong>
              {lastRace.finish_position
                ? `P${lastRace.finish_position} FINISH`
                : "COMPLETED"}
            </strong>
          </div>
        </section>
      )}

      <section className="dashboard-tools">
        <h2>TEAM OPERATIONS.</h2>

        <div className="dashboard-tools-grid">
          <button onClick={() => onNavigate("Race Calendar")}><h3>Race Calendar</h3><p>View the season schedule and open event tools.</p></button>
          <button onClick={() => onNavigate("Telemetry")}>
            <h3>Telemetry</h3>
            <p>Upload and analyze driving sessions.</p>
          </button>

          <button onClick={() => onNavigate("Solo Data")}>
            <h3>Solo Data</h3>
            <p>Access your personal racing and practice records.</p>
          </button>

          <button onClick={() => onNavigate("Race Strategy")}>
            <h3>Race Strategy</h3>
            <p>Manage stints, fuel and race preparation.</p>
          </button>

          <button onClick={() => onNavigate("Setups")}>
            <h3>Car Setups</h3>
            <p>Access shared setups and testing notes.</p>
          </button>

          <button onClick={() => onNavigate("Team Event Data")}>
            <h3>Team Event Data</h3>
            <p>Access shared testing, practice and race records.</p>
          </button>

          <button onClick={() => onNavigate("Team Members")}>
            <h3>Team Members</h3>
            <p>View the team roster.</p>
          </button>
        </div>
      </section>
    </>
  );
}

export default DashboardOverview;

