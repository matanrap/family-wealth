import type { ExchangeRate, MarketPrice, PricePoint, PriceFreshness, Security } from "@/lib/domain/types";
import { needsRefresh, resolveMic } from "./calendar";
import { ProviderError, type CentralBankProvider, type MarketDataProvider, type Quote } from "./types";
import { QuotaManager } from "./quota";
import { TwelveDataProvider } from "./twelve-data";

/** Persistence used by the sync jobs (Supabase in production, memory in tests). */
export interface MarketStore {
  trackedSecurities(ids?: string[]): Promise<Security[]>;
  latestPrices(ids: string[]): Promise<MarketPrice[]>;
  upsertPrices(rows: MarketPrice[]): Promise<void>;
  upsertPriceHistory(rows: PricePoint[]): Promise<void>;
  upsertFx(rows: ExchangeRate[]): Promise<void>;
  latestFx(): Promise<ExchangeRate[]>;
  upsertInterestHistory(rows: { date: string; rate: number }[]): Promise<void>;
  interestHistoryCount(): Promise<number>;
  setInterestState(s: { current_rate: number; next_decision_date: string | null; last_published: string | null }): Promise<void>;
  marketIndices(): Promise<{ key: string; symbol: string; kind: string }[]>;
  upsertMarketQuotes(rows: { key: string; price: number; change: number | null; change_pct: number | null; price_time: string; is_market_open: boolean | null; freshness: PriceFreshness; history?: { date: string; close: number }[] | null }[]): Promise<void>;
  marketQuoteAges(): Promise<Map<string, { fetched_at: string; history_date: string | null }>>;
  log(entry: { provider: string; job: string; status: "ok" | "partial" | "error" | "skipped" | "rate_limited"; credits: number; items: number; message?: string }): Promise<void>;
  /** Acquire a job lock; false if another run holds it (prevents overlapping cron runs). */
  lock(job: string, minutes: number): Promise<boolean>;
  unlock(job: string, status: string): Promise<void>;
}

export interface SyncResult {
  job: string;
  status: "ok" | "partial" | "error" | "skipped" | "rate_limited";
  updated: number;
  skipped: number;
  credits: number;
  message?: string;
}

/** Classifies a quote honestly: we never label a price "live" unless provider-verified real-time. */
export function classifyFreshness(q: Pick<Quote, "is_market_open" | "last_quote_at">, now: Date): PriceFreshness {
  const t = q.last_quote_at ? q.last_quote_at * 1000 : null;
  if (t && now.getTime() - t > 4 * 86_400_000) return "stale";
  if (q.is_market_open === false) return "close";
  if (q.is_market_open === true) return "delayed";
  return t && now.getTime() - t < 30 * 60_000 ? "delayed" : "close";
}

export function quoteToPrice(sec: Security, q: Quote, now: Date): MarketPrice {
  const div = sec.price_divisor || 1;
  return {
    security_id: sec.id,
    price: q.price / div,
    change: q.change === null ? null : q.change / div,
    change_pct: q.change_pct,
    previous_close: q.previous_close === null ? null : q.previous_close / div,
    price_time: q.last_quote_at ? new Date(q.last_quote_at * 1000).toISOString() : now.toISOString(),
    fetched_at: now.toISOString(),
    is_market_open: q.is_market_open,
    freshness: classifyFreshness(q, now),
    source: "twelvedata",
  };
}

/**
 * Refreshes prices of tracked securities.
 *  - one request per unique security (shared by every portfolio holding it)
 *  - only symbols whose market needs a refresh (calendar-aware)
 *  - oldest first, within the credit budget; the rest wait for the next run
 *  - on failure the last known price is kept (and ages into "stale")
 */
