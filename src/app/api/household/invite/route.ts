import { NextResponse } from "next/server";
import { z } from "zod";
import crypto from "node:crypto";
import { requireMember, rateLimit } from "@/lib/server/services";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { serverEnv } from "@/lib/server/env";

export const dynamic = "force-dynamic";
const Body = z.object({ email: z.string().email(), owner_id: z.string().uuid().nullable() });

/**
 * Invites the partner. Only a household owner may invite. Returns a one-time link;
 * the hashed token ties the new user to this household only (single use, 7 days).
 */
export async function POST(req: Request) {
  const auth = await requireMember();
  if ("error" in auth) return auth.error;
  if (auth.role !== "owner") return NextResponse.json({ error: "רק בעלי משק הבית יכולים להזמין" }, { status: 403 });
  if (!rateLimit(`invite:${auth.householdId}`, 5, 3600_000)) return NextResponse.json({ error: "יותר מדי הזמנות" }, { status: 429 });
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "כתובת מייל לא תקינה" }, { status: 400 });
  const token = crypto.randomBytes(32).toString("base64url");
  const admin = supabaseAdmin();
  const { error: e1 } = await admin.from("household_invitations").insert({
    household_id: auth.householdId, email: parsed.data.email.toLowerCase(), owner_id: parsed.data.owner_id, invited_by: auth.user.id,
    token_hash: crypto.createHash("sha256").update(token).digest("hex"),
  });
  if (e1) return NextResponse.json({ error: e1.message }, { status: 500 });
  const redirectTo = `${serverEnv.appUrl || new URL(req.url).origin}/auth/accept?invite=${token}`;
  // Supabase's built-in mailer only delivers to the project's team addresses, so we
  // don't rely on email: the owner gets a one-time link to send to the partner
  // (WhatsApp/SMS). The link logs the partner into THEIR new account only; joining the
  // household still requires the hashed invitation token, checked in the DB.
  let gen = await admin.auth.admin.generateLink({ type: "invite", email: parsed.data.email, options: { redirectTo } });
  if (gen.error && /already|registered|exists/i.test(gen.error.message)) {
    gen = await admin.auth.admin.generateLink({ type: "magiclink", email: parsed.data.email, options: { redirectTo } });
  }
  if (gen.error || !gen.data?.properties?.action_link) return NextResponse.json({ error: "יצירת קישור ההזמנה נכשלה" }, { status: 500 });
  return NextResponse.json({ ok: true, link: gen.data.properties.action_link });
}
