/**
 * FAMILY WEALTH — domain model.
 * Field names are snake_case and map 1:1 to the PostgreSQL schema
 * (supabase/migrations), so the Supabase repository needs no mapper layer.
 * All dates are ISO strings: dates "YYYY-MM-DD", timestamps full ISO-8601.
 */

export const SCHEMA_VERSION = 2;

export type ID = string;
export type ISODate = string; // YYYY-MM-DD
export type ISOTime = string; // ISO-8601 timestamp
export type Month = string; // YYYY-MM
export type CurrencyCode = string; // ISO 4217 (ILS, USD, EUR, GBP …)

/** "household" = the whole family; otherwise an owner id. */
export type OwnerView = "household" | ID;

export interface Household {
  id: ID;
  name: string;
  base_currency: CurrencyCode;
  created_at: ISOTime;
}

export interface Owner {
  id: ID;
  household_id: ID;
  display_name: string;
  color: string;
  user_id: ID | null;
  birth_year: number | null;
  retirement_age: number | null;
  sort_order: number;
}

export interface Ownership {
  owner_id: ID;
  /** 0–100. The shares of one account must add up to 100. */
  pct: number;
}

export type AccountCategory =
  | "bank"
  | "cash"
  | "savings"
  | "portfolio"
  | "fund"
  | "pension"
  | "study_fund"
  | "real_estate"
  | "vehicle"
  | "business"
  | "crypto"
  | "other";

export type Liquidity = "immediate" | "days" | "month" | "future_date" | "illiquid" | "pension";

export type PortfolioMode = "simple" | "advanced";

export interface Account {
  id: ID;
  household_id: ID;
  name: string;
  category: AccountCategory;
  subtype: string | null;
  institution: string | null;
  currency: CurrencyCode;
  ownership: Ownership[];
  liquidity: Liquidity;
  liquidity_date: ISODate | null;
  opened_at: ISODate | null;
  closed_at: ISODate | null;
  status: "active" | "closed";
  include_in_net_worth: boolean;
  include_in_liquid: boolean;
  include_in_home_equity: boolean;
  planned_monthly_deposit: number | null;
  /** Pension products: the reported balance already contains the severance component. */
  includes_severance: boolean;
  portfolio_mode: PortfolioMode | null;
  /** Target maximum cash share (0–100) for portfolio alerts. */
  cash_target_pct: number | null;
  /** The household's share of the whole asset (e.g. 33.333 for 1/3 of an apartment). Values are stored for that share. */
  holding_pct: number;
  color: string | null;
  icon: string | null;
  notes: string | null;
  sort_order: number;
  created_at: ISOTime;
}

export type DataSource = "manual" | "auto" | "import" | "computed" | "estimate";
export type UpdateType = "initial" | "regular" | "unchanged" | "correction" | "daily_auto" | "auto_deposit";

export interface CashComponent {
  currency: CurrencyCode;
  amount: number; // in `currency`
  fx_rate: number; // ILS per 1 unit at valuation date
}

/**
 * A point-in-time valuation. Never overwritten: a correction is a new row
 * that names the row it supersedes (supersedes_id).
 */
export interface ValuationSnapshot {
  id: ID;
  household_id: ID;
  account_id: ID;
  valuation_date: ISODate; // the date the value is true for
  entered_at: ISOTime; // when it was typed / fetched
  currency: CurrencyCode;
  value_original: number; // net value in account currency (the household's share)
  /** Full market value of the whole asset when the household holds only part of it (holding_pct < 100). */
  gross_value_original?: number | null;
  fx_rate: number; // ILS per 1 unit of `currency`
  fx_source: "boi" | "twelvedata" | "manual" | "base";
  value_ils: number; // net value in ILS
  /** Portfolio components (ILS). For non-portfolio accounts cash_ils = value_ils when category is bank/cash. */
  cash_ils: number | null;
  invested_ils: number | null;
  liabilities_ils: number | null;
  cash_breakdown: CashComponent[] | null;
  source: DataSource;
  update_type: UpdateType;
  supersedes_id: ID | null;
  notes: string | null;
}

export type TxType =
  | "deposit"
  | "withdrawal"
  | "transfer"
  | "buy"
  | "sell"
  | "dividend"
  | "interest"
  | "fee"
  | "management_fee"
  | "tax"
  | "fx_conversion"
  | "security_transfer_in"
  | "security_transfer_out"
  | "adjustment"
  | "split"
  | "contribution_employee"
  | "contribution_employer"
  | "contribution_severance"
  | "asset_purchase"
  | "asset_sale"
  | "loan_payment";

