import { useEffect, useState } from "react";
import { supabase } from "../lib/supabase";
import type { TeamMember } from "../lib/useTeamMember";
import "../styles/team-members.css";
import TeamOnboarding from "./TeamOnboarding";

const roles = { admin: "Admin", driver: "Driver", crew: "Crew" } as const;

function initials(name: string) {
  return name.trim().split(/\s+/).slice(0, 2).map((part) => part.slice(0, 1).toUpperCase()).join("") || "?";
}

function TeamMembers({ role, memberId }: { role: TeamMember["role"]; memberId: string }) {
  const [members, setMembers] = useState<TeamMember[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<"all" | TeamMember["role"]>("all");
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      setLoading(true); setError("");
      try {
        const { data, error } = await supabase.from("team_members")
          .select("id, full_name, role, country").order("full_name");
        if (cancelled) return;
        if (error) throw error;
        setMembers((data ?? []) as TeamMember[]);
      } catch { if (!cancelled) setError("Unable to load the team directory. Try refreshing."); }
      finally { if (!cancelled) setLoading(false); }
    }
    void load();
    return () => { cancelled = true; };
  }, [revision]);

  const search = query.trim().toLowerCase();
  const visible = members.filter((member) => (filter === "all" || member.role === filter) &&
    [member.full_name, member.country ?? "", roles[member.role]].some((value) => value.toLowerCase().includes(search)));

  return (
    <div className="team-directory">
      <section className="team-directory-panel">
        <div className="team-directory-heading">
          <div><h2>TEAM ROSTER.</h2><p>Registered profiles visible to your account.</p></div>
          <button type="button" className="team-directory-button" disabled={loading}
            onClick={() => { setLoading(true); setRevision((old) => old + 1); }}>REFRESH</button>
        </div>
        {!loading && !error && (
          <div className="team-directory-stats">
            <div><span>REGISTERED PROFILES</span><strong>{members.length}</strong></div>
            <div><span>DRIVER ACCOUNTS</span><strong>{members.filter((member) => member.role === "driver").length}</strong></div>
            <div><span>CREW ACCOUNTS</span><strong>{members.filter((member) => member.role === "crew").length}</strong></div>
            <div><span>ADMIN ACCOUNTS</span><strong>{members.filter((member) => member.role === "admin").length}</strong></div>
          </div>
        )}
        <div className="team-directory-filters">
          <div><label htmlFor="team-search">SEARCH MEMBERS</label><input id="team-search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Name or country..." /></div>
          <div><label htmlFor="team-role">ROLE</label><select id="team-role" value={filter} onChange={(event) => setFilter(event.target.value as "all" | TeamMember["role"])}>
            <option value="all">All roles</option><option value="driver">Drivers</option><option value="crew">Crew</option><option value="admin">Admins</option>
          </select></div>
        </div>
        {loading ? <p className="team-directory-note" role="status">Loading team directory...</p> :
          error ? <p className="team-directory-error" role="alert">{error}</p> :
          !visible.length ? <p className="team-directory-note">No matching profiles.</p> : (
            <div className="team-directory-grid">
              {visible.map((member) => (
                <article className="team-directory-member" key={member.id}>
                  <div className="team-directory-avatar" aria-hidden="true">{initials(member.full_name)}</div>
                  <div className="team-directory-person">
                    <h3>{member.full_name}{member.id === memberId && <small>YOU</small>}</h3>
                    <p>{member.country || "Country not provided"}</p>
                  </div>
                  <span className={"team-directory-role role-" + member.role}>{roles[member.role].toUpperCase()}</span>
                </article>
              ))}
            </div>
          )}
      </section>
      <section className="team-directory-panel">
        <h2>ACCESS ROLES.</h2>
        <p className="team-directory-note">Intended workspace access. Actual permissions depend on the database and storage policies.</p>
        <div className="team-directory-permissions">
          <div><h3>DRIVER</h3><p>Submit telemetry and setup candidates, manage personal availability, and view team event plans.</p></div>
          <div><h3>CREW</h3><p>Manage shared race strategies, stint assignments, setup approvals and race-control logs.</p></div>
          <div><h3>ADMIN</h3><p>Manage race planning and setup approvals, verify event telemetry, and administer accounts through Supabase.</p></div>
        </div>
      </section>
      {role === "admin" && <TeamOnboarding members={members} ready={!loading && !error} onRefresh={() => { setLoading(true); setRevision(old => old + 1); }} />}
    </div>
  );
}

export default TeamMembers;
