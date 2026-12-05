import type { Account, HouseholdData, ID, ISODate, Month, MonthlyRecord, OwnerView } from "@/lib/domain/types";
import { RETURN_BEARING, REVALUED } from "@/lib/domain/meta";
import { monthEnd, monthOpening } from "@/lib/utils/dates";
import { D, money, ratio, sum } from "./money";
import { accountFlows, allFlows, bookedContributions, netFlow } from "./flows";
import { netWorthAt } from "./networth";
import { accountValueAt, shareOf, type SnapshotIndex } from "./valuation";

export interface AccountMonthLine {
  account: Account;
  start: number | null;
  end: number | null;
  change: number | null;
  netFlow: number;
  /** For return-bearing accounts: investment gain; for physical: revaluation; for cash: null. */
  gain: number | null;
  kind: "return" | "revaluation" | "cash";
  missing: boolean;
}

export interface MonthReconciliation {
  month: Month;
  view: OwnerView;
  from: ISODate;
  to: ISODate;
  startNW: number;
  endNW: number;
  change: number;
  /** income − expenses (or override), from the monthly record. null = not reported. */
  savings: number | null;
  income: number | null;
  expenses: number | null;
  passiveIncome: number | null;
  savingsRate: number | null;
  contributions: { employee: number; employer: number; severance: number; total: number };
  investmentGain: number;
  revaluation: number;
  /** FX effect on foreign-currency cash accounts (bank/cash/savings). Return-bearing accounts include FX in their gain. */
  fxEffect: number;
  gifts: number;
  oneOff: number;
  /** ΔNW − all identified factors. Shown as-is, never re-labelled as return. */
  unexplained: number | null;
  lines: AccountMonthLine[];
  missingAccounts: string[];
  status: "open" | "closed" | "none";
  hasRecord: boolean;
}

function recordSavings(r: MonthlyRecord): number | null {
  if (r.savings_override !== null && r.savings_override !== undefined) return r.savings_override;
  if (r.net_income === null && r.expenses === null && r.other_income === null && r.passive_income === null) return null;
  return D(r.net_income ?? 0).plus(r.other_income ?? 0).plus(r.passive_income ?? 0).minus(r.expenses ?? 0).toNumber();
}

/**
 * Records that apply to a view. Household view: all records. Personal view:
 * the owner's records + an equal split of household-level records.
 */
function recordsFor(data: HouseholdData, month: Month, view: OwnerView): { rec: MonthlyRecord; weight: number }[] {
  const recs = data.monthly_records.filter((r) => r.month === month);
  if (view === "household") return recs.map((rec) => ({ rec, weight: 1 }));
  const n = Math.max(1, data.owners.length);
  return recs
    .filter((r) => r.owner_id === view || r.owner_id === null)
    .map((rec) => ({ rec, weight: rec.owner_id === null ? 1 / n : 1 }));
}

