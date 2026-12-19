import { useEffect, useState } from "react";
import { supabase } from "./supabase";

export type CalendarFields = {
  season: number | null;
  event_start_date: string | null;
  event_end_date: string | null;
  distance_km: number | null;
  duration_hours: number | null;
};

export type RaceCalendarEvent = CalendarFields & {
  id: string;
  name: string;
  slug: string;
  track: string;
  car: string;
  status: "upcoming" | "active" | "completed";
  finish_position: number | null;
};

export const calendarColumns = "id, name, slug, track, car, status, finish_position, season, event_start_date, event_end_date, distance_km, duration_hours";

const dateValue = (date: string) => new Date(date + "T00:00:00Z");
const dayFormat = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone: "UTC" });

export function eventDates(event: Pick<CalendarFields, "event_start_date" | "event_end_date" | "season">) {
  const { event_start_date: start, event_end_date: end, season } = event;
  if (!start) return season ? String(season) : "Dates TBC";
  const first = dayFormat.format(dateValue(start));
  if (!end || start === end) return `${first}, ${start.slice(0, 4)}`;
  const last = start.slice(0, 7) === end.slice(0, 7) ? String(Number(end.slice(8))) : dayFormat.format(dateValue(end));
  return `${first}–${last}, ${end.slice(0, 4)}`;
}

export function raceLength(event: Pick<CalendarFields, "duration_hours" | "distance_km">) {
  if (event.duration_hours != null) return `${event.duration_hours}H`;
  if (event.distance_km != null) return `${event.distance_km} KM`;
  return "TBC";
}

export function localCalendarDate(now = new Date()) {
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
}

export function nextRace<T extends Pick<RaceCalendarEvent, "status" | "event_start_date" | "event_end_date">>(events: T[], today = localCalendarDate()) {
  return events.find((e) => e.status === "active") ??
    events.filter((e) => e.status === "upcoming" && (!e.event_end_date || e.event_end_date >= today))
      .sort((a, b) => (a.event_start_date ?? "9999").localeCompare(b.event_start_date ?? "9999"))[0];
}

export function daysToWeekend(start: string | null, today = localCalendarDate()) {
  if (!start) return null;
  return Math.max(0, Math.round((dateValue(start).getTime() - dateValue(today).getTime()) / 86400000));
}

export function useRaceCalendar(isPublic: boolean) {
  const [events, setEvents] = useState<RaceCalendarEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [refresh, setRefresh] = useState(0);
  const [today, setToday] = useState(localCalendarDate);
  useEffect(() => {
    const id = window.setInterval(() => setToday(localCalendarDate()), 60000);
    return () => window.clearInterval(id);
  }, []);
  useEffect(() => {
    let cancelled = false;
    async function load() {
      setLoading(true);
      setError("");
      try {
        const { data, error } = isPublic
          ? await supabase.rpc("get_public_race_calendar")
          : await supabase.from("race_events").select(calendarColumns)
              .order("event_start_date", { ascending: true, nullsFirst: false })
              .order("created_at", { ascending: false });
        if (cancelled) return;
        if (error) throw error;
        setEvents((data ?? []) as RaceCalendarEvent[]);
      } catch {
        if (!cancelled) { setError("Unable to load the race calendar."); setEvents([]); }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void load();
    return () => { cancelled = true; };
  }, [isPublic, refresh]);
  return { events, loading, error, today, reload: () => setRefresh((n) => n + 1) };
}
