import { NextResponse } from "next/server";
import { z } from "zod";
import { marketServices, requireMember } from "@/lib/server/services";
import { normalizeCurrency, mapInstrumentType } from "@/lib/market/twelve-data";
import { quoteToPrice } from "@/lib/market/sync";
import type { Security } from "@/lib/domain/types";

export const dynamic = "force-dynamic";

const Body = z.object({
  symbol: z.string().min(1).max(30),
  name: z.string().min(1).max(200),
  exchange: z.string().max(40).nullable(),
  mic_code: z.string().max(10).nullable(),
  currency: z.string().min(3).max(4),
  type: z.string().max(60).default(""),
  country: z.string().max(60).nullable().optional(),
});

/** Registers a security found by search (shared, public data) and fetches its first price once. */
export async function POST(req: Request) {
  const auth = await requireMember();
  if ("error" in auth) return auth.error;
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "נתונים לא תקינים" }, { status: 400 });
  const b = parsed.data;
  const { db, td, store } = marketServices();
  const norm = normalizeCurrency(b.currency);
  const row = {
    symbol: b.symbol.toUpperCase(), name: b.name, exchange: b.exchange, mic_code: b.mic_code, quote_currency: b.currency, currency: norm.currency,
    price_divisor: norm.divisor, type: mapInstrumentType(b.type), country: b.country ?? null, provider: "twelvedata",
  };
  const { data: sec, error } = await db.from("securities").upsert(row, { onConflict: "identity_key" }).select("*").single();
  if (error || !sec) return NextResponse.json({ error: error?.message ?? "שגיאה" }, { status: 500 });
  let price = null;
  const { data: existing } = await db.from("market_prices").select("*").eq("security_id", sec.id).maybeSingle();
  if (existing) price = existing;
  else if (td) {
    try {
      const q = await td.quotes([{ symbol: sec.symbol, mic_code: sec.mic_code, exchange: sec.exchange }], false);
      const quote = [...q.values()][0];
      if (quote) { price = quoteToPrice(sec as Security, quote, new Date()); await store.upsertPrices([price]); }
    } catch { /* keep price null: shown as missing, never zero */ }
  }
  return NextResponse.json({ security: sec, price });
}
