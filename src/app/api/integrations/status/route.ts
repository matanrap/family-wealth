import { NextResponse } from "next/server";
import { marketServices, requireMember } from "@/lib/server/services";
import { DEFAULT_TD_LIMITS } from "@/lib/market/quota";
import { serverEnv } from "@/lib/server/env";

export const dynamic = "force-dynamic";

/** Integration status for the "Data & Integrations" screen. No secrets are returned. */
export async function GET(req: Request) {
  const auth = await requireMember();
  if ("error" in auth) return auth.error;
  const { db, quota, td } = marketServices();
  const check = new URL(req.url).searchParams.get("check") === "1";
  const usage = await quota.snapshot();
  let plan: unknown = null, liveError: string | null = null;
  if (check && td) {
    try { plan = await td.usage(); } catch (e) { liveError = e instanceof Error ? e.message : "error"; }
  }
  const [{ data: logs }, { data: tracked }, { data: interest }, { data: fx }, { data: jobs }] = await Promise.all([
    db.from("provider_sync_logs").select("provider,job,status,credits,items,message,started_at").order("started_at", { ascending: false }).limit(40),
    db.from("tracked_securities").select("id"),
    db.from("interest_rate_state").select("*").maybeSingle(),
    db.from("exchange_rates").select("currency,rate_date,fetched_at").eq("source", "boi").order("rate_date", { ascending: false }).limit(40),
    db.from("scheduled_jobs").select("job,enabled,interval_minutes,last_run_at,last_status"),
  ]);
  const lastBoiDate = fx?.[0]?.rate_date ?? null;
  return NextResponse.json({
    twelveData: { configured: !!serverEnv.twelveDataKey, limits: DEFAULT_TD_LIMITS, usage, plan, liveError, tracked: tracked?.length ?? 0 },
    boi: { interest, lastRateDate: lastBoiDate, currencies: new Set((fx ?? []).filter((r) => r.rate_date === lastBoiDate).map((r) => r.currency)).size },
    logs: logs ?? [], jobs: jobs ?? [],
  });
}
