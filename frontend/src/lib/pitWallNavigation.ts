export const pages = [
  { key: "Overview", slug: "overview", group: "Command", title: "Command Center", description: "" },
  { key: "Telemetry", slug: "telemetry", group: "My workspace", title: "Upload Telemetry", description: "Import a recording and save it to your personal or team sessions." },
  { key: "Solo Data", slug: "solo-data", group: "My workspace", title: "Solo Data", description: "Your personal practice, races and saved lap analysis." },
  { key: "Performance", slug: "performance", group: "My workspace", title: "My Performance", description: "Review personal pace, consistency and fuel usage by car, circuit and session type." },
  { key: "My Setups", slug: "my-setups", group: "My workspace", title: "My Setups", description: "Private setups, notes and sharing with the team." },
  { key: "Race Calendar", slug: "race-calendar", group: "Race operations", title: "Race Calendar", description: "Season schedule and event-specific planning." },
  { key: "Engineering", slug: "engineering", group: "Race operations", title: "Race Engineering", description: "Review verified event evidence, setup revisions and fuel-stint estimates." },
  { key: "Race Control", slug: "race-control", group: "Race operations", title: "Race Control", description: "Shared race-day log for actual handovers, stops and race notes." },
  { key: "Race Strategy", slug: "race-strategy", group: "Race operations", title: "Race Strategy", description: "Plan fuel, stops, driver availability and stints." },
  { key: "Team Event Data", slug: "team-event-data", group: "Race operations", title: "Team Event Data", description: "Shared practice, verified telemetry and race recordings." },
  { key: "Team Setups", slug: "team-setups", group: "Race operations", title: "Team Setups", description: "Event-specific setups, revisions and race approval." },
  { key: "Team Members", slug: "team-members", group: "Team", title: "Team Members", description: "Registered team members and access roles." },
] as const;

export type PitPage = (typeof pages)[number];
export const groups = ["Command", "My workspace", "Race operations", "Team"] as const;
export function isEventPage(page: PitPage) {
  return page.key === "Race Control" || page.key === "Engineering" || page.key === "Race Strategy" || page.key === "Team Setups" || page.key === "Team Event Data";
}
export function pageFromSlug(slug: string | null) {
  if (slug === "setups") return pages.find(p => p.key === "My Setups") ?? pages[0];
  return pages.find(p => p.slug === slug) ?? pages[0];
}
export function navigationTarget(key: string) {
  const target = key === "Setups" ? "Team Setups" : key;
  return pages.find(p => p.key === target);
}
export function validEventId(id: string | null | undefined) {
  // race_events.id is a UUID in the existing database.
  return id && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id) ? id : undefined;
}
export function pageSearch(page: PitPage, eventId?: string) {
  const params = new URLSearchParams();
  if (page.key !== "Overview") params.set("page", page.slug);
  const safeEvent = validEventId(eventId);
  if (isEventPage(page) && safeEvent) params.set("event", safeEvent);
  return params;
}
