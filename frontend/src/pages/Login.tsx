import { useState } from "react";
import type { FormEvent } from "react";
import { Link, useNavigate } from "react-router";
import { supabase } from "../lib/supabase";
import "../styles/login.css";
import tcsLogo from "../assets/logos/The Clean Sector Racing Logo-1.png";

function Login() {
  const navigate = useNavigate();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [resetMode, setResetMode] = useState(false);
  const [notice, setNotice] = useState("");

  async function handleLogin(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    setLoading(true);
    setError("");
    setNotice("");

    try {
      if (resetMode) {
        const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
          redirectTo: window.location.origin + "/account",
        });
        if (error) {
          setError("Unable to request a reset right now. Try again later or contact your team admin.");
        } else {
          setNotice("If an account exists, a password reset link will be sent to the email address.");
        }
        return;
      }
      const { data, error } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password,
      });

      if (error || !data.session) {
        setError("Unable to sign in. Check your email and password.");
        return;
      }

      navigate("/dashboard", { replace: true });
    } catch {
      setError("Connection failed. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="login-page">
      <Link to="/" className="login-brand">
        <img src={tcsLogo} alt="The Clean Sector" />
      </Link>

      <div className="login-card">
        <h1>PIT WALL.</h1>

        <p className="login-description">
          {resetMode ? "Request a password reset link." : "Sign in to access your team workspace."}
        </p>

        <form className="login-form" onSubmit={handleLogin}>
          <div className="login-field">
            <label htmlFor="email">Email address</label>
            <input
              id="email"
              type="email"
              placeholder="driver@example.com"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              autoComplete="email"
              required
              disabled={loading}
            />
          </div>

          {!resetMode && <div className="login-field">
            <label htmlFor="password">Password</label>
            <input
              id="password"
              type="password"
              placeholder="Enter your password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              autoComplete="current-password"
              required
              disabled={loading}
            />
          </div>}

          {error && (
            <p className="login-error" role="alert">
              {error}
            </p>
          )}

          {notice && <p role="status" className="login-notice">{notice}</p>}
          <button className="login-submit" type="submit" disabled={loading}>
            {loading ? "PLEASE WAIT..." : resetMode ? "SEND RESET LINK" : "SIGN IN"}
          </button>
          <button type="button" className="login-back" disabled={loading}
            style={{ background: "transparent", border: 0, cursor: "pointer", alignSelf: "center" }}
            onClick={() => { setResetMode((old) => !old); setError(""); setNotice(""); setPassword(""); }}>
            {resetMode ? "Back to sign in" : "Forgot password?"}
          </button>
        </form>

        <p className="login-notice">Driver access is invitation-only.</p>
      </div>

      <Link to="/" className="login-back">
        ← Back to The Clean Sector
      </Link>
    </main>
  );
}

export default Login;