export function monthlyReconciliation(data: HouseholdData, index: SnapshotIndex, month: Month, view: OwnerView, today?: ISODate): MonthReconciliation {
  const from = monthOpening(month);
  let to = monthEnd(month);
  if (today && to > today) to = today;
  const flows = allFlows(data);
  const startB = netWorthAt(data, index, from, view);
  const endB = netWorthAt(data, index, to, view);

  const lines: AccountMonthLine[] = [];
  let gain = D(0), reval = D(0), fxEff = D(0);
  const missing: string[] = [];
  for (const a of data.accounts) {
    if (!a.include_in_net_worth) continue;
    const share = shareOf(a.ownership, view);
    if (!share) continue;
    const s = accountValueAt(a, from, index, data.settings.alerts.stale_days);
    const e = accountValueAt(a, to, index, data.settings.alerts.stale_days);
    if (s.status === "not_open" && (e.status === "not_open")) continue;
    const start = s.value_ils === null ? null : money(D(s.value_ils).times(share));
    const end = e.value_ils === null ? null : money(D(e.value_ils).times(share));
    const nf = money(D(netFlow(accountFlows(flows, a.id, from, to))).times(share));
    const kind: AccountMonthLine["kind"] = RETURN_BEARING.includes(a.category) ? "return" : REVALUED.includes(a.category) ? "revaluation" : "cash";
    const isMissing = start === null || end === null;
    if (isMissing) missing.push(a.name);
    const change = isMissing ? null : D(end!).minus(start!).toNumber();
    const g = isMissing || kind === "cash" ? null : D(change!).minus(nf).toNumber();
    if (g !== null) { if (kind === "return") gain = gain.plus(g); else reval = reval.plus(g); }
    if (kind === "cash" && !isMissing && a.currency !== "ILS" && s.snapshot && e.snapshot) {
      fxEff = fxEff.plus(D(s.snapshot.value_original).times(D(e.snapshot.fx_rate).minus(s.snapshot.fx_rate)).times(share));
    }
    lines.push({ account: a, start, end, change, netFlow: nf, gain: g, kind, missing: isMissing });
  }

  // pension contributions (actual), attributed by account ownership
  const accById = new Map<ID, Account>(data.accounts.map((a) => [a.id, a]));
  const contrib = { employee: D(0), employer: D(0), severance: D(0) };
  for (const c of bookedContributions(data.pension_contributions)) {
    if (c.month !== month) continue;
    const acc = accById.get(c.account_id);
    if (!acc || !acc.include_in_net_worth) continue;
    const share = shareOf(acc.ownership, view);
    contrib.employee = contrib.employee.plus(D(c.employee).times(share));
    contrib.employer = contrib.employer.plus(D(c.employer).times(share));
    contrib.severance = contrib.severance.plus(D(c.severance).times(share));
  }
  const contributions = {
    employee: contrib.employee.toNumber(), employer: contrib.employer.toNumber(), severance: contrib.severance.toNumber(),
    total: contrib.employee.plus(contrib.employer).plus(contrib.severance).toNumber(),
  };

  const recs = recordsFor(data, month, view);
  const savingsParts = recs.map(({ rec, weight }) => { const s = recordSavings(rec); return s === null ? null : s * weight; });
  const savings = savingsParts.some((s) => s !== null) ? sum(savingsParts) : null;
  const incomeParts = recs.map(({ rec, weight }) => (rec.net_income ?? 0) * weight + (rec.other_income ?? 0) * weight + (rec.passive_income ?? 0) * weight);
  const income = recs.length ? sum(incomeParts) : null;
  const expenses = recs.length ? sum(recs.map(({ rec, weight }) => (rec.expenses ?? 0) * weight)) : null;
  const passive = recs.length ? sum(recs.map(({ rec, weight }) => (rec.passive_income ?? 0) * weight)) : null;
  const gifts = sum(recs.map(({ rec, weight }) => ((rec.gifts ?? 0) + (rec.other_external ?? 0)) * weight));
  const oneOff = sum(recs.map(({ rec, weight }) => (rec.one_off ?? 0) * weight));

  const change = D(endB.netWorth).minus(startB.netWorth).toNumber();
  const explained = D(savings ?? 0).plus(contributions.total).plus(gain).plus(reval).plus(fxEff).plus(gifts).plus(oneOff);
  const unexplained = savings === null && recs.length === 0 ? null : D(change).minus(explained).toNumber();
  const status = recs.length === 0 ? "none" : recs.every((r) => r.rec.status === "closed") ? "closed" : "open";

  return {
    month, view, from, to,
    startNW: startB.netWorth, endNW: endB.netWorth, change,
    savings, income, expenses, passiveIncome: passive,
    savingsRate: savings !== null && income ? ratio(savings, income) : null,
    contributions, investmentGain: gain.toNumber(), revaluation: reval.toNumber(), fxEffect: fxEff.toNumber(), gifts, oneOff,
    unexplained, lines, missingAccounts: missing, status, hasRecord: recs.length > 0,
  };
}

/** Waterfall steps from opening to closing net worth. */
export function waterfallSteps(r: MonthReconciliation) {
  return [
    { key: "start", label: "הון בתחילת החודש", value: r.startNW, kind: "total" as const },
    { key: "savings", label: "חיסכון מההכנסה", value: r.savings ?? 0, kind: "delta" as const },
    { key: "contrib", label: "הפרשות סוציאליות", value: r.contributions.total, kind: "delta" as const },
    { key: "gain", label: "רווח/הפסד מהשקעות", value: r.investmentGain, kind: "delta" as const },
    { key: "reval", label: "שערוך נכסים", value: r.revaluation, kind: "delta" as const },
    { key: "fx", label: "שינויי שער מטבע", value: r.fxEffect, kind: "delta" as const },
    { key: "gifts", label: "מתנות ותזרימים חיצוניים", value: r.gifts + r.oneOff, kind: "delta" as const },
    { key: "unexplained", label: "פער לא מוסבר", value: r.unexplained ?? 0, kind: "delta" as const },
    { key: "end", label: "הון בסוף החודש", value: r.endNW, kind: "total" as const },
  ];
}
