import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";
import { CURRENCY_META } from "@/lib/domain/meta";

export const cn = (...v: ClassValue[]) => twMerge(clsx(v));

const nf0 = new Intl.NumberFormat("he-IL", { maximumFractionDigits: 0 });
const nf2 = new Intl.NumberFormat("he-IL", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export function fmtNumber(n: number | null | undefined, digits = 0): string {
  if (n === null || n === undefined || !Number.isFinite(n)) return "—";
  return digits === 0 ? nf0.format(n) : new Intl.NumberFormat("he-IL", { minimumFractionDigits: digits, maximumFractionDigits: digits }).format(n);
}

/** ₪1,234,567 — symbol on the left, minus sign before the symbol (LTR-isolated in the UI). */
export function fmtMoney(n: number | null | undefined, opts: { currency?: string; digits?: number; sign?: boolean; compact?: boolean } = {}): string {
  if (n === null || n === undefined || !Number.isFinite(n)) return "—";
  const sym = CURRENCY_META[opts.currency ?? "ILS"]?.symbol ?? (opts.currency ?? "");
  const abs = Math.abs(n);
  let body: string;
  if (opts.compact && abs >= 1_000_000) body = `${(abs / 1_000_000).toFixed(abs >= 10_000_000 ? 1 : 2)}M`;
  else if (opts.compact && abs >= 10_000) body = `${(abs / 1000).toFixed(abs >= 100_000 ? 0 : 1)}K`;
  else body = opts.digits === 2 ? nf2.format(abs) : nf0.format(Math.round(abs));
  const zero = /^[0.,]+$/.test(body);
  const s = zero ? "" : n < 0 ? "−" : opts.sign && n > 0 ? "+" : "";
  return `${s}${sym}${body}`;
}

export function fmtPct(n: number | null | undefined, opts: { digits?: number; sign?: boolean; fraction?: boolean } = {}): string {
  if (n === null || n === undefined || !Number.isFinite(n)) return "—";
  const v = opts.fraction ? n * 100 : n;
  const s = v < 0 ? "−" : opts.sign && v > 0 ? "+" : "";
  return `${s}${Math.abs(v).toFixed(opts.digits ?? 1)}%`;
}

/** 05.12.2026 */
export function fmtDate(d: string | null | undefined): string {
  if (!d) return "—";
  const [y, m, day] = d.slice(0, 10).split("-");
  return `${day}.${m}.${y}`;
}

export function fmtDateTime(iso: string | null | undefined): string {
  if (!iso) return "—";
  return new Intl.DateTimeFormat("he-IL", { timeZone: "Asia/Jerusalem", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" }).format(new Date(iso));
}

const HE_MONTHS = ["ינואר", "פברואר", "מרץ", "אפריל", "מאי", "יוני", "יולי", "אוגוסט", "ספטמבר", "אוקטובר", "נובמבר", "דצמבר"];
const HE_MONTHS_SHORT = ["ינו׳", "פבר׳", "מרץ", "אפר׳", "מאי", "יוני", "יולי", "אוג׳", "ספט׳", "אוק׳", "נוב׳", "דצמ׳"];

export function fmtMonth(m: string, short = false): string {
  const [y, mo] = m.split("-").map(Number);
  return `${(short ? HE_MONTHS_SHORT : HE_MONTHS)[mo - 1]} ${short ? String(y).slice(2) : y}`;
}

export function fmtAxisDate(d: string): string {
  const [y, m, day] = d.split("-");
  return `${day}.${m}.${y.slice(2)}`;
}

export function relativeDays(days: number | null): string {
  if (days === null) return "—";
  if (days === 0) return "היום";
  if (days === 1) return "אתמול";
  if (days < 30) return `לפני ${days} ימים`;
  if (days < 365) return `לפני ${Math.round(days / 30)} חודשים`;
  return `לפני ${(days / 365).toFixed(1)} שנים`;
}

export const uid = () => (globalThis.crypto?.randomUUID ? globalThis.crypto.randomUUID() : `id-${Date.now()}-${Math.random().toString(36).slice(2)}`);

export function parseAmount(s: string): number | null {
  const clean = s.replace(/[,\s₪$€£]/g, "").replace("−", "-");
  if (clean === "" || clean === "-") return null;
  const n = Number(clean);
  return Number.isFinite(n) ? n : null;
}
