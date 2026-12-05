import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Account, CashBalance, ExchangeRate, Holding, MarketPrice, Security, Settings } from "@/lib/domain/types";
import { valuePortfolioLive } from "@/lib/finance/valuation";
import { todayIL } from "@/lib/utils/dates";
import type { SyncResult } from "@/lib/market/sync";

/**
 * Daily automatic snapshot for advanced-mode portfolios: holdings × close
 * price × FX, stored as update_type 'daily_auto'. This builds real portfolio
 * history going forward — history is never reconstructed backwards from
 * today's quantities. Idempotent: one per account per day. Skips portfolios
 * with missing prices (an incomplete value is never written).
 */
export async function runDailySnapshots(db: SupabaseClient, now = new Date()): Promise<SyncResult> {
  const today = todayIL(now);
  const { data: accounts } = await db.from("accounts").select("*").eq("category", "portfolio").eq("portfolio_mode", "advanced").eq("status", "active");
  if (!accounts?.length) return { job: "daily_snapshot", status: "skipped", updated: 0, skipped: 0, credits: 0 };
  const ids = accounts.map((a) => a.id);
  const [{ data: holdings }, { data: cash }, { data: existing }, { data: fx }, { data: settings }] = await Promise.all([
    db.from("holdings").select("*").in("portfolio_id", ids),
    db.from("cash_balances").select("*").in("portfolio_id", ids),
    db.from("valuation_snapshots").select("account_id").in("account_id", ids).eq("valuation_date", today).eq("update_type", "daily_auto"),
    db.from("exchange_rates").select("*").gte("rate_date", new Date(now.getTime() - 14 * 86_400_000).toISOString().slice(0, 10)),
    db.from("user_settings").select("household_id, settings"),
  ]);
  const secIds = [...new Set((holdings ?? []).map((h) => h.security_id))];
  const [{ data: secs }, { data: prices }] = await Promise.all([
    secIds.length ? db.from("securities").select("*").in("id", secIds) : Promise.resolve({ data: [] as Security[] }),
    secIds.length ? db.from("market_prices").select("*").in("security_id", secIds) : Promise.resolve({ data: [] as MarketPrice[] }),
  ]);
  const done = new Set((existing ?? []).map((e) => e.account_id));
  const rows = [];
  let skipped = 0;
  for (const a of accounts as Account[]) {
    if (done.has(a.id)) { skipped++; continue; }
    const fxSource = ((settings ?? []).find((s) => s.household_id === a.household_id)?.settings as Partial<Settings> | undefined)?.fx_source ?? "boi";
    const live = valuePortfolioLive(a.id, {
      holdings: (holdings ?? []) as Holding[], cash_balances: (cash ?? []) as CashBalance[], securities: (secs ?? []) as Security[],
      prices: (prices ?? []) as MarketPrice[], fx_rates: (fx ?? []) as ExchangeRate[], settings: { fx_source: fxSource } as Settings,
    }, today);
    if (live.missing_prices > 0 || live.missing_fx.length > 0) { skipped++; continue; }
    rows.push({
      household_id: a.household_id, account_id: a.id, valuation_date: today, currency: "ILS", value_original: live.value_ils, fx_rate: 1, fx_source: fxSource,
      value_ils: live.value_ils, cash_ils: live.cash_ils, invested_ils: live.invested_ils, liabilities_ils: 0,
      cash_breakdown: live.cash_breakdown.map((c) => ({ currency: c.currency, amount: c.amount, fx_rate: c.fx_rate })),
      source: "auto", update_type: "daily_auto", notes: `מחירי שוק עד ${live.as_of ?? today}; שער: ${fxSource === "boi" ? "יציג" : "שוק"}`,
    });
  }
  if (rows.length) {
    const { error } = await db.from("valuation_snapshots").insert(rows);
    if (error) return { job: "daily_snapshot", status: "error", updated: 0, skipped, credits: 0, message: error.message };
  }
  return { job: "daily_snapshot", status: "ok", updated: rows.length, skipped, credits: 0 };
}
