/** Provider-neutral market data contracts. Swap providers without touching the app. */

export interface SymbolMatch {
  symbol: string;
  name: string;
  exchange: string | null;
  mic_code: string | null;
  currency: string; // provider quote currency (e.g. ILA)
  country: string | null;
  type: string;
}

export interface Quote {
  symbol: string;
  mic_code?: string | null;
  name?: string;
  exchange?: string;
  currency?: string;
  price: number; // provider units (ILA for TASE)
  previous_close: number | null;
  change: number | null;
  change_pct: number | null;
  /** Unix seconds of the last trade/quote. */
  last_quote_at: number | null;
  is_market_open: boolean | null;
  datetime: string | null;
}

export interface Bar {
  date: string; // YYYY-MM-DD
  close: number;
}

export interface FxQuote {
  pair: string; // "USD/ILS"
  rate: number;
  timestamp: number | null;
}

export interface UsageInfo {
  current_usage: number | null;
  plan_limit: number | null;
  plan_category: string | null;
}

export type ProviderStatus = "connected" | "syncing" | "delayed" | "rate_limited" | "error" | "disconnected" | "not_configured";

export class ProviderError extends Error {
  constructor(message: string, public readonly kind: "rate_limited" | "quota" | "auth" | "not_found" | "plan" | "network" | "bad_response", public readonly status?: number) {
    super(message);
  }
}

export interface MarketDataProvider {
  readonly name: string;
  searchSymbols(query: string): Promise<SymbolMatch[]>;
  /** Batch quote. Credits = number of symbols × endpoint weight. */
  quotes(symbols: { symbol: string; mic_code?: string | null }[]): Promise<Map<string, Quote>>;
  timeSeries(symbol: string, mic: string | null, opts: { start?: string; end?: string; outputsize?: number }): Promise<Bar[]>;
  exchangeRates(pairs: string[]): Promise<Map<string, FxQuote>>;
  usage(): Promise<UsageInfo>;
}

export interface BoiInterest {
  currentInterest: number;
  nextInterestDate: string | null; // YYYY-MM-DD
  lastPublishedDate: string | null;
}

export interface BoiRate {
  currency: string;
  rate: number; // ILS per 1 unit (normalized by `unit`)
  rawRate: number;
  unit: number;
  change_pct: number | null;
  date: string; // YYYY-MM-DD
}

export interface CentralBankProvider {
  readonly name: string;
  interest(): Promise<BoiInterest>;
  exchangeRates(): Promise<BoiRate[]>;
  interestHistory(start: string, end?: string): Promise<{ date: string; rate: number }[]>;
  fxHistory(currency: string, start: string, end?: string): Promise<{ date: string; rate: number }[]>;
}
