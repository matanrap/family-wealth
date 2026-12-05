import { NextResponse } from "next/server";
import { authorizedCron, marketServices } from "@/lib/server/services";
import { syncBoi, syncMarketFx, syncOverview, syncSecurityPrices, type SyncResult } from "@/lib/market/sync";
import { runDailySnapshots } from "@/lib/server/snapshots";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const JOBS = ["market", "overview", "boi", "snapshot", "all"] as const;

/**
 * Scheduled jobs. Called by Vercel Cron (daily, Hobby plan) and/or Supabase
 * pg_cron + pg_net (hourly) with "Authorization: Bearer $CRON_SECRET".
 * Each job takes a lock so overlapping runs never double-fetch or double-write.
 */
async function handle(req: Request, { params }: { params: Promise<{ job: string }> }) {
  if (!authorizedCron(req)) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const { job } = await params;
  if (!JOBS.includes(job as (typeof JOBS)[number])) return NextResponse.json({ error: "unknown job" }, { status: 404 });
  const { store, quota, td, boi, db } = marketServices();
  const results: SyncResult[] = [];
  const run = async (name: string, minutes: number, fn: () => Promise<SyncResult | SyncResult[]>) => {
    if (!(await store.lock(name, minutes))) { results.push({ job: name, status: "skipped", updated: 0, skipped: 0, credits: 0, message: "ריצה קודמת עדיין פעילה" }); return; }
    let status = "ok";
    try {
      const r = await fn();
      const arr = Array.isArray(r) ? r : [r];
      results.push(...arr);
      status = arr.every((x) => x.status === "ok" || x.status === "skipped") ? "ok" : arr.map((x) => x.status).join(",");
    } catch (e) {
      status = "error";
      results.push({ job: name, status: "error", updated: 0, skipped: 0, credits: 0, message: e instanceof Error ? e.message : "error" });
    } finally {
      await store.unlock(name, status);
    }
  };
  if (job === "boi" || job === "all") await run("boi_rates", 5, () => syncBoi(store, boi));
  if ((job === "market" || job === "all") && td) {
    await run("market_prices", 5, () => syncSecurityPrices(store, td, quota));
    await run("market_fx", 5, async () => {
      const { data } = await db.from("accounts").select("currency").neq("currency", "ILS");
      const { data: secs } = await db.from("tracked_securities").select("currency");
      const cur = [...new Set([...(data ?? []).map((r) => r.currency), ...(secs ?? []).map((r) => r.currency), "USD", "EUR", "GBP"])];
      return syncMarketFx(store, td, cur);
    });
  }
  // Leading indices run as their own job (own minute of Twelve Data credits), several times an hour.
  if ((job === "overview" || job === "all") && td) await run("market_overview", 5, () => syncOverview(store, td, quota));
  if ((job === "market" || job === "overview") && !td) results.push({ job: "market", status: "skipped", updated: 0, skipped: 0, credits: 0, message: "TWELVE_DATA_API_KEY לא הוגדר" });
  if (job === "snapshot" || job === "all") await run("daily_snapshot", 10, () => runDailySnapshots(db));
  return NextResponse.json({ ok: true, results });
}

export const GET = handle;
export const POST = handle;
