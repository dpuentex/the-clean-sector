import { useEffect, useState } from "react";
import type { Session } from "@supabase/supabase-js";
import { Navigate } from "react-router";
import { supabase } from "../lib/supabase";

function Dashboard() {
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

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

  if (loading) {
    return <p>Loading Pit Wall...</p>;
  }

  if (!session) {
    return <Navigate to="/login" replace />;
  }

  return (
    <main style={{ padding: "40px" }}>
      <h1>THE CLEAN SECTOR | PIT WALL</h1>

      <p>Welcome to your team workspace.</p>
      <p>Signed in as: {session.user.email}</p>

      <button onClick={handleLogout}>SIGN OUT</button>

      {error && <p role="alert">{error}</p>}
    </main>
  );
}

export default Dashboard;
