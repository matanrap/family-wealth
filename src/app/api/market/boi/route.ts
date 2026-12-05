import { NextResponse } from "next/server";
import { BankOfIsraelProvider } from "@/lib/market/bank-of-israel";
import { TtlCache } from "@/lib/market/quota";
import { rateLimit } from "@/lib/server/services";

export const dynamic = "force-dynamic";

// Public data (BOI policy rate & representative rates). Cached per instance for 30 minutes.
const cache = new TtlCache<unknown>(30 * 60_000, 4);

export async function GET(req: Request) {
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0] ?? "local";
  const hit = cache.get("boi");
  if (hit) return NextResponse.json(hit);
  if (!rateLimit(`boi:${ip}`, 10, 60_000)) return NextResponse.json({ error: "יותר מדי בקשות" }, { status: 429 });
  const boi = new BankOfIsraelProvider();
  try {
    const [interest, rates, history] = await Promise.all([
      boi.interest(),
      boi.exchangeRates(),
      boi.interestHistory(new Date(Date.now() - 5 * 365 * 86_400_000).toISOString().slice(0, 10)).catch(() => []),
    ]);
    const body = { interest, rates, history, fetched_at: new Date().toISOString(), source: "בנק ישראל" };
    cache.set("boi", body);
    return NextResponse.json(body);
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "שגיאה" }, { status: 502 });
  }
}
