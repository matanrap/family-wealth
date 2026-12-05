import { NextResponse } from "next/server";
import { requireMember, rateLimit } from "@/lib/server/services";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { serverEnv } from "@/lib/server/env";

export const dynamic = "force-dynamic";

const NOT_INSTALLED = "קובץ התזמון עוד לא הורץ ב-Supabase (supabase/scheduling.sql)";

/** Maps DB errors to safe messages. Never echoes values. */
function safeError(msg: string): string {
  if (/fw_scheduling_status|fw_setup_scheduling|fw_disable_scheduling|does not exist|schema cache/i.test(msg)) return NOT_INSTALLED;
  if (/APP_URL/.test(msg)) return "APP_URL ב-Vercel חייב להתחיל ב-https://";
  if (/CRON_SECRET/.test(msg)) return "CRON_SECRET ב-Vercel קצר מדי (לפחות 16 תווים)";
  return "הפעולה נכשלה";
}

/** Hourly-scheduling status. Owners only. */
export async function GET() {
  const auth = await requireMember();
  if ("error" in auth) return auth.error;
  if (auth.role !== "owner") return NextResponse.json({ error: "רק בעלי משק הבית" }, { status: 403 });
  const { data, error } = await supabaseAdmin().rpc("fw_scheduling_status");
  if (error) return NextResponse.json({ installed: false, error: safeError(error.message) });
  return NextResponse.json({ installed: true, envReady: !!serverEnv.appUrl && serverEnv.cronSecret.length >= 16, ...data });
}

/**
 * Turns hourly scheduling on/off. The URL and secret come from the server's own
 * env vars and are written to Supabase Vault; they never reach the browser.
 */
export async function POST(req: Request) {
  const auth = await requireMember();
  if ("error" in auth) return auth.error;
  if (auth.role !== "owner") return NextResponse.json({ error: "רק בעלי משק הבית" }, { status: 403 });
  if (!rateLimit(`sched:${auth.householdId}`, 10, 3600_000)) return NextResponse.json({ error: "יותר מדי ניסיונות" }, { status: 429 });
  const body = (await req.json().catch(() => ({}))) as { enable?: boolean };
  const admin = supabaseAdmin();
  if (body.enable === false) {
    const { data, error } = await admin.rpc("fw_disable_scheduling");
    if (error) return NextResponse.json({ error: safeError(error.message) }, { status: 500 });
    return NextResponse.json({ installed: true, ...data });
  }
  const url = serverEnv.appUrl || new URL(req.url).origin;
  if (!url.startsWith("https://")) return NextResponse.json({ error: "APP_URL ב-Vercel חייב להתחיל ב-https://" }, { status: 400 });
  if (serverEnv.cronSecret.length < 16) return NextResponse.json({ error: "CRON_SECRET לא הוגדר ב-Vercel או קצר מדי" }, { status: 400 });
  const { data, error } = await admin.rpc("fw_setup_scheduling", { p_url: url, p_secret: serverEnv.cronSecret });
  if (error) return NextResponse.json({ error: safeError(error.message) }, { status: 500 });
  await admin.from("audit_logs").insert({ household_id: auth.householdId, actor: auth.user.id, action: "update", entity: "scheduling", summary: "הופעל עדכון שעתי" }).then(() => null, () => null);
  return NextResponse.json({ installed: true, ...data });
}