export async function syncSecurityPrices(store: MarketStore, td: TwelveDataProvider, quota: QuotaManager, opts: { now?: Date; force?: boolean; securityIds?: string[]; intervalMin?: number; background?: boolean } = {}): Promise<SyncResult> {
  const now = opts.now ?? new Date();
  const secs = (await store.trackedSecurities(opts.securityIds)).filter((s) => s.provider === "twelvedata");
  if (!secs.length) return { job: "market_prices", status: "skipped", updated: 0, skipped: 0, credits: 0, message: "אין ניירות ערך במעקב" };
  const latest = new Map((await store.latestPrices(secs.map((s) => s.id))).map((p) => [p.security_id, p]));
  const due = secs
    .filter((s) => opts.force || needsRefresh(resolveMic(s.mic_code, s.exchange), latest.get(s.id) ? new Date(latest.get(s.id)!.fetched_at) : null, now, opts.intervalMin ?? 60))
    .sort((a, b) => (latest.get(a.id)?.fetched_at ?? "").localeCompare(latest.get(b.id)?.fetched_at ?? ""));
  if (!due.length) return { job: "market_prices", status: "skipped", updated: 0, skipped: secs.length, credits: 0, message: "כל המחירים עדכניים / הבורסה סגורה" };
  const budget = await quota.budget(opts.background ?? true);
  const batch = due.slice(0, budget);
  if (!batch.length) {
    await store.log({ provider: "twelvedata", job: "market_prices", status: "rate_limited", credits: 0, items: 0, message: "אין קרדיטים זמינים כעת" });
    return { job: "market_prices", status: "rate_limited", updated: 0, skipped: due.length, credits: 0 };
  }
  try {
    const quotes = await td.quotes(batch.map((s) => ({ symbol: s.symbol, mic_code: s.mic_code, exchange: s.exchange })), opts.background ?? true);
    const rows: MarketPrice[] = [];
    const hist: PricePoint[] = [];
    for (const s of batch) {
      const q = quotes.get(TwelveDataProvider.key(s.symbol, s.exchange)) ?? quotes.get(s.symbol);
      if (!q) continue;
      const p = quoteToPrice(s, q, now);
      rows.push(p);
      if (q.datetime && p.freshness === "close") hist.push({ security_id: s.id, date: q.datetime.slice(0, 10), close: p.price, source: "twelvedata" });
    }
    await store.upsertPrices(rows);
    if (hist.length) await store.upsertPriceHistory(hist);
    const status = rows.length === batch.length && batch.length === due.length ? "ok" : "partial";
    await store.log({ provider: "twelvedata", job: "market_prices", status, credits: batch.length, items: rows.length, message: rows.length < batch.length ? `${batch.length - rows.length} סימולים ללא נתון` : undefined });
    return { job: "market_prices", status, updated: rows.length, skipped: due.length - batch.length, credits: batch.length };
  } catch (e) {
    const kind = e instanceof ProviderError ? e.kind : "bad_response";
    const status = kind === "rate_limited" || kind === "quota" ? "rate_limited" : "error";
    await store.log({ provider: "twelvedata", job: "market_prices", status, credits: 0, items: 0, message: e instanceof Error ? e.message : "שגיאה" });
    return { job: "market_prices", status, updated: 0, skipped: due.length, credits: 0, message: e instanceof Error ? e.message : undefined };
  }
}

/** Market FX from Twelve Data (e.g. USD/ILS). Stored with source "twelvedata", separate from BOI representative rates. */
export async function syncMarketFx(store: MarketStore, td: MarketDataProvider, currencies: string[], now = new Date()): Promise<SyncResult> {
  const pairs = [...new Set(currencies.filter((c) => c !== "ILS"))].map((c) => `${c}/ILS`);
  if (!pairs.length) return { job: "market_fx", status: "skipped", updated: 0, skipped: 0, credits: 0 };
  try {
    const rates = await td.exchangeRates(pairs);
    const rows: ExchangeRate[] = [...rates.values()].map((r) => ({
      currency: r.pair.split("/")[0], rate: r.rate, rate_date: (r.timestamp ? new Date(r.timestamp * 1000) : now).toISOString().slice(0, 10), source: "twelvedata", fetched_at: now.toISOString(),
    }));
    await store.upsertFx(rows);
    await store.log({ provider: "twelvedata", job: "market_fx", status: rows.length === pairs.length ? "ok" : "partial", credits: pairs.length, items: rows.length });
    return { job: "market_fx", status: "ok", updated: rows.length, skipped: pairs.length - rows.length, credits: pairs.length };
  } catch (e) {
    await store.log({ provider: "twelvedata", job: "market_fx", status: "error", credits: 0, items: 0, message: e instanceof Error ? e.message : "" });
    return { job: "market_fx", status: "error", updated: 0, skipped: pairs.length, credits: 0, message: e instanceof Error ? e.message : undefined };
  }
}

