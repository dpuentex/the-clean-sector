import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import type { Session } from "@supabase/supabase-js";
import { Link, useNavigate } from "react-router";
import { supabase } from "../lib/supabase";
import tcsLogo from "../assets/logos/The Clean Sector Racing Logo-1.png";
import "../styles/login.css";

function AccountSetup() {
  const navigate = useNavigate();
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, current) => {
      setSession(current); setLoading(false);
    });
    return () => subscription.unsubscribe();
  }, []);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!session || busy) return;
    if (password.length < 12 || password !== confirm) {
      setError("Use at least 12 characters and enter the same password in both fields.");
      return;
    }
    setBusy(true); setError("");
    try {
      const { error } = await supabase.auth.updateUser({ password });
      if (error) { setError("Unable to update the password. Your link may have expired; request a new link or contact your team admin."); return; }
      setPassword(""); setConfirm("");
      navigate("/dashboard", { replace: true });
    } catch { setError("Connection failed. Please try again."); }
    finally { setBusy(false); }
  }

  return (
    <main className="login-page">
      <Link to="/" className="login-brand"><img src={tcsLogo} alt="The Clean Sector" /></Link>
      <div className="login-card">
        <h1>SET PASSWORD.</h1>
        {loading ? <p className="login-description">Verifying your account...</p> :
          !session ? <>
            <p className="login-description">Open a valid invitation or password reset link first. If the link expired, request another one.</p>
            <Link className="login-back" to="/login">Return to sign in</Link>
          </> : <>
            <p className="login-description">Choose a private password for {session.user.email ?? "your Pit Wall account"}.</p>
            <form className="login-form" onSubmit={handleSubmit}>
              <div className="login-field">
                <label htmlFor="account-new-password">New password (12+ characters)</label>
                <input id="account-new-password" type="password" minLength={12} required disabled={busy}
                  autoComplete="new-password" value={password} onChange={(event) => setPassword(event.target.value)} />
              </div>
              <div className="login-field">
                <label htmlFor="account-confirm-password">Confirm password</label>
                <input id="account-confirm-password" type="password" minLength={12} required disabled={busy}
                  autoComplete="new-password" value={confirm} onChange={(event) => setConfirm(event.target.value)} />
              </div>
              {error && <p className="login-error" role="alert">{error}</p>}
              <button className="login-submit" type="submit" disabled={busy || password.length < 12 || password !== confirm}>
                {busy ? "SAVING..." : "SAVE PASSWORD"}
              </button>
            </form>
          </>}
      </div>
      <Link to="/" className="login-back">← Back to The Clean Sector</Link>
    </main>
  );
}
export default AccountSetup;
