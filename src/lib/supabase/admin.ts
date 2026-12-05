import "server-only";
import { createClient } from "@supabase/supabase-js";
import { publicEnv } from "@/lib/env";
import { serverEnv } from "@/lib/server/env";

/**
 * Service-role client: bypasses RLS. Used only by cron jobs (market data,
 * which is public) and by the invite route after an explicit owner check.
 * Never exposed to the browser.
 */
export function supabaseAdmin() {
  if (!serverEnv.serviceRoleKey || !publicEnv.supabaseUrl) throw new Error("Supabase service role is not configured");
  return createClient(publicEnv.supabaseUrl, serverEnv.serviceRoleKey, { auth: { persistSession: false, autoRefreshToken: false } });
}
