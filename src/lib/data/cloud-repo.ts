"use client";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { CashBalance, HouseholdData, Holding, LiabilityBalance, Settings, Transaction, ValuationSnapshot } from "@/lib/domain/types";
import { SCHEMA_VERSION } from "@/lib/domain/types";
import { supabaseBrowser } from "@/lib/supabase/client";
import type { Collection, MarketSnapshot, Repository } from "./repository";
import { TABLES } from "./repository";
import { migrate } from "./backup";

export const DEFAULT_SETTINGS = (household_id: string): Settings => ({
  household_id, theme: "dark", reduced_motion: "system", fx_source: "boi", prime_spread: 1.5, monthly_expenses_estimate: null, inflation_pct: 2.5,
  alerts: { stale_days: 45, large_change_pct: 10, cash_drift_pct: 5, backup_days: 30, liquidity_soon_days: 60 },
  watchlist: [], market_tickers: ["USDILS", "EURILS", "GBPILS", "SPY", "QQQ", "DIA", "IWM"], last_backup_at: null,
});

/** Numeric columns arrive from PostgREST as strings for numeric(…) — coerce to numbers. */
function coerce<T>(rows: T[]): T[] {
  return rows.map((r) => {
    const o = { ...(r as Record<string, unknown>) };
    for (const [k, v] of Object.entries(o)) if (typeof v === "string" && /^-?\d+(\.\d+)?$/.test(v) && !/(_id|^id|month|date|symbol|code|local_id|isin)$/.test(k)) o[k] = Number(v);
    return o as T;
  });
}

async function all<T>(q: PromiseLike<{ data: T[] | null; error: { message: string } | null }>): Promise<T[]> {
  const { data, error } = await q;
  if (error) throw new Error(error.message);
  return coerce(data ?? []);
}

/**
 * Cloud repository: Supabase with the signed-in user's session. Every query
 * is filtered by RLS on the server; the household id here is only a filter,
 * not a security boundary.
 */
export class CloudRepository implements Repository {
  readonly mode = "cloud" as const;
  private sb: SupabaseClient = supabaseBrowser();
  householdId: string | null = null;

  async householdOrNull(): Promise<string | null> {
    const { data: { user } } = await this.sb.auth.getUser();
    if (!user) throw new Error("not-authenticated");
    const { data } = await this.sb.from("household_members").select("household_id").eq("user_id", user.id).maybeSingle();
    this.householdId = (data?.household_id as string) ?? null;
    return this.householdId;
  }

  async load(): Promise<HouseholdData> {
    const hid = this.householdId ?? (await this.householdOrNull());
    if (!hid) throw new Error("no-household");
    const sb = this.sb;
    const byH = (t: string) => sb.from(t).select("*").eq("household_id", hid);
    const [household, owners, accounts, snapshots, transactions, liabilities, lbs, holdings, cash, monthly, pension, contribs, goals, allocs, scenarios, settingsRow, audit, watch, salaries, rules] = await Promise.all([
      sb.from("households").select("*").eq("id", hid).single(),
      all(byH("owners").order("sort_order")), all(byH("accounts").order("sort_order")), all(byH("valuation_snapshots").order("valuation_date")),
      all(byH("transactions").order("date")), all(byH("liabilities")), all(byH("liability_balances").order("balance_date")), all(byH("holdings")),
      all(byH("cash_balances")), all(byH("monthly_financial_records")), all(byH("pension_accounts")), all(byH("pension_contributions")),
      all(byH("financial_goals")), all(byH("goal_allocations")), all(byH("forecast_scenarios")), sb.from("user_settings").select("settings").eq("household_id", hid).maybeSingle(),
      all(sb.from("audit_logs").select("*").eq("household_id", hid).order("at", { ascending: false }).limit(200)),
      all(byH("watchlists")),
      all(byH("salary_profiles").order("effective_from")), all(byH("recurring_rules").order("created_at")),
    ]);
    const secIds = [...new Set([...(holdings as Holding[]).map((h) => h.security_id), ...(watch as { security_id: string }[]).map((w) => w.security_id), ...(transactions as Transaction[]).map((t) => t.security_id).filter(Boolean) as string[]])];
    const currencies = [...new Set([...(accounts as { currency: string }[]).map((a) => a.currency), "USD", "EUR", "GBP"])].filter((c) => c !== "ILS");
    const since = new Date(Date.now() - 6 * 365 * 86_400_000).toISOString().slice(0, 10);
    const [securities, prices, history, fx, rates] = await Promise.all([
      secIds.length ? all(sb.from("securities").select("*").in("id", secIds)) : Promise.resolve([]),
      secIds.length ? all(sb.from("market_prices").select("*").in("security_id", secIds)) : Promise.resolve([]),
      secIds.length ? all(sb.from("market_price_history").select("security_id,date,close,source").in("security_id", secIds).gte("date", since)) : Promise.resolve([]),
      currencies.length ? all(sb.from("exchange_rates").select("*").in("currency", currencies).gte("rate_date", since).order("rate_date")) : Promise.resolve([]),
      all(sb.from("interest_rate_history").select("date,rate,source").order("date")),
    ]);
    const settings = { ...DEFAULT_SETTINGS(hid), ...((settingsRow.data?.settings as Partial<Settings>) ?? {}), household_id: hid };
    settings.watchlist = (watch as { security_id: string }[]).map((w) => w.security_id);
    return migrate({
      schema_version: SCHEMA_VERSION,
      household: household.data,
      owners, accounts, snapshots, transactions, liabilities, liability_balances: lbs, securities, holdings, cash_balances: cash,
      prices, price_history: history, fx_rates: fx, interest_rates: rates, monthly_records: monthly, pension_details: pension,
      pension_contributions: contribs, salary_profiles: salaries, recurring_rules: rules, goals, goal_allocations: allocs, scenarios, settings,
      audit: (audit as { id: number; household_id: string; at: string; actor: string; action: string; entity: string; entity_id: string; summary: string }[]).map((a) => ({ ...a, id: String(a.id) })),
    } as HouseholdData);
  }