export interface Transaction {
  id: ID;
  household_id: ID;
  date: ISODate;
  type: TxType;
  /** Always positive; direction comes from type / source / target. */
  amount: number;
  currency: CurrencyCode;
  fx_rate: number;
  amount_ils: number;
  /** Account the transaction belongs to (portfolio for trades, asset for deposits). */
  account_id: ID | null;
  source_account_id: ID | null;
  target_account_id: ID | null;
  liability_id: ID | null;
  security_id: ID | null;
  quantity: number | null;
  price: number | null;
  fee: number | null;
  /** For loan payments: interest part (expense). amount - interest = principal. */
  interest_part: number | null;
  /** For fx_conversion: the currency and amount received. */
  to_currency: CurrencyCode | null;
  to_amount: number | null;
  /** Set when the row was generated by a recurring deposit rule. */
  recurring_rule_id?: ID | null;
  notes: string | null;
  created_at: ISOTime;
}

export type LiabilityType =
  | "bank_loan"
  | "interest_free"
  | "mortgage"
  | "car_loan"
  | "credit"
  | "private"
  | "other";

export type RateType = "fixed" | "prime" | "custom" | "none";
export type AmortizationMethod = "spitzer" | "equal_principal" | "bullet";

export interface Liability {
  id: ID;
  household_id: ID;
  name: string;
  type: LiabilityType;
  lender: string | null;
  ownership: Ownership[];
  currency: CurrencyCode;
  original_amount: number;
  start_date: ISODate | null;
  end_date: ISODate | null;
  rate_type: RateType;
  /** Annual % for fixed/custom. */
  fixed_rate: number | null;
  /** Percentage points added to prime (may be negative). */
  prime_spread: number | null;
  indexation: "none" | "cpi" | "usd";
  amortization: AmortizationMethod;
  monthly_payment: number | null;
  status: "active" | "closed";
  include_in_net_worth: boolean;
  notes: string | null;
  created_at: ISOTime;
}

export interface LiabilityBalance {
  id: ID;
  household_id: ID;
  liability_id: ID;
  balance_date: ISODate;
  entered_at: ISOTime;
  balance: number; // remaining principal in liability currency
  fx_rate: number;
  balance_ils: number;
  source: DataSource;
  supersedes_id: ID | null;
  notes: string | null;
}

export type SecurityType =
  | "stock"
  | "etf"
  | "mutual_fund"
  | "bond"
  | "money_market"
  | "reit"
  | "option"
  | "crypto"
  | "index"
  | "other";

export interface Security {
  id: ID;
  symbol: string;
  name: string;
  exchange: string | null;
  mic_code: string | null;
  isin: string | null;
  local_id: string | null; // TASE security number
  type: SecurityType;
  /** Currency the provider quotes in (e.g. ILA = agorot). */
  quote_currency: CurrencyCode;
  /** Currency the value is held in after unit conversion (ILA → ILS). */
  currency: CurrencyCode;
  /** price_in_currency = provider_price / price_divisor (100 for ILA). */
  price_divisor: number;
  sector: string | null;
  country: string | null;
  region: string | null;
  provider: "twelvedata" | "manual";
}

export interface Holding {
  id: ID;
  household_id: ID;
  portfolio_id: ID;
  security_id: ID;
  quantity: number;
  avg_cost: number; // per unit, security currency
  cost_basis: number; // total, security currency
  realized_pnl: number;
  dividends: number;
  fees: number;
  taxes: number;
  manual_price: number | null;
  manual_price_date: ISODate | null;
  benchmark: string | null;
  notes: string | null;
}

export interface CashBalance {
  id: ID;
  household_id: ID;
  portfolio_id: ID;
  currency: CurrencyCode;
  amount: number;
  unsettled: number;
  updated_at: ISOTime;
}

export type PriceFreshness = "live" | "delayed" | "close" | "stale" | "manual";

export interface MarketPrice {
  security_id: ID;
  price: number; // in security currency (after divisor)
  change: number | null;
  change_pct: number | null;
  previous_close: number | null;
  price_time: ISOTime; // provider timestamp of the price
  fetched_at: ISOTime;
  is_market_open: boolean | null;
  freshness: PriceFreshness;
  source: "twelvedata" | "manual";
}

export interface PricePoint {
  security_id: ID;
  date: ISODate;
  close: number;
  source: string;
}

export interface ExchangeRate {
  currency: CurrencyCode; // ILS per 1 unit of this currency
  rate_date: ISODate;
  rate: number;
  source: "boi" | "twelvedata" | "manual";
  fetched_at: ISOTime;
}

export interface InterestRatePoint {
  date: ISODate;
  rate: number; // Bank of Israel policy rate, %
  source: "boi";
}

export interface MonthlyRecord {
  id: ID;
  household_id: ID;
  month: Month;
  owner_id: ID | null; // null = household level
  net_income: number | null;
  other_income: number | null;
  expenses: number | null;
  /** If set, overrides income − expenses. */
  savings_override: number | null;
  passive_income: number | null;
  gifts: number | null;
  other_external: number | null;
  one_off: number | null;
  notes: string | null;
  status: "open" | "closed";
  closed_at: ISOTime | null;
}

export interface PensionTrack { name: string; pct: number }

