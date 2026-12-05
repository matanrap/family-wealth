"use client";
import type { CashBalance, HouseholdData, Holding, LiabilityBalance, Settings, Transaction, ValuationSnapshot } from "@/lib/domain/types";
import { SCHEMA_VERSION } from "@/lib/domain/types";
import type { Collection, MarketSnapshot, Repository } from "./repository";
import { TABLES } from "./repository";
import { buildDemoData, demoMarket } from "./demo-data";
import { migrate } from "./backup";

const KEY = "fw_demo_data_v1";

/**
 * Demo repository: fictitious data kept in the browser only (localStorage),
 * completely separate from real data. Leaving demo mode discards nothing real.
 */
export class LocalRepository implements Repository {
  readonly mode = "demo" as const;
  private data: HouseholdData | null = null;

  /** Returns a copy: callers never mutate the stored object. */
  async load(): Promise<HouseholdData> {
    return structuredClone(await this.internal());
  }

  private async internal(): Promise<HouseholdData> {
    if (this.data) return this.data;
    const raw = typeof localStorage !== "undefined" ? localStorage.getItem(KEY) : null;
    if (raw) {
      try { this.data = migrate(JSON.parse(raw)); return this.data; } catch { /* corrupted → regenerate */ }
    }
    this.data = buildDemoData();
    this.persist();
    return this.data;
  }

  private persist() {
    if (this.data && typeof localStorage !== "undefined") localStorage.setItem(KEY, JSON.stringify(this.data));
  }

  static reset() { localStorage.removeItem(KEY); }

  async loadMarket(): Promise<MarketSnapshot> {
    const m = demoMarket();
    try {
      const r = await fetch("/api/market/boi", { cache: "no-store" });
      if (r.ok) {
        const b = await r.json();
        m.interest = { current: b.interest.currentInterest, next: b.interest.nextInterestDate, published: b.interest.lastPublishedDate, fetched_at: b.fetched_at };
        m.boiRates = b.rates.map((x: { currency: string; rate: number; date: string; change_pct: number | null }) => ({ currency: x.currency, rate: x.rate, date: x.date, change_pct: x.change_pct }));
        if (this.data && b.history?.length) this.data.interest_rates = b.history.map((h: { date: string; rate: number }) => ({ date: h.date, rate: h.rate, source: "boi" as const }));
        m.source = "live";
      }
    } catch { /* offline: demo values only */ }
    return m;
  }

  async upsert<K extends Collection>(collection: K, rows: HouseholdData[K]) {
    const d = await this.internal();
    const pk = TABLES[collection].pk as string;
    const list = d[collection] as unknown as Record<string, unknown>[];
    for (const r of rows as unknown as Record<string, unknown>[]) {
      const i = list.findIndex((x) => x[pk] === r[pk]);
      if (i >= 0) list[i] = r; else list.push(r);
    }
    this.persist();
  }

  async remove(collection: Collection, ids: string[]) {
    const d = await this.internal();
    const pk = TABLES[collection].pk;
    (d as unknown as Record<string, Record<string, unknown>[]>)[collection] = (d[collection] as unknown as Record<string, unknown>[]).filter((x) => !ids.includes(x[pk] as string));
    this.persist();
  }

  async saveValuationBatch(snapshots: ValuationSnapshot[], transactions: Transaction[], lb: LiabilityBalance[]) {
    const d = await this.internal();
    d.snapshots.push(...snapshots);
    d.transactions.push(...transactions);
    d.liability_balances.push(...lb);
    this.persist();
  }

  async deleteSnapshot(id: string) {
    const d = await this.internal();
    d.snapshots = d.snapshots.filter((s) => s.id !== id);
    this.persist();
  }

  async applyPortfolioTransaction(tx: Transaction, holdings: Holding[], cash: CashBalance[]) {
    const d = await this.internal();
    d.transactions.push(tx);
    for (const h of holdings) { const i = d.holdings.findIndex((x) => x.id === h.id || (x.portfolio_id === h.portfolio_id && x.security_id === h.security_id)); if (i >= 0) d.holdings[i] = h; else d.holdings.push(h); }
    for (const c of cash) { const i = d.cash_balances.findIndex((x) => x.portfolio_id === c.portfolio_id && x.currency === c.currency); if (i >= 0) d.cash_balances[i] = c; else d.cash_balances.push(c); }
    this.persist();
  }

  async saveSettings(s: Settings) { const d = await this.internal(); d.settings = s; this.persist(); }

  async searchSecurities(q: string) {
    const d = await this.internal();
    const Q = q.toUpperCase();
    const local = d.securities.filter((s) => s.symbol.includes(Q) || s.name.toUpperCase().includes(Q)).map((s) => ({ symbol: s.symbol, name: s.name, exchange: s.exchange, mic_code: s.mic_code, currency: s.quote_currency, country: s.country, type: s.type }));
    return { results: local, warning: "במצב הדגמה החיפוש מתבצע רק בניירות הערך של ההדגמה. החיפוש המלא ב-Twelve Data פעיל בחשבון האמיתי." };
  }

  async addSecurity(match: { symbol: string; name: string; exchange: string | null; mic_code: string | null; currency: string; type: string }) {
    const d = await this.internal();
    const found = d.securities.find((s) => s.symbol === match.symbol && s.mic_code === match.mic_code);
    if (!found) throw new Error("במצב הדגמה ניתן לבחור רק מניירות הערך הקיימים");
    return { security: found, price: d.prices.find((p) => p.security_id === found.id) ?? null };
  }

  async refreshPrices() { return { ok: false, message: "במצב הדגמה המחירים קבועים ואינם נמשכים מספק נתונים" }; }

  async restore(data: HouseholdData) {
    this.data = migrate({ ...data, schema_version: data.schema_version ?? SCHEMA_VERSION });
    this.persist();
  }
}
