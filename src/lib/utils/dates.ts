import type { ISODate, Month } from "@/lib/domain/types";

const pad = (n: number) => String(n).padStart(2, "0");

export function toISODate(d: Date): ISODate {
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
}

/** Today's date in Israel (the household's calendar), as YYYY-MM-DD. */
export function todayIL(now: Date = new Date()): ISODate {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jerusalem", year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
  return parts as ISODate;
}

export function parseISO(d: ISODate): Date {
  const [y, m, day] = d.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, day));
}

export function addDays(d: ISODate, n: number): ISODate {
  const x = parseISO(d);
  x.setUTCDate(x.getUTCDate() + n);
  return toISODate(x);
}

export function addMonths(d: ISODate, n: number): ISODate {
  const x = parseISO(d);
  const day = x.getUTCDate();
  x.setUTCDate(1);
  x.setUTCMonth(x.getUTCMonth() + n);
  const last = new Date(Date.UTC(x.getUTCFullYear(), x.getUTCMonth() + 1, 0)).getUTCDate();
  x.setUTCDate(Math.min(day, last));
  return toISODate(x);
}

export function daysBetween(a: ISODate, b: ISODate): number {
  return Math.round((parseISO(b).getTime() - parseISO(a).getTime()) / 86_400_000);
}

export function monthOf(d: ISODate): Month {
  return d.slice(0, 7);
}

export function monthStart(m: Month): ISODate {
  return `${m}-01`;
}

export function monthEnd(m: Month): ISODate {
  const [y, mo] = m.split("-").map(Number);
  const last = new Date(Date.UTC(y, mo, 0)).getUTCDate();
  return `${m}-${pad(last)}`;
}

/** The last day of the previous month = the opening balance date of month m. */
export function monthOpening(m: Month): ISODate {
  return addDays(monthStart(m), -1);
}

export function addMonthToMonth(m: Month, n: number): Month {
  return monthOf(addMonths(monthStart(m), n));
}

export function monthsRange(from: Month, to: Month): Month[] {
  const out: Month[] = [];
  let m = from;
  let guard = 0;
  while (m <= to && guard++ < 1200) {
    out.push(m);
    m = addMonthToMonth(m, 1);
  }
  return out;
}

export function yearStart(d: ISODate): ISODate {
  return `${d.slice(0, 4)}-01-01`;
}

export function minDate(a: ISODate | null | undefined, b: ISODate | null | undefined): ISODate | null {
  if (!a) return b ?? null;
  if (!b) return a;
  return a < b ? a : b;
}

export type PeriodKey = "1W" | "1M" | "3M" | "6M" | "YTD" | "1Y" | "3Y" | "5Y" | "ALL" | "CUSTOM";

export const PERIOD_LABELS: Record<PeriodKey, string> = {
  "1W": "שבוע",
  "1M": "חודש",
  "3M": "3 חודשים",
  "6M": "חצי שנה",
  YTD: "מתחילת השנה",
  "1Y": "שנה",
  "3Y": "3 שנים",
  "5Y": "5 שנים",
  ALL: "כל התקופה",
  CUSTOM: "מותאם",
};

/** Resolve a period key to [from, to]. `earliest` bounds ALL. */
export function periodRange(key: PeriodKey, today: ISODate, earliest: ISODate | null, custom?: { from: ISODate; to: ISODate }): { from: ISODate; to: ISODate } {
  switch (key) {
    case "1W": return { from: addDays(today, -7), to: today };
    case "1M": return { from: addMonths(today, -1), to: today };
    case "3M": return { from: addMonths(today, -3), to: today };
    case "6M": return { from: addMonths(today, -6), to: today };
    case "YTD": return { from: addDays(yearStart(today), -1), to: today };
    case "1Y": return { from: addMonths(today, -12), to: today };
    case "3Y": return { from: addMonths(today, -36), to: today };
    case "5Y": return { from: addMonths(today, -60), to: today };
    case "CUSTOM": return custom ?? { from: addMonths(today, -12), to: today };
    case "ALL":
    default:
      return { from: earliest ?? addMonths(today, -12), to: today };
  }
}

/** Sample dates for a series between from and to (month ends, or days for short ranges). */
export function seriesDates(from: ISODate, to: ISODate): ISODate[] {
  const span = daysBetween(from, to);
  const out: ISODate[] = [];
  if (span <= 62) {
    const step = span <= 14 ? 1 : 2;
    for (let d = from; d <= to; d = addDays(d, step)) out.push(d);
  } else if (span <= 200) {
    for (let d = from; d <= to; d = addDays(d, 7)) out.push(d);
  } else {
    out.push(from);
    for (const m of monthsRange(monthOf(from), monthOf(to))) {
      const e = monthEnd(m);
      if (e > from && e < to) out.push(e);
    }
  }
  if (out[out.length - 1] !== to) out.push(to);
  return out;
}
