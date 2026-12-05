/**
 * Credit-based quota manager for Twelve Data. Credits, not requests, are
 * counted: a batch of N symbols on /quote costs N × weight. The manager
 * refuses a call *before* it would exceed the per-minute or daily budget.
 */

/** Credits per symbol per endpoint (Twelve Data pricing table; verify for your plan). */
export const TD_WEIGHTS = {
  price: 1,
  quote: 1,
  time_series: 1,
  symbol_search: 1,
  exchange_rate: 1,
  currency_conversion: 1,
  market_state: 1,
  api_usage: 1,
  profile: 10,
  dividends: 20,
  splits: 20,
} as const;

export type TdEndpoint = keyof typeof TD_WEIGHTS;

export interface UsageRow {
  day: string; // UTC YYYY-MM-DD
  credits_used: number;
  requests: number;
  failures: number;
  cache_hits: number;
  minute_window: string | null; // ISO minute start
  minute_credits: number;
}

export interface UsageStore {
  get(provider: string, day: string): Promise<UsageRow | null>;
  put(provider: string, row: UsageRow): Promise<void>;
}

export class MemoryUsageStore implements UsageStore {
  rows = new Map<string, UsageRow>();
  async get(p: string, day: string) { return this.rows.get(`${p}|${day}`) ?? null; }
  async put(p: string, row: UsageRow) { this.rows.set(`${p}|${row.day}`, row); }
}

export interface QuotaLimits {
  perMinute: number;
  perDay: number;
  /** Reserve kept free for manual actions (search, add security). */
  reserve: number;
}

export const DEFAULT_TD_LIMITS: QuotaLimits = {
  perMinute: Number(process.env.TWELVE_DATA_CREDITS_PER_MINUTE ?? 8),
  perDay: Number(process.env.TWELVE_DATA_CREDITS_PER_DAY ?? 800),
  reserve: 40,
};

/** Compares minute windows by instant: Postgres returns "2026-12-05 13:11:00+00", JS builds "2026-12-05T13:11:00.000Z". */
export function sameMinute(a: string | null, b: string): boolean {
  if (!a) return false;
  const ta = Date.parse(a.includes("T") ? a : a.replace(" ", "T").replace(/([+-]\d\d)$/, "$1:00"));
  return Number.isFinite(ta) && ta === Date.parse(b);
}

export class QuotaManager {
  constructor(private store: UsageStore, private provider = "twelvedata", public limits: QuotaLimits = DEFAULT_TD_LIMITS, private now: () => Date = () => new Date()) {}

  private keys() {
    const n = this.now();
    const day = n.toISOString().slice(0, 10);
    const minute = new Date(Math.floor(n.getTime() / 60000) * 60000).toISOString();
    return { day, minute };
  }

  async snapshot(): Promise<UsageRow & { remainingDay: number; remainingMinute: number }> {
    const { day, minute } = this.keys();
    const row = (await this.store.get(this.provider, day)) ?? { day, credits_used: 0, requests: 0, failures: 0, cache_hits: 0, minute_window: null, minute_credits: 0 };
    const minuteCredits = sameMinute(row.minute_window, minute) ? row.minute_credits : 0;
    return { ...row, remainingDay: Math.max(0, this.limits.perDay - row.credits_used), remainingMinute: Math.max(0, this.limits.perMinute - minuteCredits) };
  }

  /** How many credits a background job may spend right now (keeps the manual reserve). */
  async budget(background = true): Promise<number> {
    const s = await this.snapshot();
    const day = background ? s.remainingDay - this.limits.reserve : s.remainingDay;
    return Math.max(0, Math.min(day, s.remainingMinute));
  }

  async canSpend(credits: number, background = false): Promise<boolean> {
    return credits <= (await this.budget(background));
  }

  async record(credits: number, ok: boolean): Promise<void> {
    const { day, minute } = this.keys();
    const row = (await this.store.get(this.provider, day)) ?? { day, credits_used: 0, requests: 0, failures: 0, cache_hits: 0, minute_window: null, minute_credits: 0 };
    const same = sameMinute(row.minute_window, minute);
    await this.store.put(this.provider, {
      ...row,
      credits_used: row.credits_used + credits,
      requests: row.requests + 1,
      failures: row.failures + (ok ? 0 : 1),
      minute_window: minute,
      minute_credits: (same ? row.minute_credits : 0) + credits,
    });
  }

  async recordCacheHit(): Promise<void> {
    const { day } = this.keys();
    const row = (await this.store.get(this.provider, day)) ?? { day, credits_used: 0, requests: 0, failures: 0, cache_hits: 0, minute_window: null, minute_credits: 0 };
    await this.store.put(this.provider, { ...row, cache_hits: row.cache_hits + 1 });
  }
}

/** Collapses concurrent identical requests into one in-flight promise. */
export class InflightDeduper {
  private inflight = new Map<string, Promise<unknown>>();
  run<T>(key: string, fn: () => Promise<T>): Promise<T> {
    const hit = this.inflight.get(key);
    if (hit) return hit as Promise<T>;
    const p = fn().finally(() => this.inflight.delete(key));
    this.inflight.set(key, p);
    return p;
  }
}

/** Small TTL cache (per server instance). */
export class TtlCache<V> {
  private m = new Map<string, { v: V; exp: number }>();
  constructor(private ttlMs: number, private max = 500) {}
  get(k: string): V | undefined {
    const e = this.m.get(k);
    if (!e) return undefined;
    if (Date.now() > e.exp) { this.m.delete(k); return undefined; }
    return e.v;
  }
  set(k: string, v: V) {
    if (this.m.size >= this.max) this.m.delete(this.m.keys().next().value as string);
    this.m.set(k, { v, exp: Date.now() + this.ttlMs });
  }
}

export async function withBackoff<T>(fn: () => Promise<T>, opts: { retries?: number; baseMs?: number; retryIf?: (e: unknown) => boolean } = {}): Promise<T> {
  const { retries = 3, baseMs = 500, retryIf = () => true } = opts;
  let attempt = 0;
  for (;;) {
    try { return await fn(); } catch (e) {
      if (attempt >= retries || !retryIf(e)) throw e;
      await new Promise((r) => setTimeout(r, baseMs * 2 ** attempt + Math.random() * 100));
      attempt++;
    }
  }
}
