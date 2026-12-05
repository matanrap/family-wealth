import type { Account, HouseholdData, Liability, LiabilityBalance, PensionContribution, Transaction, ValuationSnapshot } from "@/lib/domain/types";
import { SCHEMA_VERSION } from "@/lib/domain/types";

let n = 0;
const id = (p: string) => `${p}-${++n}`;

export const OWNERS = { matan: "o-matan", liron: "o-liron" };

export function emptyData(): HouseholdData {
  return {
    schema_version: SCHEMA_VERSION,
    household: { id: "h1", name: "test", base_currency: "ILS", created_at: "2025-01-01T00:00:00Z" },
    owners: [
      { id: OWNERS.matan, household_id: "h1", display_name: "מתן", color: "#3B82F6", user_id: null, birth_year: 1992, retirement_age: 67, sort_order: 0 },
      { id: OWNERS.liron, household_id: "h1", display_name: "לירון", color: "#F472B6", user_id: null, birth_year: 1993, retirement_age: 67, sort_order: 1 },
    ],
    accounts: [], snapshots: [], transactions: [], liabilities: [], liability_balances: [], securities: [], holdings: [], cash_balances: [],
    prices: [], price_history: [], fx_rates: [], interest_rates: [], monthly_records: [], pension_details: [], pension_contributions: [],
    goals: [], goal_allocations: [], scenarios: [], audit: [], salary_profiles: [], recurring_rules: [],
    settings: {
      household_id: "h1", theme: "dark", reduced_motion: "system", fx_source: "boi", prime_spread: 1.5, monthly_expenses_estimate: null, inflation_pct: 2.5,
      alerts: { stale_days: 45, large_change_pct: 10, cash_drift_pct: 5, backup_days: 30, liquidity_soon_days: 60 }, watchlist: [], market_tickers: [], last_backup_at: null,
    },
  };
}

export function account(p: Partial<Account> & Pick<Account, "name" | "category">): Account {
  return {
    id: id("acc"), household_id: "h1", subtype: null, institution: null, currency: "ILS",
    ownership: [{ owner_id: OWNERS.matan, pct: 50 }, { owner_id: OWNERS.liron, pct: 50 }],
    liquidity: "immediate", liquidity_date: null, opened_at: null, closed_at: null, status: "active",
    include_in_net_worth: true, include_in_liquid: true, include_in_home_equity: false, planned_monthly_deposit: null,
    includes_severance: false, portfolio_mode: p.category === "portfolio" ? "simple" : null, cash_target_pct: null, holding_pct: 100,
    color: null, icon: null, notes: null, sort_order: 0, created_at: "2025-01-01T00:00:00Z", ...p,
  };
}

export function snap(account_id: string, valuation_date: string, value_ils: number, extra: Partial<ValuationSnapshot> = {}): ValuationSnapshot {
  return {
    id: id("s"), household_id: "h1", account_id, valuation_date, entered_at: `${valuation_date}T12:00:00Z`, currency: "ILS",
    value_original: value_ils, fx_rate: 1, fx_source: "base", value_ils, cash_ils: null, invested_ils: null, liabilities_ils: null,
    cash_breakdown: null, source: "manual", update_type: "regular", supersedes_id: null, notes: null, ...extra,
  };
}

export function tx(p: Partial<Transaction> & Pick<Transaction, "type" | "date" | "amount">): Transaction {
  return {
    id: id("t"), household_id: "h1", currency: "ILS", fx_rate: 1, amount_ils: p.amount, account_id: null, source_account_id: null,
    target_account_id: null, liability_id: null, security_id: null, quantity: null, price: null, fee: null, interest_part: null,
    to_currency: null, to_amount: null, notes: null, created_at: `${p.date}T12:00:00Z`, ...p,
  };
}

export function liability(p: Partial<Liability> & Pick<Liability, "name">): Liability {
  return {
    id: id("l"), household_id: "h1", type: "bank_loan", lender: null, ownership: [{ owner_id: OWNERS.matan, pct: 50 }, { owner_id: OWNERS.liron, pct: 50 }],
    currency: "ILS", original_amount: 0, start_date: null, end_date: null, rate_type: "fixed", fixed_rate: 5, prime_spread: null,
    indexation: "none", amortization: "spitzer", monthly_payment: null, status: "active", include_in_net_worth: true, notes: null,
    created_at: "2025-01-01T00:00:00Z", ...p,
  };
}

export function lbal(liability_id: string, balance_date: string, balance: number): LiabilityBalance {
  return { id: id("lb"), household_id: "h1", liability_id, balance_date, entered_at: `${balance_date}T12:00:00Z`, balance, fx_rate: 1, balance_ils: balance, source: "manual", supersedes_id: null, notes: null };
}

export function contrib(account_id: string, month: string, employee: number, employer: number, severance: number): PensionContribution {
  return { id: id("pc"), household_id: "h1", account_id, month, salary: null, employee, employer, severance, kind: "actual", notes: null };
}
