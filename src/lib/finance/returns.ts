import type { Account, ISODate, Transaction } from "@/lib/domain/types";
import { addDays, daysBetween, monthEnd, monthOf, monthsRange } from "@/lib/utils/dates";
import { D } from "./money";
import { accountFlows, netFlow, type DatedFlow } from "./flows";
import { accountValueAt, type SnapshotIndex } from "./valuation";

export type ReturnMethod = "modified_dietz" | "twr" | "xirr" | "simple";

export const METHOD_LABEL: Record<ReturnMethod, string> = {
  modified_dietz: "Modified Dietz",
  twr: "TWR – משוקלל זמן",
  xirr: "XIRR – משוקלל כסף",
  simple: "שינוי פשוט",
};

/** Result type that never invents a number: value is null with a reason when it cannot be computed. */
export interface ReturnResult {
  value: number | null; // fraction (0.05 = 5%)
  method: ReturnMethod;
  reason?: string;
}

/**
 * Modified Dietz: gain / (start + Σ wᵢ·Fᵢ), wᵢ = share of the period the
 * flow was invested. Correct for a single period with flows.
 */
export function modifiedDietz(start: number, end: number, flows: DatedFlow[], from: ISODate, to: ISODate): ReturnResult {
  const T = daysBetween(from, to);
  if (T <= 0) return { value: null, method: "modified_dietz", reason: "תקופה ריקה" };
  const F = netFlow(flows);
  const gain = D(end).minus(start).minus(F);
  let weighted = D(start);
  for (const f of flows) weighted = weighted.plus(D(f.amount).times((T - daysBetween(from, f.date)) / T));
  if (weighted.lte(0)) return { value: null, method: "modified_dietz", reason: "בסיס השקעה אפסי או שלילי" };
  return { value: gain.div(weighted).toNumber(), method: "modified_dietz" };
}

/** Chains sub-period returns: Π(1+rᵢ) − 1. */
export function chainReturns(rs: number[]): number {
  return rs.reduce((acc, r) => acc.times(D(1).plus(r)), D(1)).minus(1).toNumber();
}

/** Annualizes a cumulative return over `days`. Not meaningful under ~1 year: returns null. */
export function annualize(cum: number, days: number): number | null {
  if (days < 365) return null;
  return Math.pow(1 + cum, 365 / days) - 1;
}

/**
 * XIRR — money-weighted return. Cash flows are from the investor's view:
 * deposits negative, withdrawals and the final value positive.
 */
export function xirr(cashflows: { date: ISODate; amount: number }[]): ReturnResult {
  if (cashflows.length < 2) return { value: null, method: "xirr", reason: "אין מספיק תזרימים" };
  const hasPos = cashflows.some((c) => c.amount > 0), hasNeg = cashflows.some((c) => c.amount < 0);
  if (!hasPos || !hasNeg) return { value: null, method: "xirr", reason: "נדרשים תזרימים חיוביים ושליליים" };
  const t0 = cashflows[0].date;
  const yrs = cashflows.map((c) => daysBetween(t0, c.date) / 365);
  if (yrs[yrs.length - 1] < 30 / 365) return { value: null, method: "xirr", reason: "תקופה קצרה מדי" };
  const npv = (r: number) => cashflows.reduce((s, c, i) => s + c.amount / Math.pow(1 + r, yrs[i]), 0);
  const dnpv = (r: number) => cashflows.reduce((s, c, i) => s - (yrs[i] * c.amount) / Math.pow(1 + r, yrs[i] + 1), 0);
  let r = 0.1;
  for (let i = 0; i < 100; i++) {
    const f = npv(r), df = dnpv(r);
    if (!isFinite(f) || !isFinite(df) || df === 0) break;
    const next = r - f / df;
    if (next <= -0.9999) break;
    if (Math.abs(next - r) < 1e-10) return { value: next, method: "xirr" };
    r = next;
  }
  // bisection fallback
  let lo = -0.9999, hi = 10;
  let flo = npv(lo), fhi = npv(hi);
  if (flo * fhi > 0) return { value: null, method: "xirr", reason: "לא נמצא פתרון יציב" };
  for (let i = 0; i < 300; i++) {
    const mid = (lo + hi) / 2, fm = npv(mid);
    if (Math.abs(fm) < 1e-8) return { value: mid, method: "xirr" };
    if (flo * fm < 0) { hi = mid; fhi = fm; } else { lo = mid; flo = fm; }
  }
  return { value: (lo + hi) / 2, method: "xirr" };
}

