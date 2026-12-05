import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { BankOfIsraelProvider, parseSdmxCsv, daysUntil } from "@/lib/market/bank-of-israel";
import { TwelveDataProvider, normalizeCurrency } from "@/lib/market/twelve-data";
import { MemoryUsageStore, QuotaManager, InflightDeduper } from "@/lib/market/quota";
import { MemoryMarketStore } from "@/lib/market/memory-store";
import { syncSecurityPrices, syncBoi, classifyFreshness, quoteToPrice } from "@/lib/market/sync";
import { marketPhase, needsRefresh } from "@/lib/market/calendar";
import { ProviderError } from "@/lib/market/types";
import type { Security } from "@/lib/domain/types";

const fx = (f: string) => fs.readFileSync(path.join(__dirname, "../fixtures", f), "utf8");
const KEY = "test-key-should-never-leak";

function fakeFetch(handler: (url: URL) => { status?: number; body: unknown; text?: boolean }) {
  const calls: URL[] = [];
  const f = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input));
    calls.push(url);
    expect(url.searchParams.get("apikey")).toBeNull(); // key goes in a header, never in the URL
    if (url.hostname === "api.twelvedata.com") expect((init?.headers as Record<string, string>).Authorization).toBe(`apikey ${KEY}`);
    const r = handler(url);
    return new Response(typeof r.body === "string" ? r.body : JSON.stringify(r.body), { status: r.status ?? 200 });
  }) as typeof fetch;
  return { f, calls };
}

const sec = (p: Partial<Security>): Security => ({
  id: p.symbol!, symbol: p.symbol!, name: p.symbol!, exchange: null, mic_code: null, isin: null, local_id: null, type: "stock",
  quote_currency: "USD", currency: "USD", price_divisor: 1, sector: null, country: null, region: null, provider: "twelvedata", ...p,
});

