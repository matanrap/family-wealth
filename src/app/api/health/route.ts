import { NextResponse } from "next/server";
import { isSupabaseConfigured } from "@/lib/env";
import { serverEnv } from "@/lib/server/env";

export const dynamic = "force-dynamic";

/** Health check: configuration presence only (booleans) — never values. */
export async function GET() {
  return NextResponse.json({
    ok: true,
    time: new Date().toISOString(),
    supabase: isSupabaseConfigured(),
    serviceRole: !!serverEnv.serviceRoleKey,
    twelveData: !!serverEnv.twelveDataKey,
    cronSecret: serverEnv.cronSecret.length >= 16,
  });
}
