import type {
  Account, CashBalance, ExchangeRate, Holding, HouseholdData, ID, ISODate, Liability, LiabilityBalance,
  MarketPrice, OwnerView, Ownership, Security, ValuationSnapshot,
} from "@/lib/domain/types";
import { daysBetween } from "@/lib/utils/dates";
import { D, money, sum } from "./money";

/* ------------------------------------------------------------------ */
/* Ownership                                                            */
/* ------------------------------------------------------------------ */

/** Share (0–1) of an asset attributable to a view. Household = 100%, counted once. */
export function shareOf(ownership: Ownership[], view: OwnerView): number {
  if (view === "household") return 1;
  const o = ownership.find((x) => x.owner_id === view);
  return o ? o.pct / 100 : 0;
}

export function validateOwnership(ownership: Ownership[]): string | null {
  if (!ownership.length) return "יש להגדיר בעלות";
  const total = sum(ownership.map((o) => o.pct));
  if (Math.abs(total - 100) > 0.001) return `סך חלוקת הבעלות הוא ${total}% ולא 100%`;
  if (ownership.some((o) => o.pct < 0)) return "אחוז בעלות לא יכול להיות שלילי";
  return null;
}

/* ------------------------------------------------------------------ */
/* Snapshot index — the history engine                                 */
/* ------------------------------------------------------------------ */

export interface SnapshotIndex {
  byAccount: Map<ID, ValuationSnapshot[]>;
  liabilities: Map<ID, LiabilityBalance[]>;
}

function effective<T extends { id: ID; supersedes_id: ID | null; entered_at: string }>(
  rows: T[], key: (r: T) => ID, date: (r: T) => ISODate,
): Map<ID, T[]> {
  const superseded = new Set(rows.map((r) => r.supersedes_id).filter(Boolean) as ID[]);
  const map = new Map<ID, T[]>();
  for (const r of rows) {
    if (superseded.has(r.id)) continue;
    const k = key(r);
    let list = map.get(k);
    if (!list) map.set(k, (list = []));
    list.push(r);
  }
  for (const list of map.values()) {
    list.sort((a, b) => (date(a) === date(b) ? a.entered_at.localeCompare(b.entered_at) : date(a).localeCompare(date(b))));
  }
  return map;
}

/**
 * Builds the history index. Superseded rows (corrected values) are dropped,
 * every row is kept in storage. Several updates on one date: the latest
 * entered wins.
 */
export function buildIndex(data: Pick<HouseholdData, "snapshots" | "liability_balances">): SnapshotIndex {
  return {
    byAccount: effective(data.snapshots, (s) => s.account_id, (s) => s.valuation_date),
    liabilities: effective(data.liability_balances, (s) => s.liability_id, (s) => s.balance_date),
  };
}

/** Last row dated on or before `date` (never a future value). */
export function lastOnOrBefore<T>(list: T[] | undefined, date: ISODate, dateOf: (r: T) => ISODate): T | null {
  if (!list?.length) return null;
  let lo = 0, hi = list.length - 1, ans = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (dateOf(list[mid]) <= date) { ans = mid; lo = mid + 1; } else hi = mid - 1;
  }
  return ans === -1 ? null : list[ans];
}

export type ValueStatus = "actual" | "carried" | "stale" | "missing" | "not_open" | "closed";

export interface AccountValue {
  account_id: ID;
  /** null when no value is known at that date (missing) — never zero-filled. */
  value_ils: number | null;
  cash_ils: number;
  invested_ils: number;
  liabilities_ils: number;
  status: ValueStatus;
  as_of: ISODate | null;
  age_days: number | null;
  snapshot: ValuationSnapshot | null;
}

export function accountValueAt(account: Account, date: ISODate, index: SnapshotIndex, staleDays = 45): AccountValue {
  const base: AccountValue = { account_id: account.id, value_ils: 0, cash_ils: 0, invested_ils: 0, liabilities_ils: 0, status: "not_open", as_of: null, age_days: null, snapshot: null };
  if (account.opened_at && date < account.opened_at) return base;
  if (account.closed_at && date >= account.closed_at) return { ...base, status: "closed" };
  const snap = lastOnOrBefore(index.byAccount.get(account.id), date, (s) => s.valuation_date);
  if (!snap) {
    return { ...base, value_ils: null, status: "missing" };
  }
  const age = daysBetween(snap.valuation_date, date);
  const status: ValueStatus = age === 0 ? "actual" : age <= staleDays ? "carried" : "stale";
  const { cash, invested, liabilities } = components(account, snap);
  return { account_id: account.id, value_ils: snap.value_ils, cash_ils: cash, invested_ils: invested, liabilities_ils: liabilities, status, as_of: snap.valuation_date, age_days: age, snapshot: snap };
}

