import { createClient } from "@supabase/supabase-js";

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

/**
 * True when the build has a Supabase project to talk to.
 *
 * A missing URL used to throw at import time and leave a blank page. Now the
 * app still opens: it shows sample reports, clearly labelled, and says why.
 */
export const isSupabaseConfigured = Boolean(supabaseUrl && supabaseAnonKey);

if (!isSupabaseConfigured) {
  console.warn(
    "Supabase is not configured (VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY). Showing sample data.",
  );
}

export const supabase = createClient(
  supabaseUrl || "https://not-configured.invalid",
  supabaseAnonKey || "not-configured",
  { auth: { persistSession: isSupabaseConfigured } },
);
