import "server-only";
import { createClient } from "@supabase/supabase-js";
import { supabaseConfig } from "./config";

// A Supabase client with the SECRET key, for the one job the public key
// can't do: creating an account for someone on the invite list (public
// sign-ups stay off in Supabase, so nobody can skip the list).
//
// The secret key can do anything to logins, so it only ever lives on the
// server: SUPABASE_SECRET_KEY in Vercel (marked Sensitive) and in .env.local.
// "server-only" above makes the build fail if browser code ever imports this.
// Returns null when the key isn't set, so the caller can say sign-ups are off.
export function createSupabaseAdminClient() {
  const secret = process.env.SUPABASE_SECRET_KEY;
  if (!secret) return null;
  const { url } = supabaseConfig();
  return createClient(url, secret, {
    // No login of its own to remember or renew: it just makes one request.
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
}
