import { ProviderError, type Bar, type FxQuote, type MarketDataProvider, type Quote, type SymbolMatch, type UsageInfo } from "./types";
import { InflightDeduper, QuotaManager, TD_WEIGHTS, withBackoff, type TdEndpoint } from "./quota";

const BASE = "https://api.twelvedata.com";
const MAX_BATCH = 120; // Twelve Data batch limit per request

type Fetch = typeof fetch;

const num = (v: unknown): number | null => {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

/**
 * Twelve Data — server side only. The API key is read from
 * TWELVE_DATA_API_KEY and never leaves the server; only public parameters
 * (symbols, exchanges, dates) are sent to the provider.
 */
export class TwelveDataProvider implements MarketDataProvider {
  readonly name = "twelvedata";
  private dedupe = new InflightDeduper();

  constructor(private apiKey: string, private quota: QuotaManager, private fetchImpl: Fetch = fetch) {
    if (!apiKey) throw new ProviderError("TWELVE_DATA_API_KEY is not configured", "auth");
  }

  /** Key for a security in batch requests: SYMBOL or SYMBOL:EXCHANGE. */
  static key(symbol: string, exchange?: string | null) {
    return exchange ? `${symbol}:${exchange}` : symbol;
  }

  private async call<T>(endpoint: TdEndpoint, params: Record<string, string | number | undefined>, symbols = 1, background = false): Promise<T> {
    const credits = TD_WEIGHTS[endpoint] * Math.max(1, symbols);
    if (!(await this.quota.canSpend(credits, background))) {
      throw new ProviderError("מכסת הקרדיטים לדקה/ליום נוצלה — הבקשה נדחתה כדי לא לחרוג", "quota");
    }
    const qs = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== "") qs.set(k, String(v));
    const url = `${BASE}/${endpoint}?${qs.toString()}`;
    const key = `${endpoint}?${qs.toString()}`;
    return this.dedupe.run(key, () =>
      withBackoff(async () => {
        let res: Response;
        try {
          res = await this.fetchImpl(url, { headers: { Authorization: `apikey ${this.apiKey}` }, cache: "no-store" });
        } catch {
          await this.quota.record(0, false);
          throw new ProviderError("שגיאת רשת בפנייה ל-Twelve Data", "network");
        }
        const body = (await res.json().catch(() => null)) as Record<string, unknown> | null;
        const code = Number(body?.code ?? res.status);
        if (!res.ok || body?.status === "error") {
          await this.quota.record(code === 429 ? 0 : credits, false);
          const msg = typeof body?.message === "string" ? body.message.replace(/apikey=[^&\s]+/gi, "apikey=***") : `HTTP ${res.status}`;
          if (code === 429) throw new ProviderError("חריגה ממגבלת הקצב של Twelve Data", "rate_limited", 429);
          if (code === 401) throw new ProviderError("מפתח ה-API של Twelve Data אינו תקין", "auth", 401);
          if (code === 403) throw new ProviderError("הנתון אינו זמין במסלול המנוי הנוכחי", "plan", 403);
          if (code === 404 || code === 400) throw new ProviderError(`הנתון לא נמצא: ${msg}`, "not_found", code);
          throw new ProviderError(`שגיאת Twelve Data: ${msg}`, "bad_response", code);
        }
        await this.quota.record(credits, true);
        return body as T;
      }, { retries: 2, retryIf: (e) => e instanceof ProviderError && e.kind === "network" }),
    );
  }

  async searchSymbols(query: string): Promise<SymbolMatch[]> {
    const q = query.trim();
    if (q.length < 1) return [];
    const isIsin = /^[A-Z]{2}[A-Z0-9]{9}\d$/i.test(q);
    const body = await this.call<{ data?: Record<string, string>[] }>("symbol_search", isIsin ? { isin: q.toUpperCase(), outputsize: 30 } : { symbol: q, outputsize: 30 });
    return (body.data ?? []).map((d) => ({
      symbol: d.symbol, name: d.instrument_name, exchange: d.exchange ?? null, mic_code: d.mic_code ?? null,
      currency: d.currency, country: d.country ?? null, type: d.instrument_type ?? "",
    }));
  }

  async quotes(list: { symbol: string; mic_code?: string | null; exchange?: string | null }[], background = true): Promise<Map<string, Quote>> {
    const out = new Map<string, Quote>();
    const unique = [...new Map(list.map((s) => [TwelveDataProvider.key(s.symbol, s.exchange), s])).values()];
    for (let i = 0; i < unique.length; i += MAX_BATCH) {
      const chunk = unique.slice(i, i + MAX_BATCH);
      const keys = chunk.map((s) => TwelveDataProvider.key(s.symbol, s.exchange));
      const params: Record<string, string> = { symbol: keys.join(",") };
      if (chunk.length === 1 && chunk[0].mic_code) { params.symbol = chunk[0].symbol; params.mic_code = chunk[0].mic_code; }
      const body = await this.call<Record<string, unknown>>("quote", params, chunk.length, background);
      const entries: [string, Record<string, unknown>][] = chunk.length === 1 ? [[keys[0], body]] : (Object.entries(body) as [string, Record<string, unknown>][]);
      for (const [k, q] of entries) {
        if (!q || q.status === "error") continue;
        const price = num(q.close);
        if (price === null) continue;
        out.set(k, {
          symbol: String(q.symbol ?? k), mic_code: (q.mic_code as string) ?? null, name: q.name as string, exchange: q.exchange as string, currency: q.currency as string,
          price, previous_close: num(q.previous_close), change: num(q.change), change_pct: num(q.percent_change),
          last_quote_at: num(q.last_quote_at) ?? num(q.timestamp), is_market_open: typeof q.is_market_open === "boolean" ? q.is_market_open : null,
          datetime: (q.datetime as string) ?? null,
        });
      }
    }
    return out;
  }

  async timeSeries(symbol: string, mic: string | null, opts: { start?: string; end?: string; outputsize?: number; background?: boolean } = {}): Promise<Bar[]> {
    const body = await this.call<{ values?: { datetime: string; close: string }[] }>("time_series", {
      symbol, mic_code: mic ?? undefined, interval: "1day", start_date: opts.start, end_date: opts.end, outputsize: opts.outputsize ?? (opts.start ? undefined : 30), order: "ASC",
    }, 1, opts.background ?? true);
    return (body.values ?? []).map((v) => ({ date: v.datetime.slice(0, 10), close: Number(v.close) })).filter((b) => Number.isFinite(b.close));
  }

  async exchangeRates(pairs: string[], background = true): Promise<Map<string, FxQuote>> {
    const out = new Map<string, FxQuote>();
    const uniq = [...new Set(pairs)];
    if (!uniq.length) return out;
    const body = await this.call<Record<string, unknown>>("exchange_rate", { symbol: uniq.join(",") }, uniq.length, background);
    const entries: [string, Record<string, unknown>][] = uniq.length === 1 ? [[uniq[0], body]] : (Object.entries(body) as [string, Record<string, unknown>][]);
    for (const [pair, v] of entries) {
      const rate = num(v?.rate);
      if (rate !== null) out.set(pair, { pair, rate, timestamp: num(v.timestamp) });
    }
    return out;
  }

  async dividends(symbol: string, mic: string | null, start?: string) {
    const body = await this.call<{ dividends?: { ex_date: string; amount: number }[] }>("dividends", { symbol, mic_code: mic ?? undefined, start_date: start });
    return body.dividends ?? [];
  }

  async splits(symbol: string, mic: string | null, start?: string) {
    const body = await this.call<{ splits?: { date: string; from_factor: number; to_factor: number }[] }>("splits", { symbol, mic_code: mic ?? undefined, start_date: start });
    return body.splits ?? [];
  }

  async profile(symbol: string, mic: string | null) {
    return this.call<{ sector?: string; industry?: string; country?: string; type?: string }>("profile", { symbol, mic_code: mic ?? undefined });
  }

  async usage(): Promise<UsageInfo> {
    const b = await this.call<{ current_usage?: number; plan_limit?: number; plan_category?: string }>("api_usage", {});
    return { current_usage: b.current_usage ?? null, plan_limit: b.plan_limit ?? null, plan_category: b.plan_category ?? null };
  }
}

/** Provider currency → held currency + divisor (TASE quotes in agorot). */
export function normalizeCurrency(providerCurrency: string): { currency: string; divisor: number } {
  const raw = providerCurrency || "";
  const c = raw.toUpperCase();
  if (c === "ILA" || c === "ILX") return { currency: "ILS", divisor: 100 };
  if (c === "GBX" || raw === "GBp") return { currency: "GBP", divisor: 100 };
  if (c === "ZAC") return { currency: "ZAR", divisor: 100 };
  return { currency: c || "USD", divisor: 1 };
}

export function mapInstrumentType(t: string): "stock" | "etf" | "mutual_fund" | "bond" | "money_market" | "reit" | "crypto" | "index" | "other" {
  const s = t.toLowerCase();
  if (s.includes("etf") || s.includes("exchange-traded")) return "etf";
  if (s.includes("reit")) return "reit";
  if (s.includes("bond")) return "bond";
  if (s.includes("money market")) return "money_market";
  if (s.includes("fund")) return "mutual_fund";
  if (s.includes("digital") || s.includes("crypto")) return "crypto";
  if (s.includes("index")) return "index";
  if (s.includes("stock") || s.includes("depositary") || s.includes("share")) return "stock";
  return "other";
}
