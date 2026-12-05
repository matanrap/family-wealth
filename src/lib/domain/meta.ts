import type { AccountCategory, Liquidity, LiabilityType, SecurityType, TxType } from "./types";

/** One color per asset category, used identically on every screen and chart. */
export const CATEGORY_META: Record<
  AccountCategory,
  { label: string; color: string; icon: string; group: "cash" | "investments" | "pension" | "physical" | "other"; defaultLiquidity: Liquidity }
> = {
  bank: { label: "עו״ש ובנקאות", color: "#06B6D4", icon: "Landmark", group: "cash", defaultLiquidity: "immediate" },
  cash: { label: "מזומן", color: "#22D3EE", icon: "Banknote", group: "cash", defaultLiquidity: "immediate" },
  savings: { label: "פיקדונות וחסכונות", color: "#2DD4BF", icon: "PiggyBank", group: "cash", defaultLiquidity: "month" },
  portfolio: { label: "תיקי השקעות", color: "#6366F1", icon: "LineChart", group: "investments", defaultLiquidity: "days" },
  fund: { label: "קופות גמל להשקעה וקרנות", color: "#818CF8", icon: "Layers", group: "investments", defaultLiquidity: "days" },
  pension: { label: "פנסיה וגמל", color: "#A78BFA", icon: "ShieldCheck", group: "pension", defaultLiquidity: "pension" },
  study_fund: { label: "קרנות השתלמות", color: "#84CC16", icon: "GraduationCap", group: "pension", defaultLiquidity: "future_date" },
  real_estate: { label: "נדל״ן", color: "#FB923C", icon: "Building2", group: "physical", defaultLiquidity: "illiquid" },
  vehicle: { label: "רכבים", color: "#F472B6", icon: "Car", group: "physical", defaultLiquidity: "illiquid" },
  business: { label: "עסקים והחזקות", color: "#EAB308", icon: "Briefcase", group: "other", defaultLiquidity: "illiquid" },
  crypto: { label: "קריפטו", color: "#F97316", icon: "Bitcoin", group: "investments", defaultLiquidity: "days" },
  other: { label: "נכסים נוספים", color: "#94A3B8", icon: "Gem", group: "other", defaultLiquidity: "illiquid" },
};

export const CATEGORY_ORDER: AccountCategory[] = [
  "bank", "cash", "savings", "portfolio", "fund", "crypto", "pension", "study_fund", "real_estate", "vehicle", "business", "other",
];

/** Accounts whose value change (net of flows) is an investment gain. */
export const RETURN_BEARING: AccountCategory[] = ["savings", "portfolio", "fund", "pension", "study_fund", "crypto"];
/** Accounts whose value change (net of flows) is a revaluation (appreciation / depreciation). */
export const REVALUED: AccountCategory[] = ["real_estate", "vehicle", "business", "other"];

export const GROUP_META = {
  cash: { label: "מזומן ועו״ש", color: "#06B6D4" },
  investments: { label: "השקעות", color: "#6366F1" },
  pension: { label: "פנסיה והשתלמות", color: "#A78BFA" },
  physical: { label: "נכסים פיזיים", color: "#FB923C" },
  other: { label: "אחר", color: "#94A3B8" },
} as const;

export const LIQUIDITY_META: Record<Liquidity, { label: string; order: number; color: string }> = {
  immediate: { label: "זמין מיידית", order: 0, color: "#10B981" },
  days: { label: "תוך ימי עסקים", order: 1, color: "#06B6D4" },
  month: { label: "תוך חודש", order: 2, color: "#3B82F6" },
  future_date: { label: "במועד עתידי", order: 3, color: "#F59E0B" },
  illiquid: { label: "לא נזיל", order: 4, color: "#FB923C" },
  pension: { label: "פנסיוני", order: 5, color: "#A78BFA" },
};

export const LIABILITY_META: Record<LiabilityType, { label: string; icon: string }> = {
  mortgage: { label: "משכנתא", icon: "Home" },
  bank_loan: { label: "הלוואה בנקאית", icon: "Landmark" },
  interest_free: { label: "הלוואה ללא ריבית", icon: "HandCoins" },
  car_loan: { label: "הלוואת רכב", icon: "Car" },
  credit: { label: "אשראי", icon: "CreditCard" },
  private: { label: "התחייבות פרטית", icon: "Users" },
  other: { label: "התחייבות אחרת", icon: "FileText" },
};

