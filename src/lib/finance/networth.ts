import type { Account, AccountCategory, HouseholdData, ID, ISODate, Liquidity, OwnerView } from "@/lib/domain/types";
import { CATEGORY_META } from "@/lib/domain/meta";
import { D, money } from "./money";
import { accountValueAt, liabilityBalanceAt, shareOf, type AccountValue, type SnapshotIndex, type ValueStatus } from "./valuation";

export interface AccountLine extends AccountValue {
  account: Account;
  share: number;
  /** value attributable to the view (value × share). null when missing. */
  attributed: number | null;
}

export interface NetWorthBreakdown {
  date: ISODate;
  view: OwnerView;
  assets: number;
  liabilities: number;
  netWorth: number;
  financial: number; // all but physical/business/other
  liquid: number; // include_in_liquid && liquidity in immediate/days/month
  illiquid: number;
  cash: number; // bank + cash + savings + portfolio cash
  immediateCash: number; // bank + cash only (+ portfolio cash)
  invested: number; // portfolio invested + funds + crypto
  pension: number; // pension + study funds
  physical: number;
  homeEquity: number;
  portfolioLiabilities: number;
  byCategory: Record<AccountCategory, number>;
  byLiquidity: Record<Liquidity, number>;
  byOwner: Record<ID, number>;
  lines: AccountLine[];
  liabilityLines: { id: ID; name: string; balance: number | null; status: ValueStatus; as_of: ISODate | null; share: number }[];
  missing: AccountLine[];
  stale: AccountLine[];
  oldestAsOf: ISODate | null;
}

const zeroCats = (): Record<AccountCategory, number> =>
  Object.fromEntries(Object.keys(CATEGORY_META).map((k) => [k, 0])) as Record<AccountCategory, number>;

const zeroLiq = (): Record<Liquidity, number> => ({ immediate: 0, days: 0, month: 0, future_date: 0, illiquid: 0, pension: 0 });

/**
 * Net worth at a date for a view.
 *  - Shared assets are split by ownership in personal views and counted once
 *    in the household view.
 *  - A missing value (account never valued by that date) is excluded and
 *    reported in `missing` — it is never treated as zero.
 *  - A stale value is carried forward and reported in `stale`.
 *  - Accounts opened after `date` contribute nothing.
 */