export interface SalaryProfile {
  id: ID;
  household_id: ID;
  owner_id: ID;
  gross_monthly: number;
  effective_from: Month;
  notes: string | null;
  created_at: ISOTime;
}

export interface RecurringRule {
  id: ID;
  household_id: ID;
  name: string;
  account_id: ID;
  source_account_id: ID | null;
  amount: number;
  day_of_month: number;
  start_month: Month;
  end_month: Month | null;
  /** Also add the deposit to the account's balance (as an estimated snapshot) until the next real update. */
  update_balance: boolean;
  active: boolean;
  notes: string | null;
  created_at: ISOTime;
}

export interface PensionDetails {
  account_id: ID;
  household_id: ID;
  product_type: "pension" | "managers_insurance" | "provident" | "study_fund" | "investment_provident";
  track: string | null;
  /** Investment tracks and their split, e.g. [{name:"מניות", pct:40}, {name:"כללי", pct:60}]. */
  tracks: PensionTrack[];
  /** Whose salary drives the automatic contributions. */
  owner_id: ID | null;
  auto_contributions: boolean;
  auto_start_month: Month | null;
  /** Day of the FOLLOWING month on which the salary month's deposit lands (default 10). */
  auto_deposit_day: number;
  base_salary: number | null;
  insured_salary: number | null;
  employee_pct: number | null;
  employer_pct: number | null;
  severance_pct: number | null;
  fee_deposit_pct: number | null;
  fee_balance_pct: number | null;
  insurance_cost: number | null;
  expected_return_pct: number | null;
}

export interface PensionContribution {
  id: ID;
  household_id: ID;
  account_id: ID;
  month: Month;
  salary: number | null;
  employee: number;
  employer: number;
  severance: number;
  /** "actual" from the fund statement; "expected" = derived from salary and %. */
  kind: "actual" | "expected" | "auto";
  notes: string | null;
}

export interface Goal {
  id: ID;
  household_id: ID;
  name: string;
  icon: string;
  color: string;
  kind: "reserved" | "net_worth" | "liquid_net_worth";
  target_amount: number;
  target_date: ISODate | null;
  monthly_plan: number | null;
  priority: number;
  owner_id: ID | null;
  status: "active" | "achieved" | "paused";
  achieved_at: ISODate | null;
  notes: string | null;
}

export interface GoalAllocation {
  id: ID;
  household_id: ID;
  goal_id: ID;
  account_id: ID;
  /** Share (0–100) of the account's current value earmarked for the goal. */
  pct: number;
}

export interface ForecastScenario {
  id: ID;
  household_id: ID;
  name: string;
  params: ForecastParams;
}

export interface ForecastParams {
  initial: number;
  monthly_deposit: number;
  annual_deposit: number;
  employee_monthly: number;
  employer_monthly: number;
  salary_growth_pct: number;
  savings_growth_pct: number;
  return_pct: number;
  inflation_pct: number;
  fee_pct: number;
  tax_pct: number;
  years: number;
  withdrawals: { year: number; amount: number }[];
  target_amount: number | null;
}

export interface AlertThresholds {
  stale_days: number;
  large_change_pct: number;
  cash_drift_pct: number;
  backup_days: number;
  liquidity_soon_days: number;
}

export interface Settings {
  household_id: ID;
  theme: "dark" | "light";
  reduced_motion: "system" | "on" | "off";
  fx_source: "boi" | "twelvedata";
  prime_spread: number; // percentage points over BOI rate, default 1.5
  monthly_expenses_estimate: number | null;
  inflation_pct: number;
  alerts: AlertThresholds;
  watchlist: string[]; // security ids / symbols
  market_tickers: string[]; // keys of market overview items
  last_backup_at: ISOTime | null;
}

export interface AuditEntry {
  id: ID;
  household_id: ID;
  at: ISOTime;
  actor: string | null;
  action: string;
  entity: string;
  entity_id: ID | null;
  summary: string;
}

/** Everything the client needs to compute every screen: the single source of truth. */
export interface HouseholdData {
  schema_version: number;
  household: Household;
  owners: Owner[];
  accounts: Account[];
  snapshots: ValuationSnapshot[];
  transactions: Transaction[];
  liabilities: Liability[];
  liability_balances: LiabilityBalance[];
  securities: Security[];
  holdings: Holding[];
  cash_balances: CashBalance[];
  prices: MarketPrice[];
  price_history: PricePoint[];
  fx_rates: ExchangeRate[];
  interest_rates: InterestRatePoint[];
  monthly_records: MonthlyRecord[];
  pension_details: PensionDetails[];
  pension_contributions: PensionContribution[];
  salary_profiles: SalaryProfile[];
  recurring_rules: RecurringRule[];
  goals: Goal[];
  goal_allocations: GoalAllocation[];
  scenarios: ForecastScenario[];
  settings: Settings;
  audit: AuditEntry[];
}
