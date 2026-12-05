import type { ForecastParams } from "@/lib/domain/types";

export interface ForecastPoint {
  month: number;
  year: number;
  balance: number;
  principal: number; // initial capital
  contributions: number; // cumulative deposits
  growth: number; // cumulative return net of fees & tax
  fees: number; // cumulative fees
  real: number; // balance in today's money
}

export interface ForecastResult {
  points: ForecastPoint[];
  yearly: ForecastPoint[];
  final: ForecastPoint;
  targetReachedMonth: number | null;
}

export const SCENARIO_PRESETS: Record<"conservative" | "base" | "optimistic", { label: string; return_pct: number; inflation_pct: number; savings_growth_pct: number }> = {
  conservative: { label: "שמרני", return_pct: 3, inflation_pct: 3, savings_growth_pct: 0 },
  base: { label: "בסיס", return_pct: 5.5, inflation_pct: 2.5, savings_growth_pct: 2 },
  optimistic: { label: "אופטימי", return_pct: 8, inflation_pct: 2, savings_growth_pct: 3 },
};

/**
 * Monthly projection. Returns compound monthly at (return − fee); tax is
 * applied to the gain of each month (a simplification of tax on realized
 * gains, stated in the UI). Deposits grow yearly by savings_growth_pct and
 * pension contributions by salary_growth_pct. An estimate, not a promise.
 */
export function project(p: ForecastParams): ForecastResult {
  const months = Math.max(1, Math.round(p.years * 12));
  const rGross = Math.pow(1 + p.return_pct / 100, 1 / 12) - 1;
  const rFee = Math.pow(1 + p.fee_pct / 100, 1 / 12) - 1;
  const infl = Math.pow(1 + p.inflation_pct / 100, 1 / 12) - 1;
  let bal = p.initial, contributions = 0, growth = 0, fees = 0;
  const points: ForecastPoint[] = [{ month: 0, year: 0, balance: bal, principal: p.initial, contributions: 0, growth: 0, fees: 0, real: bal }];
  let target: number | null = p.target_amount && bal >= p.target_amount ? 0 : null;
  for (let m = 1; m <= months; m++) {
    const y = Math.floor((m - 1) / 12);
    const dep = p.monthly_deposit * Math.pow(1 + p.savings_growth_pct / 100, y)
      + (p.employee_monthly + p.employer_monthly) * Math.pow(1 + p.salary_growth_pct / 100, y)
      + (m % 12 === 0 ? p.annual_deposit : 0);
    const gross = bal * rGross;
    const fee = bal * rFee;
    const taxable = Math.max(0, gross - fee);
    const tax = taxable * (p.tax_pct / 100);
    const net = gross - fee - tax;
    bal += net + dep;
    const wd = m % 12 === 0 ? p.withdrawals.filter((w) => w.year === m / 12).reduce((a, w) => a + w.amount, 0) : 0;
    bal -= wd;
    contributions += dep - wd;
    growth += net;
    fees += fee;
    if (target === null && p.target_amount && bal >= p.target_amount) target = m;
    points.push({ month: m, year: m / 12, balance: bal, principal: p.initial, contributions, growth, fees, real: bal / Math.pow(1 + infl, m) });
  }
  return { points, yearly: points.filter((pt) => pt.month % 12 === 0), final: points[points.length - 1], targetReachedMonth: target };
}

/** Months to reach `target` from `start` with monthly saving and annual return; null if > 100 years. */
export function monthsToTarget(start: number, monthly: number, returnPct: number, target: number): number | null {
  if (start >= target) return 0;
  const r = Math.pow(1 + returnPct / 100, 1 / 12) - 1;
  let bal = start;
  for (let m = 1; m <= 1200; m++) {
    bal = bal * (1 + r) + monthly;
    if (bal >= target) return m;
  }
  return null;
}

/** Monthly deposit needed to reach `target` in `months`. */
export function requiredMonthly(start: number, target: number, months: number, returnPct: number): number {
  if (months <= 0) return Math.max(0, target - start);
  const r = Math.pow(1 + returnPct / 100, 1 / 12) - 1;
  const fvStart = start * Math.pow(1 + r, months);
  if (fvStart >= target) return 0;
  if (r === 0) return (target - start) / months;
  return ((target - fvStart) * r) / (Math.pow(1 + r, months) - 1);
}
