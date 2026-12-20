import { useEffect, useRef, useState } from "react";
import type { Session } from "@supabase/supabase-js";
import { Link, Navigate, useSearchParams } from "react-router";

import { supabase } from "../lib/supabase";
import { useTeamMember } from "../lib/useTeamMember";
import DashboardOverview from "../components/DashboardOverview";
import Telemetry from "../components/Telemetry";
import SessionHistory from "../components/SessionHistory";
import RaceStrategy from "../components/RaceStrategy";
import SetupLibrary from "../components/SetupLibrary";
import RaceControl from "../components/RaceControl";
import RaceEngineeringCenter from "../components/RaceEngineeringCenter";
import PerformanceCenter from "../components/PerformanceCenter";
import PersonalSetups from "../components/PersonalSetups";
import TeamMembers from "../components/TeamMembers";
import TeamRaceCalendar from "../components/RaceCalendar";
import type { CalendarDestination } from "../components/RaceCalendar";
import { groups, pages, pageFromSlug, navigationTarget, pageSearch, validEventId, isEventPage } from "../lib/pitWallNavigation";
import tcsLogo from "../assets/logos/The Clean Sector Racing Logo-1.png";
import "../styles/dashboard.css";
import "../styles/pit-wall-workflow.css";

export default function Dashboard() {
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [menuOpen, setMenuOpen] = useState(false);
  const [params, setParams] = useSearchParams();
  const page = pageFromSlug(params.get("page"));
  const activePage = page.key;
  const calendarEventId = isEventPage(page) ? validEventId(params.get("event")) : undefined;
  const headingRef = useRef<HTMLHeadingElement>(null);
  const previousPage = useRef<string | undefined>(undefined);
  const { member, loading: profileLoading, error: profileError } = useTeamMember(session?.user.id);

  function go(key: string, eventId?: string) {
    const target = navigationTarget(key);
    if (!target) return;
    const nextParams = pageSearch(target, eventId);
    setMenuOpen(false);
    if (nextParams.toString() !== params.toString()) setParams(nextParams);
  }
  function navigate(key: string) { go(key); }
  function openCalendarEvent(key: CalendarDestination, id: string) { go(key, id); }

  // Keep the browser's Back/Forward behavior and move focus to the newly opened page.
  useEffect(() => {
    const key = page.slug + ":" + (calendarEventId ?? "");
    if (!member) return;
    if (previousPage.current !== undefined && previousPage.current !== key) {
      window.scrollTo({ top: 0, behavior: "auto" });
      headingRef.current?.focus({ preventScroll: true });
    }
    previousPage.current = key;
  }, [page.slug, calendarEventId, member]);

  useEffect(() => {
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession);
      setLoading(false);
    });
    return () => subscription.unsubscribe();
  }, []);

  async function handleLogout() {
    setError("");
    const { error } = await supabase.auth.signOut({ scope: "local" });
    if (error) setError("Unable to sign out. Please try again.");
  }

  if (loading || profileLoading) return <main className="dashboard-loading">Loading Pit Wall...</main>;
  if (!session) return <Navigate to="/login" replace />;
  if (!member || profileError) {
    return (
      <main className="dashboard-loading">
        <div className="dashboard-empty">
          <h2>Access Unavailable.</h2>
          <p>{profileError || "Your account has not been assigned a team profile."}</p>
          <button type="button" onClick={handleLogout}>Sign Out</button>
          {error && <p role="alert">{error}</p>}
        </div>
      </main>
    );
  }

  return (
    <main className="dashboard pit-workflow">
      <aside className="dashboard-sidebar">
        <div className="pit-sidebar-head">
          <Link to="/" className="dashboard-logo"><img src={tcsLogo} alt="The Clean Sector" /></Link>
          <button type="button" className="pit-mobile-toggle" aria-expanded={menuOpen}
            aria-controls="pit-navigation" onClick={() => setMenuOpen(v => !v)}>
            {menuOpen ? "Close menu" : "Pit Wall menu"} <span aria-hidden="true">{menuOpen ? "−" : "+"}</span>
          </button>
        </div>
        <nav id="pit-navigation" className={"dashboard-nav pit-nav" + (menuOpen ? " is-open" : "")}
          aria-label="Pit Wall navigation">
          {groups.map(group => (
            <div className="pit-nav-group" key={group}>
              <h2>{group}</h2>
              {pages.filter(p => p.group === group).map(item => (
                <button type="button" key={item.key} className={activePage === item.key ? "active" : ""}
                  aria-current={activePage === item.key ? "page" : undefined}
                  onClick={() => navigate(item.key)}>
                  {item.title}
                </button>
              ))}
            </div>
          ))}
        </nav>
        <div className="dashboard-sidebar-bottom">
          <Link to="/">Public Website <span aria-hidden="true">↗</span></Link>
          <button type="button" onClick={handleLogout}>Sign Out</button>
          {error && <p role="alert">{error}</p>}
        </div>
      </aside>

      <div className="dashboard-main">
        <header className="dashboard-topbar">
          <div className="pit-breadcrumb"><button type="button" onClick={() => navigate("Overview")}>Pit Wall</button>
            <span aria-hidden="true">/</span><span>{page.group}</span></div>
          <div className="dashboard-account">
            <span className="dashboard-online" aria-hidden="true"></span>
            <span>{member.full_name}</span>
            <span className={"dashboard-role role-" + member.role}>{member.role.toUpperCase()}</span>
          </div>
        </header>
        <div className="dashboard-content">
          <div className="dashboard-page-heading pit-page-heading">
            <div>
              <h1 ref={headingRef} tabIndex={-1}>{page.title.toUpperCase()}.</h1>
              <p>{activePage === "Overview" ? "Welcome back, " + member.full_name.split(" ")[0] + "." : page.description}</p>
            </div>
            {activePage === "Solo Data" && <div className="pit-page-actions">
              <button type="button" onClick={() => navigate("Telemetry")}>Upload telemetry <span aria-hidden="true">↗</span></button>
              <button type="button" onClick={() => navigate("My Setups")}>My setups <span aria-hidden="true">↗</span></button>
              <button type="button" onClick={() => navigate("Performance")}>My performance <span aria-hidden="true">↗</span></button>
            </div>}
            {activePage === "Performance" && <div className="pit-page-actions">
              <button type="button" onClick={() => navigate("Solo Data")}>Solo data <span aria-hidden="true">↗</span></button>
              <button type="button" onClick={() => navigate("Telemetry")}>Upload telemetry <span aria-hidden="true">↗</span></button>
            </div>}
            {activePage === "My Setups" && <div className="pit-page-actions">
              <button type="button" onClick={() => navigate("Solo Data")}>Solo data <span aria-hidden="true">↗</span></button>
              <button type="button" onClick={() => navigate("Team Setups")}>Team setups <span aria-hidden="true">↗</span></button>
            </div>}
            {activePage === "Telemetry" && <div className="pit-page-actions">
              <button type="button" onClick={() => navigate("Solo Data")}>Solo data <span aria-hidden="true">↗</span></button>
              <button type="button" onClick={() => navigate("Team Event Data")}>Team event data <span aria-hidden="true">↗</span></button>
            </div>}
            {isEventPage(page) && <div className="pit-page-actions">
              <button type="button" onClick={() => navigate("Race Calendar")}>Choose event <span aria-hidden="true">↗</span></button>
            </div>}
          </div>

          {activePage === "Overview" ? (
            <DashboardOverview key={member.id} onNavigate={navigate} onOpenEvent={openCalendarEvent} />
          ) : activePage === "Race Calendar" ? (
            <TeamRaceCalendar onOpenEvent={openCalendarEvent} />
          ) : activePage === "Telemetry" ? (
            <Telemetry />
          ) : activePage === "Engineering" ? (
            <RaceEngineeringCenter key={calendarEventId ?? member.id} initialEventId={calendarEventId} onOpen={go} />
          ) : activePage === "Race Control" ? (
            <RaceControl key={calendarEventId ?? member.id} role={member.role} initialEventId={calendarEventId} onOpen={go} />
          ) : activePage === "Race Strategy" ? (
            <RaceStrategy key={calendarEventId ?? "default"} role={member.role} initialEventId={calendarEventId} />
          ) : activePage === "Performance" ? (
            <PerformanceCenter key={member.id} memberId={member.id} />
          ) : activePage === "My Setups" ? (
            <PersonalSetups key={member.id} memberId={member.id} />
          ) : activePage === "Team Setups" ? (
            <SetupLibrary key={calendarEventId ?? member.id} role={member.role} memberId={member.id} initialEventId={calendarEventId} scope="team" />
          ) : activePage === "Team Members" ? (
            <TeamMembers key={member.id} role={member.role} memberId={member.id} />
          ) : activePage === "Solo Data" ? (
            <SessionHistory key={"solo-" + member.id} scope="personal" memberId={member.id} />
          ) : (
            <SessionHistory key={"team-" + member.id + "-" + (calendarEventId ?? "default")}
              initialEventId={calendarEventId} scope="team" memberId={member.id} />
          )}
        </div>
      </div>
    </main>
  );
}