  async loadMarket(): Promise<MarketSnapshot> {
    const [state, quotes, idx, boi] = await Promise.all([
      this.sb.from("interest_rate_state").select("*").maybeSingle(),
      this.sb.from("market_quotes").select("*"),
      this.sb.from("market_indices").select("*").eq("enabled", true).order("sort_order"),
      this.sb.from("exchange_rates").select("currency,rate,rate_date").eq("source", "boi").order("rate_date", { ascending: false }).limit(60),
    ]);
    const lastDate = boi.data?.[0]?.rate_date;
    const qmap = new Map((quotes.data ?? []).map((q) => [q.key, q]));
    return {
      interest: state.data ? { current: Number(state.data.current_rate), next: state.data.next_decision_date, published: state.data.last_published, fetched_at: state.data.fetched_at } : null,
      boiRates: (boi.data ?? []).filter((r) => r.rate_date === lastDate).map((r) => ({ currency: r.currency, rate: Number(r.rate), date: r.rate_date, change_pct: null })),
      quotes: (idx.data ?? []).filter((i) => qmap.has(i.key)).map((i) => {
        const q = qmap.get(i.key)!;
        return { key: i.key, name: i.name, kind: i.kind, tracks: i.tracks, price: Number(q.price), change: q.change === null ? null : Number(q.change), change_pct: q.change_pct === null ? null : Number(q.change_pct), price_time: q.price_time, freshness: q.freshness, history: q.history };
      }),
      catalog: (idx.data ?? []).map((i) => ({ key: i.key, name: i.name, kind: i.kind, tracks: i.tracks, grp: i.grp ?? "other", symbol: i.symbol })),
      overviewAt: (quotes.data ?? []).reduce<string | null>((m, q) => (!m || q.fetched_at > m ? q.fetched_at : m), null),
      source: "live",
    };
  }

  async upsert<K extends Collection>(collection: K, rows: HouseholdData[K]) {
    if (!(rows as unknown[]).length) return;
    const { table, pk } = TABLES[collection];
    const { error } = await this.sb.from(table).upsert(rows as unknown as Record<string, unknown>[], { onConflict: pk });
    if (error) throw new Error(error.message);
  }

  async remove(collection: Collection, ids: string[]) {
    const { table, pk } = TABLES[collection];
    const { error } = await this.sb.from(table).delete().in(pk, ids);
    if (error) throw new Error(error.message);
  }

  async saveValuationBatch(snapshots: ValuationSnapshot[], transactions: Transaction[], lbs: LiabilityBalance[]) {
    const { error } = await this.sb.rpc("save_valuation_batch", { p_household: this.householdId, p_snapshots: snapshots, p_transactions: transactions, p_liability_balances: lbs });
    if (error) throw new Error(error.message);
  }