/** Splits a snapshot into cash / invested / liabilities (ILS). */
export function components(account: Account, s: ValuationSnapshot) {
  if (account.category === "portfolio") {
    if (s.cash_ils !== null || s.invested_ils !== null) {
      return { cash: s.cash_ils ?? 0, invested: s.invested_ils ?? 0, liabilities: s.liabilities_ils ?? 0 };
    }
    return { cash: 0, invested: s.value_ils, liabilities: 0 };
  }
  if (account.category === "bank" || account.category === "cash" || account.category === "savings") {
    return { cash: s.value_ils, invested: 0, liabilities: 0 };
  }
  if (account.category === "fund" || account.category === "crypto") {
    return { cash: 0, invested: s.value_ils, liabilities: 0 };
  }
  return { cash: 0, invested: 0, liabilities: 0 };
}

export interface LiabilityValue {
  liability_id: ID;
  balance_ils: number | null;
  status: ValueStatus;
  as_of: ISODate | null;
}

export function liabilityBalanceAt(l: Liability, date: ISODate, index: SnapshotIndex, staleDays = 45): LiabilityValue {
  if (l.start_date && date < l.start_date) return { liability_id: l.id, balance_ils: 0, status: "not_open", as_of: null };
  const row = lastOnOrBefore(index.liabilities.get(l.id), date, (r) => r.balance_date);
  if (!row) return { liability_id: l.id, balance_ils: null, status: "missing", as_of: null };
  const age = daysBetween(row.balance_date, date);
  return { liability_id: l.id, balance_ils: row.balance_ils, status: age === 0 ? "actual" : age <= staleDays ? "carried" : "stale", as_of: row.balance_date };
}

/* ------------------------------------------------------------------ */
/* FX                                                                   */
/* ------------------------------------------------------------------ */

/** ILS per 1 unit of `currency` on or before `date`, by preferred source. */
export function fxRateAt(rates: ExchangeRate[], currency: string, date: ISODate, prefer: "boi" | "twelvedata" = "boi"): ExchangeRate | null {
  if (currency === "ILS") return { currency: "ILS", rate: 1, rate_date: date, source: "manual", fetched_at: date };
  let best: ExchangeRate | null = null;
  let bestAlt: ExchangeRate | null = null;
  for (const r of rates) {
    if (r.currency !== currency || r.rate_date > date) continue;
    if (r.source === prefer) { if (!best || r.rate_date > best.rate_date) best = r; }
    else if (!bestAlt || r.rate_date > bestAlt.rate_date) bestAlt = r;
  }
  if (best && bestAlt && bestAlt.rate_date > best.rate_date && daysBetween(best.rate_date, bestAlt.rate_date) > 5) return bestAlt;
  return best ?? bestAlt;
}

/* ------------------------------------------------------------------ */
/* Advanced portfolio — live valuation from holdings                   */
/* ------------------------------------------------------------------ */

export interface PositionValue {
  holding: Holding;
  security: Security | undefined;
  price: number | null;
  price_time: string | null;
  freshness: MarketPrice["freshness"] | "missing";
  fx: number | null;
  value_local: number | null;
  value_ils: number | null;
  cost_ils: number | null;
  unrealized_local: number | null;
  unrealized_pct: number | null;
  day_change_ils: number | null;
  weight: number | null;
}

export interface PortfolioLive {
  portfolio_id: ID;
  cash_ils: number;
  cash_breakdown: { currency: string; amount: number; fx_rate: number; ils: number }[];
  invested_ils: number;
  liabilities_ils: number;
  value_ils: number;
  positions: PositionValue[];
  missing_prices: number;
  missing_fx: string[];
  as_of: string | null;
}

