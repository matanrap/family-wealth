import type { ExchangeRate, MarketPrice, PricePoint, Security } from "@/lib/domain/types";
import type { MarketStore } from "./sync";

/** In-memory MarketStore for tests and local runs without a database. */
export class MemoryMarketStore implements MarketStore {
  securities: Security[] = [];
  tracked = new Set<string>();
  prices = new Map<string, MarketPrice>();
  history = new Map<string, PricePoint>();
  fx = new Map<string, ExchangeRate>();
  interest = new Map<string, number>();
  interestState: { current_rate: number; next_decision_date: string | null; last_published: string | null } | null = null;
  indices: { key: string; symbol: string; kind: string }[] = [];
  quotes = new Map<string, unknown>();
  logs: unknown[] = [];
  locks = new Map<string, number>();

  async trackedSecurities(ids?: string[]) {
    return this.securities.filter((s) => this.tracked.has(s.id) && (!ids || ids.includes(s.id)));
  }
  async latestPrices(ids: string[]) { return ids.map((i) => this.prices.get(i)).filter(Boolean) as MarketPrice[]; }
  async upsertPrices(rows: MarketPrice[]) { for (const r of rows) this.prices.set(r.security_id, r); }
  async upsertPriceHistory(rows: PricePoint[]) { for (const r of rows) this.history.set(`${r.security_id}|${r.date}`, r); }
  async upsertFx(rows: ExchangeRate[]) { for (const r of rows) this.fx.set(`${r.currency}|${r.rate_date}|${r.source}`, r); }
  async latestFx() { return [...this.fx.values()]; }
  async upsertInterestHistory(rows: { date: string; rate: number }[]) { for (const r of rows) this.interest.set(r.date, r.rate); }
  async interestHistoryCount() { return this.interest.size; }
  async setInterestState(s: { current_rate: number; next_decision_date: string | null; last_published: string | null }) { this.interestState = s; }
  async marketIndices() { return this.indices; }
  async upsertMarketQuotes(rows: { key: string }[]) { for (const r of rows) this.quotes.set(r.key, r); }
  async marketQuoteAges() { return new Map<string, { fetched_at: string; history_date: string | null }>(); }
  async log(e: unknown) { this.logs.push(e); }
  async lock(job: string, minutes: number) {
    const until = this.locks.get(job) ?? 0;
    if (until > Date.now()) return false;
    this.locks.set(job, Date.now() + minutes * 60000);
    return true;
  }
  async unlock(job: string) { this.locks.delete(job); }
}
