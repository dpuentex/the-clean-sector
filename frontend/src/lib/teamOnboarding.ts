export type InviteRole = "driver" | "crew";
export type ProfileDraft = { id: string; name: string; country: string; role: InviteRole };

export function validateProfile(draft: ProfileDraft): string {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(draft.id.trim()))
    return "Enter the user UUID from Supabase Authentication.";
  if (!draft.name.trim() || draft.name.trim().length > 120 || /[\u0000-\u001f\u007f]/.test(draft.name))
    return "Enter a name of 1–120 characters without control characters.";
  if (draft.country.trim().length > 80 || /[\u0000-\u001f\u007f]/.test(draft.country))
    return "Country must be 80 characters or fewer without control characters.";
  if (draft.role !== "driver" && draft.role !== "crew") return "Select driver or crew.";
  return "";
}

// Encode text as UTF-8 hexadecimal, so user input can never introduce SQL syntax.
function sqlText(value: string): string {
  const hex = Array.from(new TextEncoder().encode(value), b => b.toString(16).padStart(2, "0")).join("");
  return "convert_from(decode('" + hex + "', 'hex'), 'UTF8')";
}

export function profileSql(draft: ProfileDraft): string {
  const problem = validateProfile(draft);
  if (problem) throw new Error(problem);
  const id = draft.id.trim().toLowerCase();
  return [
    "-- Run ONLY in your project's Supabase SQL Editor.",
    "-- Verify the UUID belongs to the intended invited account.",
    "-- Existing profiles are never overwritten. No invitation is sent by this SQL.",
    "INSERT INTO public.team_members (id, full_name, country, role)",
    "SELECT u.id, " + sqlText(draft.name.trim()) + ", " + sqlText(draft.country.trim()) + ", '" + draft.role + "'",
    "FROM auth.users u",
    "WHERE u.id = '" + id + "'::uuid",
    "ON CONFLICT (id) DO NOTHING",
    "RETURNING id, full_name, country, role;",
  ].join("\n");
}
