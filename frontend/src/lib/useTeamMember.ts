import { useEffect, useState } from "react";
import { supabase } from "./supabase";

export type TeamMember = {
  id: string;
  full_name: string;
  role: "admin" | "driver" | "crew";
  country: string | null;
};

type ProfileResult = {
  userId: string;
  member: TeamMember | null;
  error: string;
};

export function useTeamMember(userId: string | undefined) {
  const [result, setResult] = useState<ProfileResult | null>(null);

  useEffect(() => {
    if (!userId) return;

    const id = userId;
    let cancelled = false;

    async function fetchMember() {
      try {
        const { data, error } = await supabase
          .from("team_members")
          .select("id, full_name, role, country")
          .eq("id", id)
          .maybeSingle();

        if (cancelled) return;

        setResult({
          userId: id,
          member: error ? null : data,
          error: error ? "Unable to load your team profile." : "",
        });
      } catch {
        if (!cancelled) {
          setResult({
            userId: id,
            member: null,
            error: "Unable to connect to the database.",
          });
        }
      }
    }

    void fetchMember();

    return () => {
      cancelled = true;
    };
  }, [userId]);

  const currentResult = result?.userId === userId ? result : null;

  return {
    member: currentResult?.member ?? null,
    loading: Boolean(userId && !currentResult),
    error: currentResult?.error ?? "",
  };
}
