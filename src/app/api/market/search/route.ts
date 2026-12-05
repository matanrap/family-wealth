import { NextResponse } from "next/server";
import { marketServices, rateLimit, requireMember } from "@/lib/server/services";
import { TtlCache } from "@/lib/market/quota";
import { normalizeCurrency, mapInstrumentType } from "@/lib/market/twelve-data";
import type { SymbolMatch } from "@/lib/market/types";

export const dynamic = "force-dynamic";
const cache = new TtlCache<SymbolMatch[]>(24 * 3600_000, 300);

/** Security search (name / ticker / ISIN). Authenticated, rate-limited, cached for 24h. */
export async function GET(req: Request) {
  const auth = await requireMember();
  if ("error" in auth) return auth.error;
  const q = new URL(req.url).searchParams.get("q")?.trim() ?? "";
  if (q.length < 2 || q.length > 40) return NextResponse.json({ results: [] });
  const key = q.toUpperCase();
  const { td, quota, db } = marketServices();
  const hit = cache.get(key);
  if (hit) { await quota.recordCacheHit(); return NextResponse.json({ results: hit, cached: true }); }
  if (!rateLimit(`search:${auth.user.id}`, 20, 60_000)) return NextResponse.json({ error: "יותר מדי חיפושים בדקה" }, { status: 429 });
  // local securities first (no credits)
  const { data: local } = await db.from("securities").select("*").or(`symbol.ilike.${key}%,name.ilike.%${q.replace(/[%,]/g, "")}%,isin.eq.${key}`).limit(10);
  if (!td) return NextResponse.json({ results: [], local: local ?? [], warning: "Twelve Data לא מוגדר — ניתן להוסיף נייר ידנית" });
  try {
    const raw = await td.searchSymbols(q);
    const results = raw.map((r) => ({ ...r, normalized: normalizeCurrency(r.currency), mapped_type: mapInstrumentType(r.type) }));
    cache.set(key, results);
    return NextResponse.json({ results, local: local ?? [] });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "שגיאה", local: local ?? [] }, { status: 502 });
  }
}
