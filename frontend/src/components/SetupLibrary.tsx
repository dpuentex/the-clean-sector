import PersonalSetups from "./PersonalSetups";
import { useEffect, useRef, useState } from "react";
import { supabase } from "../lib/supabase";
import { eventDates, nextRace } from "../lib/raceCalendar";
import type { CalendarFields } from "../lib/raceCalendar";
import "../styles/setup-library.css";

type Role = "admin" | "driver" | "crew";
type SetupStatus = "candidate" | "approved" | "archived";
type RaceEvent = Pick<CalendarFields, "season" | "event_start_date" | "event_end_date"> & { id: string; name: string; car: string; track: string; status: "upcoming" | "active" | "completed" };
type Member = { id: string; full_name: string };
type Setup = {
  id: string;
  race_event_id: string;
  uploaded_by: string | null;
  setup_name: string;
  revision: number;
  file_name: string;
  storage_path: string;
  file_size_bytes: number;
  notes: string;
  status: SetupStatus;
  created_at: string;
};

const BUCKET = "race-setups";
const MAX_BYTES = 2 * 1024 * 1024;
const fields = "id, race_event_id, uploaded_by, setup_name, revision, file_name, storage_path, file_size_bytes, notes, status, created_at";
const labels: Record<SetupStatus, string> = { candidate: "CANDIDATE", approved: "APPROVED", archived: "ARCHIVED" };

function fileError(file: File | null) {
  if (!file) return "Select an iRacing .sto file.";
  if (!/\.sto$/i.test(file.name)) return "Only .sto setup files are accepted.";
  if (file.size < 1 || file.size > MAX_BYTES) return "Choose a nonempty setup file up to 2 MB.";
  return "";
}

function formatSize(bytes: number) {
  return bytes < 1024 ? bytes + " B" : (bytes / 1024).toFixed(1) + " KB";
}

function nextRevision(setups: Setup[], name: string) {
  return setups.filter((setup) => setup.setup_name.trim().toLowerCase() === name.trim().toLowerCase())
    .reduce((max, setup) => Math.max(max, setup.revision), 0) + 1;
}