describe("Bank of Israel provider (recorded live responses)", () => {
  it("parses the policy rate and next decision date", async () => {
    const { f } = fakeFetch(() => ({ body: fx("boi-interest.json") }));
    const i = await new BankOfIsraelProvider(f).interest();
    expect(typeof i.currentInterest).toBe("number");
    expect(i.nextInterestDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it("normalizes representative rates by unit (JPY is quoted per 100)", async () => {
    const { f } = fakeFetch(() => ({ body: fx("boi-fx.json") }));
    const rates = await new BankOfIsraelProvider(f).exchangeRates();
    const usd = rates.find((r) => r.currency === "USD")!;
    const jpy = rates.find((r) => r.currency === "JPY")!;
    expect(usd.unit).toBe(1);
    expect(jpy.unit).toBe(100);
    expect(jpy.rate).toBeCloseTo(jpy.rawRate / 100);
    expect(usd.date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it("parses SDMX CSV history and compresses to change points", async () => {
    const rows = parseSdmxCsv(fx("boi-interest-history.csv"));
    expect(rows.length).toBeGreaterThan(5);
    const { f } = fakeFetch(() => ({ body: fx("boi-interest-history.csv") }));
    const hist = await new BankOfIsraelProvider(f).interestHistory("2026-08-25");
    expect(hist.length).toBeLessThan(rows.length);
    expect(hist.every((h, i) => i === 0 || h.rate !== hist[i - 1].rate)).toBe(true);
  });

  it("rejects an unexpected response shape instead of inventing data", async () => {
    const { f } = fakeFetch(() => ({ body: { foo: 1 } }));
    await expect(new BankOfIsraelProvider(f).interest()).rejects.toBeInstanceOf(ProviderError);
  });

  it("days until next decision", () => {
    expect(daysUntil("2027-01-04", new Date("2026-12-05T10:00:00Z"))).toBe(30);
  });
});

describe("Twelve Data provider", () => {
  it("search maps exchange, MIC and currency; TASE agorot normalize to ILS/100", async () => {
    const quota = new QuotaManager(new MemoryUsageStore());
    const { f } = fakeFetch(() => ({ body: fx("td-search-teva.json") }));
    const res = await new TwelveDataProvider(KEY, quota, f).searchSymbols("TEVA");
    const tase = res.find((r) => r.mic_code === "XTAE")!;
    expect(tase.currency).toBe("ILA");
    expect(normalizeCurrency(tase.currency)).toEqual({ currency: "ILS", divisor: 100 });
    expect(res.filter((r) => r.symbol === "TEVA").length).toBeGreaterThan(1); // ticker alone is ambiguous
  });

  it("batches quotes in one request and counts credits per symbol", async () => {
    const store = new MemoryUsageStore();
    const quota = new QuotaManager(store, "twelvedata", { perMinute: 8, perDay: 800, reserve: 0 });
    const aapl = JSON.parse(fx("td-quote-aapl.json"));
    const { f, calls } = fakeFetch(() => ({ body: { AAPL: aapl, MSFT: { ...aapl, symbol: "MSFT", close: "400" } } }));
    const q = await new TwelveDataProvider(KEY, quota, f).quotes([{ symbol: "AAPL" }, { symbol: "MSFT" }, { symbol: "AAPL" }]);
    expect(calls).toHaveLength(1);
    expect(calls[0].searchParams.get("symbol")).toBe("AAPL,MSFT"); // deduplicated
    expect(q.get("MSFT")!.price).toBe(400);
    expect((await quota.snapshot()).credits_used).toBe(2);
  });

  it("refuses a request that would exceed the per-minute budget, before calling", async () => {
    const quota = new QuotaManager(new MemoryUsageStore(), "twelvedata", { perMinute: 2, perDay: 800, reserve: 0 });
    const { f, calls } = fakeFetch(() => ({ body: {} }));
    await expect(new TwelveDataProvider(KEY, quota, f).quotes([{ symbol: "A" }, { symbol: "B" }, { symbol: "C" }])).rejects.toMatchObject({ kind: "quota" });
    expect(calls).toHaveLength(0);
  });

  it("maps 429 to rate_limited and 401 without leaking the key", async () => {
    const quota = new QuotaManager(new MemoryUsageStore());
    const p429 = new TwelveDataProvider(KEY, quota, fakeFetch(() => ({ body: { code: 429, message: "slow down", status: "error" } })).f);
    await expect(p429.quotes([{ symbol: "A" }])).rejects.toMatchObject({ kind: "rate_limited" });
    const p401 = new TwelveDataProvider(KEY, quota, fakeFetch(() => ({ body: { code: 401, message: `bad apikey=${KEY}`, status: "error" } })).f);
    const err = await p401.quotes([{ symbol: "A" }]).catch((e) => e);
    expect(err.kind).toBe("auth");
    expect(String(err.message)).not.toContain(KEY);
  });

  it("collapses concurrent identical requests", async () => {
    const d = new InflightDeduper();
    let n = 0;
    const fn = () => new Promise<number>((r) => setTimeout(() => r(++n), 10));
    const [a, b] = await Promise.all([d.run("k", fn), d.run("k", fn)]);
    expect(a).toBe(1); expect(b).toBe(1);
  });
});

describe("price sync", () => {
  const now = new Date("2026-12-03T17:00:00Z"); // Thursday, 12:00 New York — US market open
  it("fetches each security once for all portfolios, converts agorot, stores price", async () => {
    const store = new MemoryMarketStore();
    store.securities = [sec({ symbol: "AAPL", mic_code: "XNGS", exchange: "NASDAQ" }), sec({ symbol: "TEVA", mic_code: "XTAE", exchange: "TASE", quote_currency: "ILA", currency: "ILS", price_divisor: 100 })];
    store.tracked = new Set(["AAPL", "TEVA"]);
    const quota = new QuotaManager(new MemoryUsageStore(), "twelvedata", { perMinute: 8, perDay: 800, reserve: 0 }, () => now);
    const { f, calls } = fakeFetch(() => ({ body: {
      "AAPL:NASDAQ": { symbol: "AAPL", close: "300", previous_close: "297", change: "3", percent_change: "1.01", is_market_open: true, last_quote_at: now.getTime() / 1000 - 600, datetime: "2026-12-03" },
      "TEVA:TASE": { symbol: "TEVA", close: "9000", previous_close: "8900", change: "100", percent_change: "1.12", is_market_open: false, last_quote_at: now.getTime() / 1000 - 3600, datetime: "2026-12-03" },
    } }));
    const td = new TwelveDataProvider(KEY, quota, f);
    const r = await syncSecurityPrices(store, td, quota, { now });
    expect(r.updated).toBe(2);
    expect(calls).toHaveLength(1);
    expect(store.prices.get("TEVA")!.price).toBe(90); // 9000 agorot = ₪90
    expect(store.prices.get("TEVA")!.freshness).toBe("close");
    expect(store.prices.get("AAPL")!.freshness).toBe("delayed"); // never claimed as live
    // second run inside the interval: nothing fetched
    const r2 = await syncSecurityPrices(store, td, quota, { now: new Date(now.getTime() + 5 * 60000) });
    expect(r2.status).toBe("skipped");
    expect(calls).toHaveLength(1);
  });

  it("keeps the last known price when the provider fails", async () => {
    const store = new MemoryMarketStore();
    store.securities = [sec({ symbol: "AAPL", mic_code: "XNGS" })];
    store.tracked = new Set(["AAPL"]);
    store.prices.set("AAPL", { security_id: "AAPL", price: 250, change: null, change_pct: null, previous_close: null, price_time: "2026-11-01T20:00:00Z", fetched_at: "2026-11-01T20:00:00Z", is_market_open: false, freshness: "close", source: "twelvedata" });
    const quota = new QuotaManager(new MemoryUsageStore(), "twelvedata", { perMinute: 8, perDay: 800, reserve: 0 }, () => now);
    const td = new TwelveDataProvider(KEY, quota, fakeFetch(() => ({ status: 500, body: { code: 500, message: "boom", status: "error" } })).f);
    const r = await syncSecurityPrices(store, td, quota, { now });
    expect(r.status).toBe("error");
    expect(store.prices.get("AAPL")!.price).toBe(250);
  });

  it("does not exceed the budget: extra symbols wait for the next run", async () => {
    const store = new MemoryMarketStore();
    store.securities = ["A", "B", "C", "D"].map((s) => sec({ symbol: s, mic_code: "XNYS" }));
    store.tracked = new Set(["A", "B", "C", "D"]);
    const quota = new QuotaManager(new MemoryUsageStore(), "twelvedata", { perMinute: 2, perDay: 800, reserve: 0 }, () => now);
    const { f, calls } = fakeFetch((u) => {
      const syms = u.searchParams.get("symbol")!.split(",");
      return { body: Object.fromEntries(syms.map((s) => [s, { symbol: s, close: "10", is_market_open: true, last_quote_at: now.getTime() / 1000 }])) };
    });
    const r = await syncSecurityPrices(store, new TwelveDataProvider(KEY, quota, f), quota, { now });
    expect(r.updated).toBe(2);
    expect(r.skipped).toBe(2);
    expect(calls[0].searchParams.get("symbol")!.split(",")).toHaveLength(2);
  });

  it("market-closed weekend: no request", async () => {
    const sat = new Date("2026-12-05T17:00:00Z");
    expect(marketPhase("XNYS", sat)).toBe("weekend_or_holiday");
    expect(needsRefresh("XNYS", new Date("2026-12-04T21:30:00Z"), sat)).toBe(false);
  });

  it("TASE trades on Friday (Mon–Fri since 2026); refreshes once after close", () => {
    expect(marketPhase("XTAE", new Date("2026-12-04T09:00:00Z"))).toBe("open"); // Fri 11:00 IL
    expect(needsRefresh("XTAE", new Date("2026-12-03T14:00:00Z"), new Date("2026-12-03T16:30:00Z"))).toBe(true); // fetched 16:00 IL, now 18:30 IL after close
    expect(needsRefresh("XTAE", new Date("2026-12-03T16:00:00Z"), new Date("2026-12-03T17:00:00Z"))).toBe(false);
  });

  it("freshness classification", () => {
    const t = now.getTime() / 1000;
    expect(classifyFreshness({ is_market_open: false, last_quote_at: t - 3600 }, now)).toBe("close");
    expect(classifyFreshness({ is_market_open: true, last_quote_at: t - 60 }, now)).toBe("delayed");
    expect(classifyFreshness({ is_market_open: false, last_quote_at: t - 10 * 86400 }, now)).toBe("stale");
    const p = quoteToPrice(sec({ symbol: "X", price_divisor: 100 }), { symbol: "X", price: 1234, previous_close: 1200, change: 34, change_pct: 2.8, last_quote_at: t, is_market_open: false, datetime: null }, now);
    expect(p.price).toBe(12.34);
    expect(p.change).toBe(0.34);
  });
});

describe("BOI sync", () => {
  it("stores rates as source=boi and backfills interest history once; re-running creates no duplicates", async () => {
    const store = new MemoryMarketStore();
    const { f } = fakeFetch((u) => {
      if (u.pathname.endsWith("GetInterest")) return { body: fx("boi-interest.json") };
      if (u.pathname.endsWith("GetExchangeRates")) return { body: fx("boi-fx.json") };
      return { body: fx("boi-interest-history.csv") };
    });
    const boi = new BankOfIsraelProvider(f);
    const r = await syncBoi(store, boi);
    expect(r.status).toBe("ok");
    const n1 = store.fx.size, h1 = store.interest.size;
    await syncBoi(store, boi);
    expect(store.fx.size).toBe(n1);
    expect(store.interest.size).toBe(h1);
    expect([...store.fx.values()].every((x) => x.source === "boi")).toBe(true);
    expect(store.interestState!.current_rate).toBeTypeOf("number");
  });
});

describe("quota minute window", () => {
  it("treats Postgres and JS timestamp formats of the same minute as equal", async () => {
    const { sameMinute } = await import("@/lib/market/quota");
    expect(sameMinute("2026-12-05 13:11:00+00", "2026-12-05T13:11:00.000Z")).toBe(true);
    expect(sameMinute("2026-12-05T13:11:00.000Z", "2026-12-05T13:11:00.000Z")).toBe(true);
    expect(sameMinute("2026-12-05 13:10:00+00", "2026-12-05T13:11:00.000Z")).toBe(false);
    expect(sameMinute(null, "2026-12-05T13:11:00.000Z")).toBe(false);
  });
});
