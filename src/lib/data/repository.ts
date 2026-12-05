import type { CashBalance, HouseholdData, Holding, LiabilityBalance, Security, Settings, Transaction, ValuationSnapshot, MarketPrice } from "@/lib/domain/types";

/** Collections of HouseholdData that can be written generically. */
export type Collection =
  | "owners" | "accounts" | "liabilities" | "liability_balances" | "transactions" | "holdings" | "cash_balances"
  | "monthly_records" | "pension_details" | "pension_contributions" | "goals" | "goal_allocations" | "scenarios"
  | "salary_profiles" | "recurring_rules";

/** Database table and primary key for each collection. */
export const TABLES: Record<Collection, { table: string; pk: string }> = {
  owners: { table: "owners", pk: "id" },
  accounts: { table: "accounts", pk: "id" },
  liabilities: { table: "liabilities", pk: "id" },
  liability_balances: { table: "liability_balances", pk: "id" },
  transactions: { table: "transactions", pk: "id" },
  holdings: { table: "holdings", pk: "id" },
  cash_balances: { table: "cash_balances", pk: "id" },
  monthly_records: { table: "monthly_financial_records", pk: "id" },
  pension_details: { table: "pension_accounts", pk: "account_id" },
  pension_contributions: { table: "pension_contributions", pk: "id" },
  goals: { table: "financial_goals", pk: "id" },
  goal_allocations: { table: "goal_allocations", pk: "id" },
  scenarios: { table: "forecast_scenarios", pk: "id" },
  salary_profiles: { table: "salary_profiles", pk: "id" },
  recurring_rules: { table: "recurring_rules", pk: "id" },
};

export interface MarketSnapshot {
  interest: { current: number | null; next: string | null; published: string | null; fetched_at: string | null } | null;
  quotes: { key: string; name: string; kind: string; tracks: string | null; price: number; change: number | null; change_pct: number | null; price_time: string; freshness: string; history: { date: string; close: number }[] | null }[];
  boiRates: { currency: string; rate: number; date: string; change_pct: number | null }[];
  /** Every enabled index, also those not fetched yet (shown as "waiting" rather than hidden). */
  catalog?: { key: string; name: string; kind: string; tracks: string | null; grp: string; symbol: string }[];
  /** Last overview refresh (any outcome), for honest freshness. */
  overviewAt?: string | null;
  source: "live" | "demo" | "none";
}

export interface Repository {
  readonly mode: "demo" | "cloud";
  load(): Promise<HouseholdData>;
  loadMarket(): Promise<MarketSnapshot>;
  upsert<K extends Collection>(collection: K, rows: HouseholdData[K]): Promise<void>;
  remove(collection: Collection, ids: string[]): Promise<void>;
  /** Quick update: snapshots + flows + liability balances in one atomic write. */
  saveValuationBatch(snapshots: ValuationSnapshot[], transactions: Transaction[], liabilityBalances: LiabilityBalance[]): Promise<void>;
  /** Snapshots are append-only; deleting is allowed only for mistaken entries (audited). */
  deleteSnapshot(id: string): Promise<void>;
  /** Advanced portfolio: transaction + resulting holdings/cash, atomically. */
  applyPortfolioTransaction(tx: Transaction, holdings: Holding[], cash: CashBalance[]): Promise<void>;
  saveSettings(s: Settings): Promise<void>;
  /** Registers a security found by search (server route) and returns it with its first price. */
  addSecurity(match: { symbol: string; name: string; exchange: string | null; mic_code: string | null; currency: string; type: string; country?: string | null }): Promise<{ security: Security; price: MarketPrice | null }>;
  searchSecurities(q: string): Promise<{ results: { symbol: string; name: string; exchange: string | null; mic_code: string | null; currency: string; country: string | null; type: string }[]; warning?: string; error?: string }>;
  refreshPrices(): Promise<{ ok: boolean; message: string }>;
  /** Replaces all household data (restore from backup). */
  restore(data: HouseholdData): Promise<void>;
}
