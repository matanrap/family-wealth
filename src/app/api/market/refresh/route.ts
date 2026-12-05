import { NextResponse } from "next/server";
import { marketServices, rateLimit, requireMember } from "@/lib/server/services";
import { syncSecurityPrices } from "@/lib/market/sync";

export const dynamic = "force-dynamic";

/** Manual refresh of this household's securities. Limited to once per 5 minutes per household. */
export async function POST() {
  const auth = await requireMember();
  if ("error" in auth) return auth.error;
  if (!rateLimit(`refresh:${auth.householdId}`, 1, 5 * 60_000)) return NextResponse.json({ error: "ניתן לרענן פעם ב-5 דקות" }, { status: 429 });
  const { td, store, quota } = marketServices();
  if (!td) return NextResponse.json({ error: "Twelve Data לא מוגדר" }, { status: 503 });
  const { data: holdings } = await auth.sb.from("holdings").select("security_id").neq("quantity", 0);
  const ids = [...new Set((holdings ?? []).map((h) => h.security_id as string))];
  if (!ids.length) return NextResponse.json({ result: { status: "skipped", updated: 0 } });
  const result = await syncSecurityPrices(store, td, quota, { securityIds: ids, intervalMin: 15, background: false });
  return NextResponse.json({ result });
}
