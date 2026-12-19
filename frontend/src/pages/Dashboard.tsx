import { useEffect, useState } from "react";
import type { Session } from "@supabase/supabase-js";
import { Link, Navigate } from "react-router";

import { supabase } from "../lib/supabase";
import { useTeamMember } from "../lib/useTeamMember";

import DashboardOverview from "../components/DashboardOverview";
import Telemetry from "../components/Telemetry";
import SessionHistory from "../components/SessionHistory";
import RaceStrategy from "../components/RaceStrategy";
import SetupLibrary from "../components/SetupLibrary";
import TeamMembers from "../components/TeamMembers";
import TeamRaceCalendar from "../components/RaceCalendar";
import type { CalendarDestination } from "../components/RaceCalendar";

import tcsLogo from "../assets/logos/The Clean Sector Racing Logo-1.png";

import "../styles/dashboard.css";

const navigation = [
  "Overview",
  "Race Calendar",
  "Telemetry",
  "Solo Data",
  "Race Strategy",
  "Setups",
  "Team Event Data",
  "Team Members",
];

function Dashboard() {
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [activePage, setActivePage] = useState("Overview");
  const [calendarEventId, setCalendarEventId] = useState<string | undefined>();
  function navigate(page: string) { setCalendarEventId(undefined); setActivePage(page); }
  function openCalendarEvent(page: CalendarDestination, id: string) { setCalendarEventId(id); setActivePage(page); }

  const {
    member,
    loading: profileLoading,
    error: profileError,
  } = useTeamMember(session?.user.id);

  useEffect(() => {
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      setSession(session);
      setLoading(false);
    });

    return () => subscription.unsubscribe();
  }, []);

  async function handleLogout() {
    const { error } = await supabase.auth.signOut({
      scope: "local",
    });

    if (error) {
      setError("Unable to sign out. Please try again.");
    }
  }

  if (loading || profileLoading) {
    return <main className="dashboard-loading">Loading Pit Wall...</main>;
  }

  if (!session) {
    return <Navigate to="/login" replace />;
  }

  if (!member || profileError) {
    return (
      <main className="dashboard-loading">
        <div className="dashboard-empty">
          <h2>Access Unavailable.</h2>

          <p>
            {profileError ||
              "Your account has not been assigned a team profile."}
          </p>

          <button onClick={handleLogout}>Sign Out</button>

          {error && <p role="alert">{error}</p>}
        </div>
      </main>
    );
  }

  return (
    <main className="dashboard">
      <aside className="dashboard-sidebar">
        <Link to="/" className="dashboard-logo">
          <img src={tcsLogo} alt="The Clean Sector" />
        </Link>

        <div className="dashboard-sidebar-label">PIT WALL</div>

        <nav className="dashboard-nav" aria-label="Pit Wall navigation">
          {navigation.map((item) => (
            <button
              key={item}
              className={activePage === item ? "active" : ""}
              aria-current={activePage === item ? "page" : undefined}
              onClick={() => navigate(item)}
            >
              {item}
            </button>
          ))}
        </nav>

        <div className="dashboard-sidebar-bottom">
          <Link to="/">Public Website</Link>

          <button onClick={handleLogout}>Sign Out</button>

          {error && <p role="alert">{error}</p>}
        </div>
      </aside>

      <div className="dashboard-main">
        <header className="dashboard-topbar">
          <span>TEAM WORKSPACE</span>

          <div className="dashboard-account">
            <span className="dashboard-online"></span>

            <span>{member.full_name}</span>

            <span className={`dashboard-role role-${member.role}`}>
              {member.role.toUpperCase()}
            </span>
          </div>
        </header>

        <div className="dashboard-content">
          <div className="dashboard-page-heading">
            <h1>{activePage.toUpperCase()}.</h1>

            <p>
              {activePage === "Overview"
                ? `Welcome back, ${member.full_name.split(" ")[0]}.`
                : activePage === "Race Calendar"
                  ? "Season schedule and event-specific team planning."
                  : activePage === "Solo Data"
                  ? "Your personal racing and practice sessions."
                  : activePage === "Team Event Data"
                    ? "Shared team testing, practice and race data."
                    : activePage === "Race Strategy"
                      ? "Plan fuel, stint lengths and race stops."
                      : activePage === "Setups"
                        ? "Shared car setups, revisions and race approval."
                        : activePage === "Team Members"
                          ? "Registered team members and access roles."
                          : "Team workspace"}
            </p>
          </div>

          {activePage === "Overview" ? (
            <DashboardOverview key={member.id} onNavigate={navigate} />
          ) : activePage === "Race Calendar" ? (
            <TeamRaceCalendar onOpenEvent={openCalendarEvent} />
          ) : activePage === "Telemetry" ? (
            <Telemetry />
          ) : activePage === "Race Strategy" ? (
            <RaceStrategy key={calendarEventId ?? "default"} role={member.role} initialEventId={calendarEventId} />
          ) : activePage === "Setups" ? (
            <SetupLibrary key={calendarEventId ?? member.id} role={member.role} memberId={member.id} initialEventId={calendarEventId} />
          ) : activePage === "Team Members" ? (
            <TeamMembers key={member.id} role={member.role} memberId={member.id} />
          ) : activePage === "Solo Data" ? (
            <SessionHistory
              key={`solo-${member.id}`}
              scope="personal"
              memberId={member.id}
            />
          ) : activePage === "Team Event Data" ? (
            <SessionHistory
              key={`team-${member.id}-${calendarEventId ?? "default"}`}
              initialEventId={calendarEventId}
              scope="team"
              memberId={member.id}
            />
          ) : (
            <section className="dashboard-empty">
              <h2>{activePage}</h2>

              <p>This section is under development.</p>

              <button onClick={() => navigate("Overview")}>
                Return to overview
              </button>
            </section>
          )}
        </div>
      </div>
    </main>
  );
}

export default Dashboard;