/** BOI representative rates + policy rate (+ one-time history backfill). */
export async function syncBoi(store: MarketStore, boi: CentralBankProvider, now = new Date()): Promise<SyncResult> {
  let updated = 0;
  const errors: string[] = [];
  try {
    const rates = await boi.exchangeRates();
    await store.upsertFx(rates.map((r) => ({ currency: r.currency, rate: r.rate, rate_date: r.date, source: "boi" as const, fetched_at: now.toISOString() })));
    updated += rates.length;
  } catch (e) { errors.push(e instanceof Error ? e.message : "fx"); }
  try {
    const i = await boi.interest();
    await store.setInterestState({ current_rate: i.currentInterest, next_decision_date: i.nextInterestDate, last_published: i.lastPublishedDate });
    if ((await store.interestHistoryCount()) === 0) {
      const hist = await boi.interestHistory("2000-01-01");
      await store.upsertInterestHistory(hist);
      updated += hist.length;
    } else {
      const recent = await boi.interestHistory(new Date(now.getTime() - 120 * 86_400_000).toISOString().slice(0, 10));
      await store.upsertInterestHistory(recent);
    }
    updated++;
  } catch (e) { errors.push(e instanceof Error ? e.message : "interest"); }
  const status = errors.length === 0 ? "ok" : updated ? "partial" : "error";
  await store.log({ provider: "boi", job: "boi_rates", status, credits: 0, items: updated, message: errors.join("; ") || undefined });
  return { job: "boi_rates", status, updated, skipped: 0, credits: 0, message: errors.join("; ") || undefined };
}

/** Market overview: quotes for enabled indices / FX hourly, 30-day sparkline history once a day. */
export async function syncOverview(store: MarketStore, td: TwelveDataProvider, quota: QuotaManager, now = new Date()): Promise<SyncResult> {
  const all = await store.marketIndices();
  if (!all.length) return { job: "market_overview", status: "skipped", updated: 0, skipped: 0, credits: 0 };
  const budget = await quota.budget(true);
  if (budget < 1) {
    await store.log({ provider: "twelvedata", job: "market_overview", status: "rate_limited", credits: 0, items: 0 });
    return { job: "market_overview", status: "rate_limited", updated: 0, skipped: all.length, credits: 0 };
  }
  // The free plan allows fewer credits per minute than there are items, so refresh
  // in batches: the stalest (or never fetched) items first; the rest on the next run.
  const ages = await store.marketQuoteAges();
  // Keep up to 2 credits for 30-day history (sparklines) of items that don't have today's yet.
  const needHistory = all.some((i) => ages.get(i.key)?.history_date !== now.toISOString().slice(0, 10));
  const take = Math.max(1, budget - (needHistory && budget > 3 ? 2 : 0));
  const items = [...all].sort((a, b) => (ages.get(a.key)?.fetched_at ?? "").localeCompare(ages.get(b.key)?.fetched_at ?? "")).slice(0, take);
  try {
    const quotes = await td.quotes(items.map((i) => ({ symbol: i.symbol })), true);
    const today = now.toISOString().slice(0, 10);
    let credits = items.length;
    const rows = [];
    for (const it of items) {
      const q = quotes.get(it.symbol);
      if (!q) continue;
      let history: { date: string; close: number }[] | null | undefined = undefined;
      if (ages.get(it.key)?.history_date !== today && (await quota.canSpend(1, true))) {
        try { history = await td.timeSeries(it.symbol, null, { outputsize: 30 }); credits++; } catch { history = undefined; }
      }
      rows.push({ key: it.key, price: q.price, change: q.change, change_pct: q.change_pct, price_time: q.last_quote_at ? new Date(q.last_quote_at * 1000).toISOString() : now.toISOString(), is_market_open: q.is_market_open, freshness: classifyFreshness(q, now), history });
    }
    await store.upsertMarketQuotes(rows);
    await store.log({ provider: "twelvedata", job: "market_overview", status: rows.length === all.length ? "ok" : "partial", credits, items: rows.length });
    return { job: "market_overview", status: rows.length === all.length ? "ok" : "partial", updated: rows.length, skipped: all.length - rows.length, credits };
  } catch (e) {
    await store.log({ provider: "twelvedata", job: "market_overview", status: "error", credits: 0, items: 0, message: e instanceof Error ? e.message : "" });
    return { job: "market_overview", status: "error", updated: 0, skipped: items.length, credits: 0, message: e instanceof Error ? e.message : undefined };
  }
}
