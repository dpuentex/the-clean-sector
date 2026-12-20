import { useState } from "react";
import { profileSql, validateProfile } from "../lib/teamOnboarding";
import type { ProfileDraft, InviteRole } from "../lib/teamOnboarding";
import type { TeamMember } from "../lib/useTeamMember";

const empty: ProfileDraft = { id: "", name: "", country: "", role: "driver" };

export default function TeamOnboarding({ members, ready, onRefresh }: {
  members: TeamMember[]; ready: boolean; onRefresh: () => void;
}) {
  const [draft, setDraft] = useState<ProfileDraft>(empty);
  const [copied, setCopied] = useState("");
  const [checked, setChecked] = useState(false);
  const [showSql, setShowSql] = useState(false);
  const validation = validateProfile(draft);
  const exists = members.some(member => member.id.toLowerCase() === draft.id.trim().toLowerCase());
  const canPrepare = ready && !validation && !exists && checked;
  const sql = canPrepare && showSql ? profileSql(draft) : "";

  function change<K extends keyof ProfileDraft>(key: K, value: ProfileDraft[K]) {
    setDraft(old => ({ ...old, [key]: value }));
    setChecked(false); setShowSql(false); setCopied("");
  }
  async function copy(value: string, label: string) {
    try { await navigator.clipboard.writeText(value); setCopied(label + " copied."); }
    catch { setCopied("Clipboard unavailable. Select and copy the text manually."); }
  }

  return <section className="team-directory-panel team-onboarding">
    <div className="team-directory-heading">
      <div><h2>ACCOUNT ONBOARDING.</h2><p>Invite-only access · managed by team administrators in Supabase.</p></div>
      <a className="team-directory-button" href="https://supabase.com/dashboard" target="_blank" rel="noreferrer">OPEN SUPABASE ↗</a>
    </div>
    <div className="team-onboarding-steps">
      <article><span>01</span><h3>Invite account</h3><p>In Supabase, open Authentication → Users. Invite the teammate using their own email. Configure the invitation redirect to your deployed /account route before sending.</p></article>
      <article><span>02</span><h3>Register profile</h3><p>Copy the invited user's UUID into the form below. Assign Driver or Crew. Run the generated SQL in Supabase SQL Editor.</p></article>
      <article><span>03</span><h3>Confirm access</h3><p>Refresh the team directory, then have the teammate accept the invitation, set their password and sign in. Test their permitted actions before race day.</p></article>
    </div>
    <div className="team-onboarding-form">
      <h3>PREPARE TEAM PROFILE.</h3>
      <p>Creates SQL for an existing authentication user. Nothing is submitted from Pit Wall; no emails, passwords or privileged keys are collected.</p>
      <div className="team-onboarding-grid">
        <label>FULL NAME<input value={draft.name} maxLength={120} onChange={e => change("name", e.target.value)} placeholder="Driver or crew member" autoComplete="off" /></label>
        <label>COUNTRY<input value={draft.country} maxLength={80} onChange={e => change("country", e.target.value)} placeholder="United States" autoComplete="off" /></label>
        <label>AUTH USER UUID<input value={draft.id} maxLength={36} onChange={e => change("id", e.target.value)} placeholder="xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx" autoComplete="off" spellCheck={false}/></label>
        <label>ACCESS ROLE<select value={draft.role} onChange={e => change("role", e.target.value as InviteRole)}><option value="driver">Driver</option><option value="crew">Crew</option></select></label>
      </div>
      <label className="team-onboarding-check"><input type="checkbox" checked={checked} onChange={e => { setChecked(e.target.checked); setShowSql(false); setCopied(""); }}/>I've verified that this UUID belongs to the intended teammate in Supabase Authentication.</label>
      {exists && <p className="team-directory-error">This user already has a visible profile. No duplicate or role change can be prepared.</p>}
      {!ready && <p className="team-directory-note">Load the team directory successfully before preparing a profile.</p>}
      <div className="team-onboarding-actions">
        <button type="button" className="team-directory-button team-onboarding-primary" onClick={() => { setShowSql(true); setCopied(""); }} disabled={!canPrepare}>PREPARE SQL</button>
        <button type="button" className="team-directory-button" onClick={() => { setDraft(empty); setChecked(false); setShowSql(false); setCopied(""); }}>CLEAR</button>
      </div>
      {sql && <div className="team-onboarding-result">
        <p>Run this in the SQL Editor after checking the database schema. One returned row means the profile was added; zero rows means no account matched or the profile already exists.</p>
        <textarea readOnly value={sql} rows={9} aria-label="Profile registration SQL" spellCheck={false}/>
        <div className="team-onboarding-actions">
          <button type="button" className="team-directory-button" onClick={() => void copy(sql, "SQL")}>COPY SQL</button>
          <button type="button" className="team-directory-button" onClick={onRefresh}>REFRESH ROSTER</button>
        </div>
      </div>}
      <p className="team-directory-note" role="status">{copied}</p>
    </div>
    <div className="team-onboarding-warning"><strong>Before inviting the team</strong><p>Audit database and storage policies, test a separate driver and crew login, and confirm that personal sessions and setups stay private. The directory shows registered profiles, not invitation acceptance or last sign-in.</p></div>
  </section>;
}
