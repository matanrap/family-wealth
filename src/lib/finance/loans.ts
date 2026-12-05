import type { AmortizationMethod, Liability } from "@/lib/domain/types";
import { D, money } from "./money";

export const DEFAULT_PRIME_SPREAD = 1.5;

/** Prime = Bank of Israel rate + spread (default 1.5 percentage points). */
export function primeRate(boiRate: number, spread = DEFAULT_PRIME_SPREAD): number {
  return D(boiRate).plus(spread).toNumber();
}

/** Annual nominal rate (%) of a liability given the current BOI rate. null = unknown. */
export function effectiveRate(l: Pick<Liability, "rate_type" | "fixed_rate" | "prime_spread">, boiRate: number | null, primeSpread = DEFAULT_PRIME_SPREAD, shockPP = 0): number | null {
  switch (l.rate_type) {
    case "none": return 0;
    case "fixed":
    case "custom": return l.fixed_rate === null ? null : l.fixed_rate;
    case "prime":
      if (boiRate === null) return null;
      return Math.max(0, D(primeRate(boiRate + shockPP, primeSpread)).plus(l.prime_spread ?? 0).toNumber());
  }
}

export interface ScheduleRow {
  n: number;
  payment: number;
  principal: number;
  interest: number;
  balance: number;
}

/** Monthly payment of a Spitzer (annuity) loan. */
export function spitzerPayment(principal: number, annualRatePct: number, months: number): number {
  if (months <= 0) return 0;
  const r = annualRatePct / 100 / 12;
  if (r === 0) return principal / months;
  return (principal * r) / (1 - Math.pow(1 + r, -months));
}

/** Amortization schedule from the current balance forward (past payments are never touched). */
export function amortizationSchedule(balance: number, annualRatePct: number, months: number, method: AmortizationMethod = "spitzer", extraMonthly = 0): ScheduleRow[] {
  const rows: ScheduleRow[] = [];
  const r = annualRatePct / 100 / 12;
  let bal = balance;
  const pmt = method === "spitzer" ? spitzerPayment(balance, annualRatePct, months) : 0;
  const eqPrincipal = method === "equal_principal" ? balance / Math.max(1, months) : 0;
  for (let n = 1; n <= months && bal > 0.005; n++) {
    const interest = bal * r;
    let principal: number;
    if (method === "spitzer") principal = pmt - interest;
    else if (method === "equal_principal") principal = eqPrincipal;
    else principal = n === months ? bal : 0;
    principal = Math.min(bal, principal + extraMonthly);
    bal = bal - principal;
    rows.push({ n, payment: money(principal + interest), principal: money(principal), interest: money(interest), balance: money(Math.max(0, bal)) });
  }
  return rows;
}

export function scheduleTotals(rows: ScheduleRow[]) {
  return {
    months: rows.length,
    totalInterest: money(rows.reduce((a, r) => a + r.interest, 0)),
    totalPaid: money(rows.reduce((a, r) => a + r.payment, 0)),
    firstPayment: rows[0]?.payment ?? 0,
  };
}

/** Early repayment: lump sum now, keeping the term (lower payment) or the payment (shorter term). */
export function earlyRepayment(balance: number, annualRatePct: number, months: number, lump: number, keep: "term" | "payment") {
  const base = amortizationSchedule(balance, annualRatePct, months);
  const newBal = Math.max(0, balance - lump);
  let after: ScheduleRow[];
  if (keep === "term") after = amortizationSchedule(newBal, annualRatePct, months);
  else {
    const pmt = spitzerPayment(balance, annualRatePct, months);
    after = [];
    const r = annualRatePct / 100 / 12;
    let bal = newBal;
    for (let n = 1; bal > 0.005 && n <= months; n++) {
      const interest = bal * r;
      const principal = Math.min(bal, pmt - interest);
      bal -= principal;
      after.push({ n, payment: money(principal + interest), principal: money(principal), interest: money(interest), balance: money(Math.max(0, bal)) });
    }
  }
  const b = scheduleTotals(base), a = scheduleTotals(after);
  return { base: b, after: a, interestSaved: money(b.totalInterest - a.totalInterest), monthsSaved: b.months - a.months, schedule: after };
}

export function remainingMonths(endDate: string | null, today: string): number | null {
  if (!endDate) return null;
  const [y1, m1] = today.split("-").map(Number);
  const [y2, m2] = endDate.split("-").map(Number);
  return Math.max(0, (y2 - y1) * 12 + (m2 - m1));
}