  async deleteSnapshot(id: string) {
    const { error } = await this.sb.from("valuation_snapshots").delete().eq("id", id);
    if (error) throw new Error(error.message);
  }

  async applyPortfolioTransaction(tx: Transaction, holdings: Holding[], cash: CashBalance[]) {
    const { error } = await this.sb.rpc("apply_portfolio_transaction", { p_household: this.householdId, p_tx: tx, p_holdings: holdings, p_cash: cash });
    if (error) throw new Error(error.message);
  }

  async saveSettings(s: Settings) {
    const { watchlist, ...rest } = s;
    const { error } = await this.sb.from("user_settings").upsert({ household_id: this.householdId, settings: rest, updated_at: new Date().toISOString() });
    if (error) throw new Error(error.message);
    const { data: existing } = await this.sb.from("watchlists").select("security_id").eq("household_id", this.householdId);
    const have = new Set((existing ?? []).map((w) => w.security_id));
    const add = watchlist.filter((w) => !have.has(w)).map((security_id) => ({ household_id: this.householdId, security_id }));
    const del = [...have].filter((w) => !watchlist.includes(w));
    if (add.length) await this.sb.from("watchlists").insert(add);
    if (del.length) await this.sb.from("watchlists").delete().eq("household_id", this.householdId).in("security_id", del);
  }

  async searchSecurities(q: string) {
    const r = await fetch(`/api/market/search?q=${encodeURIComponent(q)}`);
    const b = await r.json();
    if (!r.ok) return { results: [], error: b.error ?? "שגיאה" };
    return { results: b.results ?? [], warning: b.warning };
  }

  async addSecurity(match: { symbol: string; name: string; exchange: string | null; mic_code: string | null; currency: string; type: string; country?: string | null }) {
    const r = await fetch("/api/market/securities", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(match) });
    const b = await r.json();
    if (!r.ok) throw new Error(b.error ?? "שגיאה");
    return { security: coerce([b.security])[0], price: b.price ? coerce([b.price])[0] : null };
  }

  async refreshPrices() {
    const r = await fetch("/api/market/refresh", { method: "POST" });
    const b = await r.json();
    if (!r.ok) return { ok: false, message: b.error ?? "שגיאה" };
    return { ok: true, message: b.result?.status === "skipped" ? "המחירים כבר עדכניים או שהבורסה סגורה" : `עודכנו ${b.result?.updated ?? 0} מחירים` };
  }

  async restore(data: HouseholdData) {
    // Insert in dependency order; ids are preserved so a re-import does not create duplicates (upsert by id).
    const order: Collection[] = ["owners", "salary_profiles", "accounts", "recurring_rules", "liabilities", "liability_balances", "transactions", "holdings", "cash_balances", "monthly_records", "pension_details", "pension_contributions", "goals", "goal_allocations", "scenarios"];
    const hid = this.householdId!;
    const ownerMap = new Map<string, string>();
    const existingOwners = await all(this.sb.from("owners").select("*").eq("household_id", hid));
    data.owners.forEach((o, i) => { const ex = (existingOwners as { id: string }[])[i]; if (ex) ownerMap.set(o.id, ex.id); });
    const fixOwner = (v: unknown) => (typeof v === "string" && ownerMap.has(v) ? ownerMap.get(v) : v);
    const remap = (r: Record<string, unknown>) => {
      const o: Record<string, unknown> = { ...r, household_id: hid };
      if (Array.isArray(o.ownership)) o.ownership = (o.ownership as { owner_id: string; pct: number }[]).map((x) => ({ ...x, owner_id: fixOwner(x.owner_id) }));
      if ("owner_id" in o) o.owner_id = fixOwner(o.owner_id);
      return o;
    };
    for (const c of order) {
      if (c === "owners") continue;
      const rows = (data[c] as unknown as Record<string, unknown>[]).map(remap);
      for (let i = 0; i < rows.length; i += 500) await this.upsert(c, rows.slice(i, i + 500) as never);
    }
    for (let i = 0; i < data.snapshots.length; i += 500) {
      const { error } = await this.sb.from("valuation_snapshots").upsert(data.snapshots.slice(i, i + 500).map((s) => remap(s as never)), { onConflict: "id", ignoreDuplicates: true });
      if (error) throw new Error(error.message);
    }
    await this.saveSettings({ ...data.settings, household_id: hid, watchlist: [] });
  }
}
