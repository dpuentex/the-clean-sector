import { createClient } from "@supabase/supabase-js";

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
const supabasePublishableKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;

console.log("URL loaded:", Boolean(supabaseUrl));
console.log("Key loaded:", Boolean(supabasePublishableKey));

export const supabase = createClient(supabaseUrl, supabasePublishableKey);