export function valuePortfolioLive(
  portfolioId: ID, data: Pick<HouseholdData, "holdings" | "cash_balances" | "securities" | "prices" | "fx_rates" | "settings">, date: ISODate, portfolioLiabilitiesIls = 0,
): PortfolioLive {
  const prefer = data.settings.fx_source;
  const secs = new Map(data.securities.map((s) => [s.id, s]));
  const prices = new Map(data.prices.map((p) => [p.security_id, p]));
  const missingFx = new Set<string>();
  const cashRows = data.cash_balances.filter((c) => c.portfolio_id === portfolioId);
  const cash_breakdown = cashRows.map((c: CashBalance) => {
    const fx = fxRateAt(data.fx_rates, c.currency, date, prefer);
    if (!fx) missingFx.add(c.currency);
    const amt = D(c.amount).plus(c.unsettled ?? 0).toNumber();
    return { currency: c.currency, amount: amt, fx_rate: fx?.rate ?? 0, ils: fx ? money(D(amt).times(fx.rate)) : 0 };
  });
  let missing = 0;
  let asOf: string | null = null;
  const positions: PositionValue[] = data.holdings
    .filter((h) => h.portfolio_id === portfolioId && h.quantity !== 0)
    .map((h) => {
      const sec = secs.get(h.security_id);
      const mp = prices.get(h.security_id);
      const price = mp?.price ?? h.manual_price ?? null;
      const ptime = mp?.price_time ?? h.manual_price_date ?? null;
      const cur = sec?.currency ?? "ILS";
      const fx = fxRateAt(data.fx_rates, cur, date, prefer);
      if (!fx) missingFx.add(cur);
      if (price === null) missing++;
      if (ptime && (!asOf || ptime > asOf)) asOf = ptime;
      const value_local = price === null ? null : D(h.quantity).times(price).toNumber();
      const value_ils = value_local === null || !fx ? null : money(D(value_local).times(fx.rate));
      const cost_ils = fx ? money(D(h.cost_basis).times(fx.rate)) : null;
      const unrealized_local = value_local === null ? null : D(value_local).minus(h.cost_basis).toNumber();
      const dayChange = mp?.change != null && fx ? money(D(mp.change).times(h.quantity).times(fx.rate)) : null;
      return {
        holding: h, security: sec, price, price_time: ptime, freshness: mp ? mp.freshness : h.manual_price !== null ? "manual" : "missing",
        fx: fx?.rate ?? null, value_local, value_ils, cost_ils, unrealized_local,
        unrealized_pct: unrealized_local !== null && h.cost_basis ? (unrealized_local / h.cost_basis) * 100 : null,
        day_change_ils: dayChange, weight: null,
      };
    });
  const invested = sum(positions.map((p) => p.value_ils));
  const cash = sum(cash_breakdown.map((c) => c.ils));
  const total = D(cash).plus(invested);
  for (const p of positions) p.weight = p.value_ils !== null && !total.isZero() ? D(p.value_ils).div(total).times(100).toNumber() : null;
  return {
    portfolio_id: portfolioId, cash_ils: cash, cash_breakdown, invested_ils: invested, liabilities_ils: portfolioLiabilitiesIls,
    value_ils: money(total.minus(portfolioLiabilitiesIls)), positions, missing_prices: missing, missing_fx: [...missingFx], as_of: asOf,
  };
}

/**
 * For advanced-mode portfolios, adds a computed (non-persisted) snapshot for
 * `today` from holdings × latest prices, unless one already exists. All
 * screens then read current values through the same snapshot path.
 */
export function withLiveSnapshots(data: HouseholdData, today: ISODate): HouseholdData {
  const extra: ValuationSnapshot[] = [];
  for (const a of data.accounts) {
    if (a.category !== "portfolio" || a.portfolio_mode !== "advanced" || a.status !== "active") continue;
    const hasHoldings = data.holdings.some((h) => h.portfolio_id === a.id) || data.cash_balances.some((c) => c.portfolio_id === a.id);
    if (!hasHoldings) continue;
    if (data.snapshots.some((s) => s.account_id === a.id && s.valuation_date === today && s.source !== "computed")) continue;
    const prevLiab = [...data.snapshots].filter((s) => s.account_id === a.id).sort((x, y) => x.valuation_date.localeCompare(y.valuation_date)).pop()?.liabilities_ils ?? 0;
    const live = valuePortfolioLive(a.id, data, today, prevLiab ?? 0);
    if (live.missing_prices > 0 && live.invested_ils === 0 && live.cash_ils === 0) continue;
    extra.push({
      id: `live-${a.id}`, household_id: a.household_id, account_id: a.id, valuation_date: today, entered_at: new Date().toISOString(),
      currency: "ILS", value_original: live.value_ils, fx_rate: 1, fx_source: "base", value_ils: live.value_ils,
      cash_ils: live.cash_ils, invested_ils: live.invested_ils, liabilities_ils: live.liabilities_ils,
      cash_breakdown: live.cash_breakdown.map((c) => ({ currency: c.currency, amount: c.amount, fx_rate: c.fx_rate })),
      source: "computed", update_type: "daily_auto", supersedes_id: null, notes: "שווי מחושב מהחזקות ומחירי שוק",
    });
  }
  return extra.length ? { ...data, snapshots: [...data.snapshots, ...extra] } : data;
}