function safeDownloadName(name: string) {
  const clean = name.replace(/[/\\\u0000-\u001f\u007f:*?"<>|]/g, "_").trim();
  return /\.sto$/i.test(clean) && clean.length > 4 ? clean : "setup.sto";
}

export function EventSetupLibrary({ raceEvent, role, memberId }: {
  raceEvent: RaceEvent;
  role: Role;
  memberId: string;
}) {
  const [setups, setSetups] = useState<Setup[]>([]);
  const [members, setMembers] = useState<Member[]>([]);
  const [loading, setLoading] = useState(true);
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [refresh, setRefresh] = useState(0);
  const [name, setName] = useState("");
  const [revision, setRevision] = useState("1");
  const [notes, setNotes] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [permission, setPermission] = useState(false);
  const [filter, setFilter] = useState<"all" | SetupStatus>("all");
  const [search, setSearch] = useState("");
  const [editId, setEditId] = useState<string | null>(null);
  const [editNotes, setEditNotes] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const uploadForm = useRef<HTMLFormElement>(null);
  const writeLock = useRef(false);
  const canManage = role === "admin" || role === "crew";

  useEffect(() => {
    let cancelled = false;
    async function load() {
      setLoading(true); setReady(false); setError("");
      try {
        const rows: Setup[] = [];
        for (let offset = 0; ; offset += 500) {
          const result = await supabase.from("race_setups").select(fields)
            .eq("race_event_id", raceEvent.id).order("created_at", { ascending: false })
            .order("id").range(offset, offset + 499);
          if (cancelled) return;
          if (result.error) throw result.error;
          const batch = (result.data ?? []) as Setup[];
          rows.push(...batch);
          if (batch.length < 500) break;
        }
        const roster = await supabase.from("team_members").select("id, full_name");
        if (cancelled) return;
        if (roster.error) throw roster.error;
        setSetups(rows); setMembers((roster.data ?? []) as Member[]); setReady(true);
      } catch {
        if (!cancelled) setError("Unable to load setups. Check your connection and permissions, then refresh.");
      } finally { if (!cancelled) setLoading(false); }
    }
    void load();
    return () => { cancelled = true; };
  }, [raceEvent.id, refresh]);

  const approved = setups.find((setup) => setup.status === "approved");
  const revisionNumber = Number(revision);
  const validRevision = Number.isInteger(revisionNumber) && revisionNumber >= 1 && revisionNumber <= 2147483647;
  const suggestedRevision = nextRevision(setups, name);
  const duplicate = setups.some((setup) => setup.setup_name.trim().toLowerCase() === name.trim().toLowerCase()
    && setup.revision === revisionNumber);
  const valid = Boolean(name.trim() && validRevision && file && !fileError(file) && permission && !duplicate);
  const memberNames = new Map(members.map((member) => [member.id, member.full_name]));
  const term = search.trim().toLowerCase();
  const visible = setups.filter((setup) => (filter === "all" || filter === setup.status) &&
    [setup.setup_name, setup.file_name, setup.notes, memberNames.get(setup.uploaded_by ?? "") ?? ""]
      .some((value) => value.toLowerCase().includes(term)))
    .sort((a, b) => Number(b.status === "approved") - Number(a.status === "approved") ||
      Date.parse(b.created_at) - Date.parse(a.created_at));

  function reload() { setLoading(true); setReady(false); setRefresh((old) => old + 1); }

  async function upload() {
    if (!valid || !file || !ready || writeLock.current) return;
    writeLock.current = true; setBusy(true); setError(""); setMessage("");
    let savedId = "";
    let path = "";
    let objectUploaded = false;
    try {
      savedId = crypto.randomUUID();
      path = memberId + "/" + savedId + ".sto";
      const stored = await supabase.storage.from(BUCKET).upload(path, file, {
        contentType: "application/octet-stream", upsert: false,
      });
      if (stored.error) throw stored.error;
      objectUploaded = true;
      const record = await supabase.from("race_setups").insert({
        id: savedId, race_event_id: raceEvent.id, setup_name: name.trim(), revision: revisionNumber,
        file_name: file.name, storage_path: path, file_size_bytes: file.size, notes: notes.trim(),
      });
      if (record.error) throw record.error;
      setName(""); setRevision("1"); setNotes(""); setFile(null); setPermission(false);
      if (input.current) input.current.value = "";
      setMessage("Setup uploaded for the team. It is now a candidate."); reload();
    } catch {
      if (objectUploaded) {
        // Check the metadata before cleanup; a connection failure can hide a committed insert.
        try {
          const check = await supabase.from("race_setups").select("id").eq("id", savedId).maybeSingle();
          if (check.error) {
            setError("Upload status could not be verified. Refresh the library before trying again.");
          } else if (check.data) {
            setName(""); setRevision("1"); setNotes(""); setFile(null); setPermission(false);
            if (input.current) input.current.value = "";
            setMessage("Setup upload confirmed."); reload();
          } else {
            const removal = await supabase.storage.from(BUCKET).remove([path]);
            setError(removal.error ? "The setup record was not saved, and the file could not be cleaned up. Ask an admin to check storage."
              : "The setup could not be registered. The incomplete upload was removed. Check the revision number and permissions.");
          }
        } catch {
          setError("Upload status could not be verified. Refresh before trying again; an incomplete file may remain in storage.");
        }
      } else {
        setError("The file upload could not be confirmed. Check the connection, file and permissions before retrying.");
      }
    } finally { writeLock.current = false; setBusy(false); }
  }

  async function download(setup: Setup) {
    if (writeLock.current || !ready) return;
    writeLock.current = true; setBusy(true); setError(""); setMessage("");
    try {
      const { data, error } = await supabase.storage.from(BUCKET).download(setup.storage_path);
      if (error || !data) throw error ?? new Error("Missing file");
      const url = URL.createObjectURL(data);
      const anchor = document.createElement("a");
      anchor.href = url; anchor.download = safeDownloadName(setup.file_name);
      document.body.appendChild(anchor); anchor.click(); anchor.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 30000);
      setMessage("Setup download started.");
    } catch { setError("Unable to download this file. The file may be missing or access may have changed."); }
    finally { writeLock.current = false; setBusy(false); }
  }

  async function review(setup: Setup, status: SetupStatus) {
    if (!canManage || !ready || writeLock.current) return;
    if (status === "approved" && approved && approved.id !== setup.id) {
      setError("Return the currently approved setup to candidate status before approving another revision.");
      return;
    }
    if (status === "archived" && !window.confirm("Archive this setup? Its file and revision will remain in the library.")) return;
    writeLock.current = true; setBusy(true); setError(""); setMessage("");
    try {
      const { data, error } = await supabase.from("race_setups").update({ status })
        .eq("id", setup.id).eq("race_event_id", raceEvent.id).eq("status", setup.status)
        .select("id").maybeSingle();
      if (error || !data) throw error ?? new Error("Status not changed");
      setMessage("Setup status updated."); reload();
    } catch { setError("Unable to change the setup status. Refresh to check whether another manager changed the approval."); }
    finally { writeLock.current = false; setBusy(false); }
  }

  async function updateNotes(setup: Setup) {
    if (!canManage || !ready || writeLock.current || editId !== setup.id) return;
    writeLock.current = true; setBusy(true); setError(""); setMessage("");
    try {
      const { data, error } = await supabase.from("race_setups").update({ notes: editNotes.trim() })
        .eq("id", setup.id).eq("race_event_id", raceEvent.id).select("id").maybeSingle();
      if (error || !data) throw error ?? new Error("Notes not changed");
      setEditId(null); setMessage("Setup notes updated."); reload();
    } catch { setError("Unable to update setup notes. Check your permissions."); }
    finally { writeLock.current = false; setBusy(false); }
  }

  return (
    <>
      <section className="setup-panel setup-approved-panel">
        <div><h2>APPROVED RACE SETUP.</h2>
          {!ready ? <p className="setup-muted">{loading ? "Loading setup status..." : "Setup status unavailable."}</p>
            : approved ? <>
              <h3>{approved.setup_name} <span className="setup-revision">REV {approved.revision}</span></h3>
              <p className="setup-muted">{approved.file_name} · {memberNames.get(approved.uploaded_by ?? "") ?? "Team member"}</p>
            </> : <p className="setup-muted">No setup approved for this event yet.</p>}
        </div>
        {ready && approved && <button type="button" className="setup-button" disabled={busy}
          onClick={() => void download(approved)}>DOWNLOAD APPROVED SETUP</button>}
      </section>
      <section className="setup-panel">
        <h2>UPLOAD SETUP.</h2>
        <form ref={uploadForm} className="setup-form" onSubmit={(event) => { event.preventDefault(); void upload(); }}>
          <div className="setup-form-row">
            <div className="setup-field">
              <label htmlFor="setup-name">SETUP NAME</label>
              <input id="setup-name" required value={name} maxLength={100} placeholder="e.g. Daytona Endurance"
                disabled={busy} onChange={(event) => setName(event.target.value)} />
            </div>
            <div className="setup-field">
              <label htmlFor="setup-revision">REVISION</label>
              <input id="setup-revision" type="number" min={1} max={2147483647} step={1} required value={revision}
                disabled={busy} onChange={(event) => setRevision(event.target.value)} />
              {name.trim() && suggestedRevision !== revisionNumber &&
                <button type="button" disabled={busy} className="setup-text-button" onClick={() => setRevision(String(suggestedRevision))}>Use next revision ({suggestedRevision})</button>}
            </div>
          </div>
          {duplicate && <p className="setup-error">This setup name and revision already exist for this event.</p>}
          <div className="setup-field">
            <label htmlFor="setup-file">IRACING SETUP FILE (.STO)</label>
            <input ref={input} id="setup-file" type="file" accept=".sto" required disabled={busy}
              onChange={(event) => setFile(event.target.files?.[0] ?? null)} />
            {file ? <small>{file.name} · {formatSize(file.size)}</small> : <small>Maximum file size: 2 MB.</small>}
            {file && fileError(file) && <p className="setup-error">{fileError(file)}</p>}
          </div>
          <div className="setup-field">
            <label htmlFor="setup-notes">TESTING NOTES (OPTIONAL)</label>
            <textarea id="setup-notes" rows={4} maxLength={4000} value={notes} disabled={busy}
              onChange={(event) => setNotes(event.target.value)} placeholder="Changes from the last revision, balance, tires, fuel or testing conditions" />
          </div>
          <label className="setup-checkbox"><input type="checkbox" checked={permission} disabled={busy}
            onChange={(event) => setPermission(event.target.checked)} /> I own this setup or have permission to share it with the team.</label>
          <button className="setup-button" type="submit" disabled={!valid || !ready || busy}>{busy ? "WORKING..." : "UPLOAD CANDIDATE"}</button>
        </form>
      </section>
      <section className="setup-panel">
        <div className="setup-heading">
          <div><h2>SETUP LIBRARY.</h2><p className="setup-muted">{ready ? setups.length + " saved revisions" : "Setup records"}</p></div>
          <button type="button" className="setup-button secondary" disabled={busy || loading} onClick={() => { setMessage(""); reload(); }}>REFRESH</button>
        </div>
        {message && <p className="setup-success" role="status">{message}</p>}
        {error && <p className="setup-error" role="alert">{error}</p>}
        {canManage && approved && <p className="setup-muted">To approve a different setup, return the current approved setup to candidate first.</p>}
        <div className="setup-form-row">
          <div className="setup-field"><label htmlFor="setup-search">SEARCH</label><input id="setup-search" value={search}
            onChange={(event) => setSearch(event.target.value)} placeholder="Search setups..." /></div>
          <div className="setup-field"><label htmlFor="setup-filter">STATUS</label>
            <select id="setup-filter" value={filter} onChange={(event) => setFilter(event.target.value as "all" | SetupStatus)}>
              <option value="all">All setups</option><option value="candidate">Candidate</option><option value="approved">Approved</option><option value="archived">Archived</option>
            </select>
          </div>
        </div>
        {loading ? <p className="setup-muted">Loading setup library...</p> : ready && !visible.length ? <p className="setup-muted">No matching setups yet.</p> : null}
        {ready && !loading && <div className="setup-list">
          {visible.map((setup) => (
            <article className={"setup-card setup-" + setup.status} key={setup.id}>
              <div className="setup-card-heading">
                <div><span className="setup-revision">REV {setup.revision}</span><h3>{setup.setup_name}</h3></div>
                <span className={"setup-status " + setup.status}>{labels[setup.status]}</span>
              </div>
              <p className="setup-file-name">{setup.file_name} · {formatSize(setup.file_size_bytes)}</p>
              <p className="setup-muted">{memberNames.get(setup.uploaded_by ?? "") ?? "Team member"} · {new Date(setup.created_at).toLocaleString()}</p>
              {setup.notes && <p className="setup-notes">{setup.notes}</p>}
              <div className="setup-actions">
                <button type="button" className="setup-button" disabled={busy} onClick={() => void download(setup)}>DOWNLOAD</button>
                <button type="button" className="setup-button secondary" disabled={busy} onClick={() => {
                  setName(setup.setup_name); setRevision(String(nextRevision(setups, setup.setup_name))); setNotes(""); setFile(null); setPermission(false);
                  if (input.current) input.current.value = "";
                  uploadForm.current?.scrollIntoView({ block: "start" });
                }}>NEW REVISION</button>
                {canManage && <>
                  {setup.status === "candidate" && <button type="button" className="setup-button secondary" disabled={busy || Boolean(approved)}
                    onClick={() => void review(setup, "approved")}>APPROVE</button>}
                  {setup.status !== "candidate" && <button type="button" className="setup-button secondary" disabled={busy}
                    onClick={() => void review(setup, "candidate")}>RETURN TO CANDIDATE</button>}
                  {setup.status !== "archived" && <button type="button" className="setup-button secondary" disabled={busy}
                    onClick={() => void review(setup, "archived")}>ARCHIVE</button>}
                  <button type="button" className="setup-button secondary" disabled={busy}
                    onClick={() => { setEditId(setup.id); setEditNotes(setup.notes); }}>EDIT NOTES</button>
                </>}
              </div>
              {canManage && editId === setup.id && (
                <form className="setup-edit" onSubmit={(event) => { event.preventDefault(); void updateNotes(setup); }}>
                  <div className="setup-field"><label htmlFor={"setup-edit-" + setup.id}>EDIT NOTES</label>
                    <textarea id={"setup-edit-" + setup.id} rows={4} maxLength={4000} disabled={busy} value={editNotes}
                      onChange={(event) => setEditNotes(event.target.value)} /></div>
                  <div className="setup-actions">
                    <button className="setup-button" type="submit" disabled={busy}>SAVE NOTES</button>
                    <button className="setup-button secondary" type="button" disabled={busy} onClick={() => setEditId(null)}>CANCEL</button>
                  </div>
                </form>
              )}
            </article>
          ))}
        </div>}
      </section>
    </>
  );
}

function TeamSetupLibrary({ role, memberId, initialEventId }: { role: Role; memberId: string; initialEventId?: string }) {
  const [events, setEvents] = useState<RaceEvent[]>([]);
  const [selectedId, setSelectedId] = useState(initialEventId ?? "");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [refresh, setRefresh] = useState(0);
  useEffect(() => {
    let cancelled = false;
    async function load() {
      setLoading(true); setError("");
      try {
        const { data, error } = await supabase.from("race_events")
          .select("id, name, car, track, status, season, event_start_date, event_end_date").order("event_start_date", { ascending: true, nullsFirst: false });
        if (cancelled) return;
        if (error) throw error;
        const rows = (data ?? []) as RaceEvent[];
        setEvents(rows);
        setSelectedId((old) => rows.some((event) => event.id === old) ? old :
          (nextRace(rows) ?? rows[0])?.id ?? "");
      } catch { if (!cancelled) setError("Unable to load race events."); }
      finally { if (!cancelled) setLoading(false); }
    }
    void load();
    return () => { cancelled = true; };
  }, [refresh]);
  const selected = events.find((event) => event.id === selectedId);
  return (
    <div className="setup-library">
      <section className="setup-panel">
        <h2>RACE EVENT.</h2>
        <div className="setup-field"><label htmlFor="setup-event">SELECT EVENT</label>
          <select id="setup-event" value={selectedId} disabled={loading} onChange={(event) => setSelectedId(event.target.value)}>
            <option value="">{loading ? "Loading events..." : "Select an event"}</option>
            {events.map((event) => <option key={event.id} value={event.id}>{event.name} · {eventDates(event)}</option>)}
          </select>
        </div>
        {error && <><p className="setup-error" role="alert">{error}</p><button type="button" className="setup-button secondary"
          onClick={() => setRefresh((old) => old + 1)}>RETRY</button></>}
        {selected && <div className="setup-event-summary"><span>{selected.status.toUpperCase()}</span><h3>{selected.name}</h3><p>{selected.car} · {selected.track} · {eventDates(selected)}</p></div>}
      </section>
      {selected && !loading && <EventSetupLibrary key={selected.id} raceEvent={selected} role={role} memberId={memberId} />}
    </div>
  );
}

export default function SetupLibrary(props: { role: Role; memberId: string; initialEventId?: string; scope?: "personal" | "team" }) {
  const [tab,setTab] = useState<"personal"|"team">(props.initialEventId ? "team" : "personal");
  if (props.scope === "team") return <TeamSetupLibrary {...props} />;
  if (props.scope === "personal") return <PersonalSetups memberId={props.memberId} />;
  return <><div className="tcs-workspace-tabs" aria-label="Setup libraries"><button type="button" aria-pressed={tab==="personal"} onClick={()=>setTab("personal")}>MY SETUPS</button><button type="button" aria-pressed={tab==="team"} onClick={()=>setTab("team")}>TEAM SETUPS</button></div>{tab==="personal"?<PersonalSetups memberId={props.memberId}/>:<TeamSetupLibrary {...props}/>}</>;
}

