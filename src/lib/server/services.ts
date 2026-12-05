import "server-only";
import { NextResponse } from "next/server";
import { BankOfIsraelProvider } from "@/lib/market/bank-of-israel";
import { QuotaManager } from "@/lib/market/quota";
import { TwelveDataProvider } from "@/lib/market/twelve-data";
import { isSupabaseConfigured } from "@/lib/env";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { supabaseServer } from "@/lib/supabase/server";
import { serverEnv } from "./env";
import { SupabaseMarketStore, SupabaseUsageStore } from "./supabase-store";

export function marketServices() {
  const db = supabaseAdmin();
  const store = new SupabaseMarketStore(db);
  const quota = new QuotaManager(new SupabaseUsageStore(db));
  const td = serverEnv.twelveDataKey ? new TwelveDataProvider(serverEnv.twelveDataKey, quota) : null;
  const boi = new BankOfIsraelProvider();
  return { db, store, quota, td, boi };
}

/** Resolves the signed-in user and their household; responds 401/403 otherwise. Enforced server-side. */
export async function requireMember() {
  if (!isSupabaseConfigured()) return { error: NextResponse.json({ error: "Supabase אינו מוגדר" }, { status: 503 }) } as const;
  const sb = await supabaseServer();
  const { data: { user } } = await sb.auth.getUser();
  if (!user) return { error: NextResponse.json({ error: "נדרשת התחברות" }, { status: 401 }) } as const;
  const { data: m } = await sb.from("household_members").select("household_id, role").eq("user_id", user.id).maybeSingle();
  if (!m) return { error: NextResponse.json({ error: "אין משק בית משויך" }, { status: 403 }) } as const;
  return { sb, user, householdId: m.household_id as string, role: m.role as "owner" | "member" } as const;
}

/** Constant-time check of the cron secret (Vercel Cron sends "Authorization: Bearer <CRON_SECRET>"). */
export function authorizedCron(req: Request): boolean {
  const secret = serverEnv.cronSecret;
  if (!secret || secret.length < 16) return false;
  const h = req.headers.get("authorization") ?? "";
  const expected = `Bearer ${secret}`;
  if (h.length !== expected.length) return false;
  let diff = 0;
  for (let i = 0; i < h.length; i++) diff |= h.charCodeAt(i) ^ expected.charCodeAt(i);
  return diff === 0;
}

/** Per-instance sliding-window limiter for user-facing routes. */
const hits = new Map<string, number[]>();
export function rateLimit(key: string, max: number, windowMs: number): boolean {
  const now = Date.now();
  const arr = (hits.get(key) ?? []).filter((t) => now - t < windowMs);
  if (arr.length >= max) { hits.set(key, arr); return false; }
  arr.push(now);
  hits.set(key, arr);
  return true;
}
