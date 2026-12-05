import { NextResponse } from "next/server";
import { supabaseServer } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

/** Completes email links (invite, password reset): exchanges the code for a session, accepts an invitation. */
export async function GET(req: Request) {
  const url = new URL(req.url);
  const code = url.searchParams.get("code");
  const invite = url.searchParams.get("invite");
  const next = url.searchParams.get("next") ?? "/";
  const sb = await supabaseServer();
  if (code) await sb.auth.exchangeCodeForSession(code);
  if (invite) {
    const { error } = await sb.rpc("accept_invitation", { p_token: invite });
    if (error) return NextResponse.redirect(new URL(`/login?error=${encodeURIComponent("ההזמנה אינה תקפה")}`, url.origin));
    return NextResponse.redirect(new URL("/settings?tab=security&welcome=1", url.origin));
  }
  const safeNext = next.startsWith("/") && !next.startsWith("//") ? next : "/";
  return NextResponse.redirect(new URL(safeNext, url.origin));
}
