import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { ExchangeRate, MarketPrice, PricePoint, Security } from "@/lib/domain/types";
import type { MarketStore } from "@/lib/market/sync";
import type { UsageRow, UsageStore } from "@/lib/market/quota";

const must = <T>(r: { data: T; error: { message: string } | null }) => {
  if (r.error) throw new Error(r.error.message);
  return r.data;
};

/** MarketStore backed by Supabase (service role). Writes public market data only. */
export class SupabaseMarketStore implements MarketStore {
  constructor(private db: SupabaseClient) {}

  async trackedSecurities(ids?: string[]) {
    let q = this.db.from("tracked_securities").select("*");
    if (ids?.length) q = q.in("id", ids);
    return must(await q) as Security[];
  }
  async latestPrices(ids: string[]) {
    if (!ids.length) return [];
    return must(await this.db.from("market_prices").select("*").in("security_id", ids)) as MarketPrice[];
  }
  async upsertPrices(rows: MarketPrice[]) {
    if (rows.length) must(await this.db.from("market_prices").upsert(rows, { onConflict: "security_id" }));
  }
  async upsertPriceHistory(rows: PricePoint[]) {
    if (rows.length) must(await this.db.from("market_price_history").upsert(rows, { onConflict: "security_id,date" }));
  }
  async upsertFx(rows: ExchangeRate[]) {
    if (rows.length) must(await this.db.from("exchange_rates").upsert(rows, { onConflict: "currency,rate_date,source" }));
  }
  async latestFx() {
    return must(await this.db.from("exchange_rates").select("*").order("rate_date", { ascending: false }).limit(200)) as ExchangeRate[];
  }
  async upsertInterestHistory(rows: { date: string; rate: number }[]) {
    if (rows.length) must(await this.db.from("interest_rate_history").upsert(rows.map((r) => ({ ...r, source: "boi" })), { onConflict: "date,source" }));
  }
  async interestHistoryCount() {
    const r = await this.db.from("interest_rate_history").select("date", { count: "exact", head: true });
    return r.count ?? 0;
  }
  async setInterestState(s: { current_rate: number; next_decision_date: string | null; last_published: string | null }) {
    must(await this.db.from("interest_rate_state").upsert({ id: 1, ...s, fetched_at: new Date().toISOString() }));
  }
  async marketIndices() {
    return must(await this.db.from("market_indices").select("key,symbol,kind").eq("enabled", true).order("sort_order")) as { key: string; symbol: string; kind: string }[];
  }
  async upsertMarketQuotes(rows: { key: string; history?: unknown }[]) {
    for (const r of rows) {
      const row: Record<string, unknown> = { ...r, fetched_at: new Date().toISOString() };
      if (r.history === undefined) delete row.history;
      must(await this.db.from("market_quotes").upsert(row, { onConflict: "key" }));
    }
  }
  async marketQuoteAges() {
    const rows = must(await this.db.from("market_quotes").select("key,fetched_at,history")) as { key: string; fetched_at: string; history: { date: string }[] | null }[];
    return new Map(rows.map((r) => [r.key, { fetched_at: r.fetched_at, history_date: r.history?.length ? r.fetched_at.slice(0, 10) : null }]));
  }
  async log(e: { provider: string; job: string; status: string; credits: number; items: number; message?: string }) {
    await this.db.from("provider_sync_logs").insert({ ...e, finished_at: new Date().toISOString() });
  }
  async lock(job: string, minutes: number) {
    const now = new Date();
    const r = await this.db.from("scheduled_jobs").update({ locked_until: new Date(now.getTime() + minutes * 60000).toISOString() })
      .eq("job", job).or(`locked_until.is.null,locked_until.lt.${now.toISOString()}`).select("job");
    return !r.error && (r.data?.length ?? 0) > 0;
  }
  async unlock(job: string, status: string) {
    await this.db.from("scheduled_jobs").update({ locked_until: null, last_run_at: new Date().toISOString(), last_status: status }).eq("job", job);
  }
}

export class SupabaseUsageStore implements UsageStore {
  constructor(private db: SupabaseClient) {}
  async get(provider: string, day: string): Promise<UsageRow | null> {
    const r = await this.db.from("provider_usage").select("*").eq("provider", provider).eq("day", day).maybeSingle();
    if (!r.data) return null;
    return { day, credits_used: r.data.credits_used, requests: r.data.requests, failures: r.data.failures, cache_hits: r.data.cache_hits, minute_window: r.data.last_minute_window ? new Date(r.data.last_minute_window).toISOString() : null, minute_credits: r.data.minute_credits };
  }
  async put(provider: string, row: UsageRow) {
    await this.db.from("provider_usage").upsert({
      provider, day: row.day, credits_used: row.credits_used, requests: row.requests, failures: row.failures, cache_hits: row.cache_hits,
      last_minute_window: row.minute_window, minute_credits: row.minute_credits, updated_at: new Date().toISOString(),
    }, { onConflict: "provider,day" });
  }
}