export interface PeriodPerformance {
  start: number | null;
  end: number | null;
  flows: DatedFlow[];
  netFlow: number;
  deposits: number;
  withdrawals: number;
  /** end − start − net external flows. Not a return when flows are unknown — see `quality`. */
  gain: number | null;
  md: ReturnResult;
  quality: "ok" | "missing_start" | "missing_end" | "stale";
}

/** Gain and Modified-Dietz return of one account over (from, to]. */
export function periodPerformance(account: Account, from: ISODate, to: ISODate, index: SnapshotIndex, flows: Transaction[], staleDays = 45): PeriodPerformance {
  const s = accountValueAt(account, from, index, staleDays);
  const e = accountValueAt(account, to, index, staleDays);
  const fl = accountFlows(flows, account.id, from, to);
  const nf = netFlow(fl);
  const deposits = fl.filter((f) => f.amount > 0).reduce((a, f) => a + f.amount, 0);
  const withdrawals = -fl.filter((f) => f.amount < 0).reduce((a, f) => a + f.amount, 0);
  const start = s.value_ils, end = e.value_ils;
  if (start === null) return { start, end, flows: fl, netFlow: nf, deposits, withdrawals, gain: null, md: { value: null, method: "modified_dietz", reason: "חסר שווי בתחילת התקופה" }, quality: "missing_start" };
  if (end === null) return { start, end, flows: fl, netFlow: nf, deposits, withdrawals, gain: null, md: { value: null, method: "modified_dietz", reason: "חסר שווי בסוף התקופה" }, quality: "missing_end" };
  const gain = D(end).minus(start).minus(nf).toNumber();
  const md = modifiedDietz(start, end, fl, from, to);
  return { start, end, flows: fl, netFlow: nf, deposits, withdrawals, gain, md, quality: s.status === "stale" || e.status === "stale" ? "stale" : "ok" };
}

/**
 * TWR by chaining monthly Modified-Dietz returns. Requires a valuation in
 * every month of the window (no stale carry-forward); otherwise returns
 * "cannot compute" rather than a misleading number.
 */
export function twrMonthly(account: Account, from: ISODate, to: ISODate, index: SnapshotIndex, flows: Transaction[]): ReturnResult & { months: { month: string; r: number }[] } {
  const snaps = index.byAccount.get(account.id) ?? [];
  const months = monthsRange(monthOf(addDays(from, 1)), monthOf(to));
  const out: { month: string; r: number }[] = [];
  let prevDate = from;
  for (const m of months) {
    const endD = monthEnd(m) < to ? monthEnd(m) : to;
    const hasPoint = snaps.some((s) => monthOf(s.valuation_date) === m);
    if (!hasPoint) return { value: null, method: "twr", reason: `חסר עדכון שווי בחודש ${m}`, months: out };
    const p = periodPerformance(account, prevDate, endD, index, flows, 40);
    if (p.md.value === null) return { value: null, method: "twr", reason: p.md.reason, months: out };
    out.push({ month: m, r: p.md.value });
    prevDate = endD;
  }
  if (!out.length) return { value: null, method: "twr", reason: "אין מספיק נתונים", months: out };
  return { value: chainReturns(out.map((o) => o.r)), method: "twr", months: out };
}

/** XIRR for an account over (from, to]: start value as a deposit at `from`, end value as a withdrawal. */
export function accountXirr(account: Account, from: ISODate, to: ISODate, index: SnapshotIndex, flows: Transaction[]): ReturnResult {
  const p = periodPerformance(account, from, to, index, flows);
  if (p.start === null || p.end === null) return { value: null, method: "xirr", reason: "חסרים נתוני שווי" };
  const cfs = [{ date: from, amount: -p.start }, ...p.flows.map((f) => ({ date: f.date, amount: -f.amount })), { date: to, amount: p.end }]
    .filter((c) => c.amount !== 0);
  return xirr(cfs);
}

/** Real (inflation-adjusted) return: (1+n)/(1+i) − 1. */
export function realReturn(nominal: number, inflation: number): number {
  return (1 + nominal) / (1 + inflation) - 1;
}
