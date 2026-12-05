import { z } from "zod";
import type { HouseholdData } from "@/lib/domain/types";
import { SCHEMA_VERSION } from "@/lib/domain/types";

/** Structural validation of a backup before import (never trust a file blindly). */
const Arr = z.array(z.record(z.string(), z.unknown()));
export const BackupSchema = z.object({
  app: z.literal("family-wealth"),
  exported_at: z.string(),
  schema_version: z.number().int().min(1),
  data: z.object({
    schema_version: z.number().optional(),
    household: z.record(z.string(), z.unknown()),
    owners: Arr, accounts: Arr, snapshots: Arr, transactions: Arr, liabilities: Arr, liability_balances: Arr,
    securities: Arr, holdings: Arr, cash_balances: Arr, monthly_records: Arr, pension_details: Arr, pension_contributions: Arr,
    goals: Arr, goal_allocations: Arr, scenarios: Arr, settings: z.record(z.string(), z.unknown()),
  }).passthrough(),
});

export type Backup = { app: "family-wealth"; exported_at: string; schema_version: number; data: HouseholdData };

export function makeBackup(data: HouseholdData): Backup {
  return { app: "family-wealth", exported_at: new Date().toISOString(), schema_version: SCHEMA_VERSION, data: { ...data, prices: [], price_history: [], fx_rates: data.fx_rates, audit: [] } };
}

/** Upgrades older data shapes to the current schema_version. */
export function migrate(raw: Partial<HouseholdData> & { schema_version?: number }): HouseholdData {
  const d = raw as HouseholdData;
  const v = raw.schema_version ?? 1;
  // v2: partial asset ownership, pension tracks/automation, salaries, recurring deposits.
  const defaults: Partial<HouseholdData> = {
    owners: [], accounts: [], snapshots: [], transactions: [], liabilities: [], liability_balances: [], securities: [], holdings: [], cash_balances: [],
    prices: [], price_history: [], fx_rates: [], interest_rates: [], monthly_records: [], pension_details: [], pension_contributions: [], goals: [],
    goal_allocations: [], scenarios: [], audit: [], salary_profiles: [], recurring_rules: [],
  };
  for (const [k, val] of Object.entries(defaults)) if (!(d as unknown as Record<string, unknown>)[k]) (d as unknown as Record<string, unknown>)[k] = val;
  for (const a of d.accounts) if (a.holding_pct === undefined || a.holding_pct === null) a.holding_pct = 100; else a.holding_pct = Number(a.holding_pct);
  for (const p of d.pension_details) {
    if (!Array.isArray(p.tracks)) p.tracks = p.track ? [{ name: p.track, pct: 100 }] : [];
    p.owner_id ??= null; p.auto_contributions ??= false; p.auto_start_month ??= null; p.auto_deposit_day ??= 10;
  }
  d.schema_version = Math.max(v, SCHEMA_VERSION);
  return d;
}

export function parseBackup(text: string): { ok: true; backup: Backup; stats: Record<string, number> } | { ok: false; error: string } {
  let json: unknown;
  try { json = JSON.parse(text); } catch { return { ok: false, error: "הקובץ אינו JSON תקין" }; }
  const r = BackupSchema.safeParse(json);
  if (!r.success) return { ok: false, error: "מבנה הגיבוי אינו תקין: " + r.error.issues.slice(0, 3).map((i) => i.path.join(".")).join(", ") };
  const b = r.data as unknown as Backup;
  if (b.schema_version > SCHEMA_VERSION) return { ok: false, error: "הגיבוי נוצר בגרסה חדשה יותר של המערכת" };
  const ids = new Set<string>();
  for (const s of b.data.snapshots) { if (ids.has(s.id)) return { ok: false, error: "נמצאו רשומות כפולות בגיבוי" }; ids.add(s.id); }
  b.data = migrate(b.data);
  return { ok: true, backup: b, stats: { accounts: b.data.accounts.length, snapshots: b.data.snapshots.length, transactions: b.data.transactions.length, liabilities: b.data.liabilities.length, goals: b.data.goals.length } };
}

/** CSV export (Excel-friendly: UTF-8 BOM, comma separated, quoted). */
export function toCSV(rows: Record<string, unknown>[], columns?: { key: string; label: string }[]): string {
  if (!rows.length) return "﻿";
  const cols = columns ?? Object.keys(rows[0]).map((k) => ({ key: k, label: k }));
  const esc = (v: unknown) => {
    if (v === null || v === undefined) return "";
    const s = typeof v === "object" ? JSON.stringify(v) : String(v);
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return "﻿" + [cols.map((c) => esc(c.label)).join(","), ...rows.map((r) => cols.map((c) => esc(r[c.key])).join(","))].join("\r\n");
}

/** Minimal CSV parser (quoted fields supported) for balance import. */
export function parseCSV(text: string): string[][] {
  const out: string[][] = [];
  let row: string[] = [], cur = "", q = false;
  const t = text.replace(/^﻿/, "");
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (q) {
      if (c === '"' && t[i + 1] === '"') { cur += '"'; i++; }
      else if (c === '"') q = false;
      else cur += c;
    } else if (c === '"') q = true;
    else if (c === ",") { row.push(cur); cur = ""; }
    else if (c === "\n" || c === "\r") { if (c === "\r" && t[i + 1] === "\n") i++; row.push(cur); out.push(row); row = []; cur = ""; }
    else cur += c;
  }
  if (cur !== "" || row.length) { row.push(cur); out.push(row); }
  return out.filter((r) => r.some((c) => c.trim() !== ""));
}

export function download(filename: string, content: string, mime = "application/json") {
  const blob = new Blob([content], { type: `${mime};charset=utf-8` });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url; a.download = filename; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * Password-encrypted backup: PBKDF2-SHA256 (310,000 iterations) → AES-256-GCM,
 * via the browser's standard Web Crypto API. No home-made crypto.
 */
export async function encryptBackup(json: string, password: string): Promise<string> {
  const enc = new TextEncoder();
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const base = await crypto.subtle.importKey("raw", enc.encode(password), "PBKDF2", false, ["deriveKey"]);
  const key = await crypto.subtle.deriveKey({ name: "PBKDF2", salt, iterations: 310_000, hash: "SHA-256" }, base, { name: "AES-GCM", length: 256 }, false, ["encrypt"]);
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, enc.encode(json)));
  const b64 = (u: Uint8Array) => { let s = ""; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000)); return btoa(s); };
  return JSON.stringify({ app: "family-wealth-encrypted", v: 1, kdf: "PBKDF2-SHA256", iterations: 310_000, cipher: "AES-256-GCM", salt: b64(salt), iv: b64(iv), data: b64(ct) });
}

export async function decryptBackup(text: string, password: string): Promise<string> {
  const o = JSON.parse(text);
  if (o.app !== "family-wealth-encrypted") throw new Error("not encrypted");
  const ub = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
  const enc = new TextEncoder();
  const base = await crypto.subtle.importKey("raw", enc.encode(password), "PBKDF2", false, ["deriveKey"]);
  const key = await crypto.subtle.deriveKey({ name: "PBKDF2", salt: ub(o.salt), iterations: o.iterations, hash: "SHA-256" }, base, { name: "AES-GCM", length: 256 }, false, ["decrypt"]);
  try {
    const pt = await crypto.subtle.decrypt({ name: "AES-GCM", iv: ub(o.iv) }, key, ub(o.data));
    return new TextDecoder().decode(pt);
  } catch { throw new Error("סיסמה שגויה או קובץ פגום"); }
}