export function netWorthAt(data: HouseholdData, index: SnapshotIndex, date: ISODate, view: OwnerView): NetWorthBreakdown {
  const staleDays = data.settings.alerts.stale_days;
  const byCategory = zeroCats();
  const byLiquidity = zeroLiq();
  const byOwner: Record<ID, number> = Object.fromEntries(data.owners.map((o) => [o.id, 0]));
  let assets = D(0), cash = D(0), immediateCash = D(0), invested = D(0), pension = D(0), physical = D(0), liquid = D(0), homeEquity = D(0), portLiab = D(0);
  const lines: AccountLine[] = [];
  let oldest: ISODate | null = null;

  for (const account of data.accounts) {
    if (!account.include_in_net_worth) continue;
    const share = shareOf(account.ownership, view);
    if (share === 0) continue;
    const v = accountValueAt(account, date, index, staleDays);
    const attributed = v.value_ils === null ? null : money(D(v.value_ils).times(share));
    const line: AccountLine = { ...v, account, share, attributed };
    if (v.status === "not_open" || (v.status === "closed" && v.value_ils === 0)) {
      if (v.status === "closed") lines.push(line);
      continue;
    }
    lines.push(line);
    if (attributed === null) continue;
    if (v.as_of && (!oldest || v.as_of < oldest)) oldest = v.as_of;
    assets = assets.plus(attributed);
    byCategory[account.category] = D(byCategory[account.category]).plus(attributed).toNumber();
    byLiquidity[account.liquidity] = D(byLiquidity[account.liquidity]).plus(attributed).toNumber();
    for (const o of account.ownership) {
      if (view !== "household" && o.owner_id !== view) continue;
      byOwner[o.owner_id] = D(byOwner[o.owner_id] ?? 0).plus(D(v.value_ils!).times(o.pct / 100)).toNumber();
    }
    const c = D(v.cash_ils).times(share), inv = D(v.invested_ils).times(share);
    cash = cash.plus(c);
    if (account.category !== "savings") immediateCash = immediateCash.plus(c);
    invested = invested.plus(inv);
    portLiab = portLiab.plus(D(v.liabilities_ils).times(share));
    const group = CATEGORY_META[account.category].group;
    if (group === "pension") pension = pension.plus(attributed);
    if (group === "physical") physical = physical.plus(attributed);
    if (account.include_in_liquid && ["immediate", "days", "month"].includes(account.liquidity)) liquid = liquid.plus(attributed);
    if (account.include_in_home_equity) homeEquity = homeEquity.plus(attributed);
  }

  let liabilities = D(0);
  const liabilityLines: NetWorthBreakdown["liabilityLines"] = [];
  for (const l of data.liabilities) {
    if (!l.include_in_net_worth) continue;
    const share = shareOf(l.ownership, view);
    if (share === 0) continue;
    const b = liabilityBalanceAt(l, date, index, staleDays);
    if (b.status === "not_open") continue;
    const bal = b.balance_ils === null ? null : money(D(b.balance_ils).times(share));
    liabilityLines.push({ id: l.id, name: l.name, balance: bal, status: b.status, as_of: b.as_of, share });
    if (bal !== null) {
      liabilities = liabilities.plus(bal);
      for (const o of l.ownership) {
        if (view !== "household" && o.owner_id !== view) continue;
        byOwner[o.owner_id] = D(byOwner[o.owner_id] ?? 0).minus(D(b.balance_ils!).times(o.pct / 100)).toNumber();
      }
    }
  }

  const a = assets.toNumber();
  return {
    date, view,
    assets: a,
    liabilities: liabilities.toNumber(),
    netWorth: assets.minus(liabilities).toNumber(),
    financial: D(a).minus(physical).minus(byCategory.business).minus(byCategory.other).toNumber(),
    liquid: liquid.toNumber(),
    illiquid: D(a).minus(liquid).toNumber(),
    cash: cash.toNumber(),
    immediateCash: immediateCash.toNumber(),
    invested: invested.toNumber(),
    pension: pension.toNumber(),
    physical: physical.toNumber(),
    homeEquity: homeEquity.toNumber(),
    portfolioLiabilities: portLiab.toNumber(),
    byCategory, byLiquidity, byOwner,
    lines, liabilityLines,
    missing: lines.filter((l) => l.status === "missing"),
    stale: lines.filter((l) => l.status === "stale"),
    oldestAsOf: oldest,
  };
}

export interface SeriesPoint {
  date: ISODate;
  netWorth: number;
  assets: number;
  liabilities: number;
  cash: number;
  invested: number;
  pension: number;
  liquid: number;
  illiquid: number;
  byCategory: Record<AccountCategory, number>;
  byOwner: Record<ID, number>;
  incomplete: boolean;
}

/** Earliest date with any recorded value — history starts here, nothing is invented before it. */
export function earliestDataDate(data: HouseholdData): ISODate | null {
  let min: ISODate | null = null;
  for (const s of data.snapshots) if (!min || s.valuation_date < min) min = s.valuation_date;
  for (const s of data.liability_balances) if (!min || s.balance_date < min) min = s.balance_date;
  return min;
}

export function netWorthSeries(data: HouseholdData, index: SnapshotIndex, dates: ISODate[], view: OwnerView): SeriesPoint[] {
  const first = earliestDataDate(data);
  if (!first) return [];
  return dates
    .filter((d) => d >= first)
    .map((d) => {
      const b = netWorthAt(data, index, d, view);
      return {
        date: d, netWorth: b.netWorth, assets: b.assets, liabilities: b.liabilities, cash: b.cash, invested: b.invested,
        pension: b.pension, liquid: b.liquid, illiquid: b.illiquid, byCategory: b.byCategory, byOwner: b.byOwner,
        incomplete: b.missing.length > 0,
      };
    });
}