export const SECURITY_TYPE_META: Record<SecurityType, { label: string; color: string }> = {
  stock: { label: "מניות", color: "#6366F1" },
  etf: { label: "קרנות סל / ETF", color: "#3B82F6" },
  mutual_fund: { label: "קרנות נאמנות", color: "#8B5CF6" },
  bond: { label: "אג״ח", color: "#14B8A6" },
  money_market: { label: "קרנות כספיות", color: "#06B6D4" },
  reit: { label: "קרנות ריט", color: "#FB923C" },
  option: { label: "אופציות", color: "#F43F5E" },
  crypto: { label: "קריפטו", color: "#F97316" },
  index: { label: "מדד", color: "#94A3B8" },
  other: { label: "אחר", color: "#64748B" },
};

export const TX_META: Record<TxType, { label: string; external: boolean }> = {
  deposit: { label: "הפקדה", external: true },
  withdrawal: { label: "משיכה", external: true },
  transfer: { label: "העברה בין חשבונות", external: true },
  buy: { label: "קנייה", external: false },
  sell: { label: "מכירה", external: false },
  dividend: { label: "דיבידנד", external: false },
  interest: { label: "ריבית", external: false },
  fee: { label: "עמלת מסחר", external: false },
  management_fee: { label: "דמי ניהול", external: false },
  tax: { label: "תשלום מס", external: false },
  fx_conversion: { label: "המרת מטבע", external: false },
  security_transfer_in: { label: "העברת ניירות ערך פנימה", external: true },
  security_transfer_out: { label: "העברת ניירות ערך החוצה", external: true },
  adjustment: { label: "התאמת יתרה", external: false },
  split: { label: "פיצול מניות", external: false },
  contribution_employee: { label: "הפרשת עובד", external: true },
  contribution_employer: { label: "הפרשת מעסיק", external: true },
  contribution_severance: { label: "הפרשה לפיצויים", external: true },
  asset_purchase: { label: "רכישת נכס", external: true },
  asset_sale: { label: "מכירת נכס", external: true },
  loan_payment: { label: "החזר הלוואה", external: true },
};

export const CURRENCY_META: Record<string, { symbol: string; label: string; color: string }> = {
  ILS: { symbol: "₪", label: "שקל", color: "#3B82F6" },
  USD: { symbol: "$", label: "דולר", color: "#10B981" },
  EUR: { symbol: "€", label: "אירו", color: "#F59E0B" },
  GBP: { symbol: "£", label: "ליש״ט", color: "#A78BFA" },
  JPY: { symbol: "¥", label: "ין", color: "#F43F5E" },
  CHF: { symbol: "CHF", label: "פרנק", color: "#FB923C" },
};

export function currencyColor(code: string) {
  return CURRENCY_META[code]?.color ?? "#94A3B8";
}

/* ---------------------------------------------------------------- partial ownership of an asset */
/** The household's share of the whole asset, 0–1 (1 = owns all of it). */
export function holdingFrac(a: { holding_pct?: number | null }): number {
  const p = Number(a.holding_pct ?? 100);
  return Number.isFinite(p) && p > 0 ? Math.min(100, p) / 100 : 1;
}
export const isPartial = (a: { holding_pct?: number | null }) => holdingFrac(a) < 0.99999;
/** Full market value behind a snapshot (falls back to value ÷ share for older rows). */
export function grossOf(s: { value_original: number; gross_value_original?: number | null }, a: { holding_pct?: number | null }): number {
  if (s.gross_value_original !== null && s.gross_value_original !== undefined) return Number(s.gross_value_original);
  return isPartial(a) ? Math.round((s.value_original / holdingFrac(a)) * 100) / 100 : s.value_original;
}
/** Household value for a full market value. */
export const shareOf = (gross: number, a: { holding_pct?: number | null }) => Math.round(gross * holdingFrac(a) * 100) / 100;
/** "⅓", "½", "¼" … or "40%". */
export function shareLabel(pct: number): string {
  const known: [number, string][] = [[50, "½"], [33.333, "⅓"], [66.667, "⅔"], [25, "¼"], [75, "¾"], [20, "⅕"], [16.667, "⅙"]];
  const hit = known.find(([v]) => Math.abs(v - pct) < 0.01);
  return hit ? hit[1] : `${Math.round(pct * 100) / 100}%`;
}
