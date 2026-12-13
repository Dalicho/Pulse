import { createClient, type SupabaseClient } from "@supabase/supabase-js";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "";

/** False until both env vars are set. The app shows a setup screen instead of pretending to work. */
export const isConfigured = /^https?:\/\//.test(url) && anonKey.length > 20;

let client: SupabaseClient | null = null;

export function sb(): SupabaseClient {
  if (!isConfigured) throw new Error("Supabase is not configured");
  if (!client) {
    client = createClient(url, anonKey, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
    });
  }
  return client;
}
