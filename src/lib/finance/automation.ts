import type { Account, HouseholdData, ID, ISODate, Month, PensionContribution, PensionDetails, RecurringRule, SalaryProfile, Transaction, ValuationSnapshot } from "@/lib/domain/types";
import { addMonthToMonth, monthOf, monthsRange } from "@/lib/utils/dates";

/**
 * Automatic deposits (pure, no I/O). Shared by demo mode and the cloud client.
 *
 * - Pension / study fund with `auto_contributions`: each salary month gets an employee /
 *   employer / severance contribution computed from the owner's salary, recorded on the
 *   deposit day (default the 10th) of the following month.
 * - Recurring rules (standing orders): every month on `day_of_month` a deposit (or a
 *   transfer from `source_account_id`) is recorded.
 * - When the balance should follow, an ESTIMATED snapshot (source "estimate",
 *   update_type "auto_deposit") = last value + deposit is added, but only if no real
 *   update exists after that date. The next real statement simply replaces it.
 *
 * Every generated row has a deterministic id, so running this twice (two tabs,
 * reloads) never creates duplicates.
 */

const r2 = (n: number) => Math.round(n * 100) / 100;

/** Deterministic UUID-shaped id from a string (cyrb128). Stable across runs and devices. */
export function detUuid(key: string): string {
  let h1 = 1779033703, h2 = 3144134277, h3 = 1013904242, h4 = 2773480762;
  for (let i = 0; i < key.length; i++) {
    const k = key.charCodeAt(i);
    h1 = h2 ^ Math.imul(h1 ^ k, 597399067);
    h2 = h3 ^ Math.imul(h2 ^ k, 2869860233);
    h3 = h4 ^ Math.imul(h3 ^ k, 951274213);
    h4 = h1 ^ Math.imul(h4 ^ k, 2716044179);
  }
  h1 = Math.imul(h3 ^ (h1 >>> 18), 597399067); h2 = Math.imul(h4 ^ (h2 >>> 22), 2869860233);
  h3 = Math.imul(h1 ^ (h3 >>> 17), 951274213); h4 = Math.imul(h2 ^ (h4 >>> 19), 2716044179);
  const hex = [h1 ^ h2 ^ h3 ^ h4, h2 ^ h1, h3 ^ h1, h4 ^ h1].map((x) => (x >>> 0).toString(16).padStart(8, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-5${hex.slice(13, 16)}-${((parseInt(hex[16], 16) & 0x3) | 0x8).toString(16)}${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

/** Gross monthly salary in effect for `month` (latest profile with effective_from ≤ month). */
export function currentSalary(profiles: SalaryProfile[], ownerId: ID, month: Month): number | null {
  let best: SalaryProfile | null = null;
  for (const p of profiles) if (p.owner_id === ownerId && p.effective_from <= month && (!best || p.effective_from > best.effective_from)) best = p;
  return best ? Number(best.gross_monthly) : null;
}

/** Contribution amounts for a salary, capped by `insured_salary` when set (e.g. study-fund ceiling). */
export function contributionFor(d: Pick<PensionDetails, "employee_pct" | "employer_pct" | "severance_pct" | "insured_salary">, salary: number) {
  const base = d.insured_salary && d.insured_salary > 0 ? Math.min(salary, d.insured_salary) : salary;
  return { base, employee: r2((base * (d.employee_pct ?? 0)) / 100), employer: r2((base * (d.employer_pct ?? 0)) / 100), severance: r2((base * (d.severance_pct ?? 0)) / 100) };
}

/** Salary month `m` is deposited on `day` of the following month (Israeli payroll practice; default the 10th). */
export function depositDate(m: Month, day: number | null | undefined): ISODate {
  const dd = Math.min(28, Math.max(1, Number(day) || 10));
  return `${addMonthToMonth(m, 1)}-${String(dd).padStart(2, "0")}`;
}

export interface AutomationPlan {
  contributions: PensionContribution[];
  snapshots: ValuationSnapshot[];
  transactions: Transaction[];
}

export function planAutomation(data: HouseholdData, today: ISODate): AutomationPlan {
  const plan: AutomationPlan = { contributions: [], snapshots: [], transactions: [] };
  const now = `${today}T00:00:00.000Z`;
  const accounts = new Map(data.accounts.map((a) => [a.id, a]));
  const superseded = new Set(data.snapshots.map((s) => s.supersedes_id).filter(Boolean) as string[]);
  const snaps = data.snapshots.filter((s) => !superseded.has(s.id));
  const existingSnapIds = new Set(data.snapshots.map((s) => s.id));
  const existingTxIds = new Set(data.transactions.map((t) => t.id));
  const thisMonth = monthOf(today);

  /** Last snapshot ≤ date among existing + planned rows. */
  const lastAt = (accountId: string, date: ISODate) => {
    let best: ValuationSnapshot | null = null;
    for (const s of [...snaps, ...plan.snapshots]) {
      if (s.account_id !== accountId || s.valuation_date > date) continue;
      if (!best || s.valuation_date > best.valuation_date || (s.valuation_date === best.valuation_date && s.entered_at > best.entered_at)) best = s;
    }
    return best;
  };
  const hasRealAfter = (accountId: string, date: ISODate) => snaps.some((s) => s.account_id === accountId && s.valuation_date >= date && s.update_type !== "auto_deposit");
  const canEstimate = (a: Account | undefined): a is Account => !!a && a.status === "active" && a.currency === "ILS" && a.portfolio_mode !== "advanced";

  /** Adds `amount` (ILS, may be negative) to the account's estimated balance on `date`. */
  const bump = (a: Account, date: ISODate, amount: number, key: string, note: string) => {
    const id = detUuid(`snap:${key}:${a.id}`);
    if (existingSnapIds.has(id) || hasRealAfter(a.id, date)) return;
    const prev = lastAt(a.id, date);
    if (!prev) return; // never invent a balance for an account with no history
    plan.snapshots.push({
      id, household_id: a.household_id, account_id: a.id, valuation_date: date, entered_at: now, currency: "ILS",
      value_original: r2(prev.value_original + amount), gross_value_original: null, fx_rate: 1, fx_source: "base", value_ils: r2(prev.value_ils + amount),
      cash_ils: prev.cash_ils === null ? null : r2(prev.cash_ils + amount), invested_ils: prev.invested_ils, liabilities_ils: prev.liabilities_ils,
      cash_breakdown: null, source: "estimate", update_type: "auto_deposit", supersedes_id: null, notes: note,
    });
  };

  // 1) Pension / study-fund contributions from salary
  for (const d of data.pension_details) {
    const a = accounts.get(d.account_id);
    if (!d.auto_contributions || !d.owner_id || !d.auto_start_month || !a || a.status !== "active") continue;
    for (const m of monthsRange(d.auto_start_month, thisMonth)) {
      const date = depositDate(m, d.auto_deposit_day);
      if (date > today) break;
      if (data.pension_contributions.some((c) => c.account_id === a.id && c.month === m && (c.kind === "actual" || c.kind === "auto"))) continue;
      const salary = currentSalary(data.salary_profiles, d.owner_id, m);
      if (salary === null || salary <= 0) continue;
      const c = contributionFor(d, salary);
      const total = r2(c.employee + c.employer + c.severance);
      if (total <= 0) continue;
      plan.contributions.push({ id: detUuid(`pc:${a.id}:${m}`), household_id: a.household_id, account_id: a.id, month: m, salary: c.base, employee: c.employee, employer: c.employer, severance: c.severance, kind: "auto", notes: "הפקדה אוטומטית לפי שכר" });
      if (canEstimate(a)) bump(a, date, total, `pc:${m}`, `הערכה: הפקדה אוטומטית ${m}`);
    }
  }

  // 2) Recurring deposits / standing orders
  for (const rule of data.recurring_rules as RecurringRule[]) {
    const a = accounts.get(rule.account_id);
    if (!rule.active || !a || a.status !== "active") continue;
    const last = rule.end_month && rule.end_month < thisMonth ? rule.end_month : thisMonth;
    for (const m of monthsRange(rule.start_month, last)) {
      const date = `${m}-${String(rule.day_of_month).padStart(2, "0")}` as ISODate;
      if (date > today) break;
      const id = detUuid(`rr:${rule.id}:${m}`);
      if (existingTxIds.has(id)) continue;
      const src = rule.source_account_id ? accounts.get(rule.source_account_id) : undefined;
      plan.transactions.push({
        id, household_id: rule.household_id, date, type: src ? "transfer" : "deposit", amount: rule.amount, currency: "ILS", fx_rate: 1, amount_ils: rule.amount,
        account_id: a.id, source_account_id: src?.id ?? null, target_account_id: a.id, liability_id: null, security_id: null, quantity: null, price: null, fee: null,
        interest_part: null, to_currency: null, to_amount: null, notes: `הוראת קבע: ${rule.name}`, created_at: now, recurring_rule_id: rule.id,
      });
      if (rule.update_balance) {
        if (canEstimate(a)) bump(a, date, rule.amount, `rr:${rule.id}:${m}`, `הערכה: ${rule.name}`);
        if (src && canEstimate(src)) bump(src, date, -rule.amount, `rr:${rule.id}:${m}`, `הערכה: ${rule.name}`);
      }
    }
  }
  return plan;
}

export const planSize = (p: AutomationPlan) => p.contributions.length + p.snapshots.length + p.transactions.length;
