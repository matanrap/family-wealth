/**
 * Trading sessions by exchange (local time). Holidays: add dates to
 * HOLIDAYS as YYYY-MM-DD per MIC; in addition the quote's own
 * `is_market_open` flag from the provider is authoritative when available.
 */

interface Session { tz: string; days: Record<number, [string, string] | null> }

const WEEKDAY_US: Session["days"] = { 0: null, 1: ["09:30", "16:00"], 2: ["09:30", "16:00"], 3: ["09:30", "16:00"], 4: ["09:30", "16:00"], 5: ["09:30", "16:00"], 6: null };
// TASE trades Monday–Friday since January 2026 (Friday is a shortened session).
const TASE: Session["days"] = { 0: null, 1: ["09:59", "17:25"], 2: ["09:59", "17:25"], 3: ["09:59", "17:25"], 4: ["09:59", "17:25"], 5: ["09:59", "13:50"], 6: null };
const EU: Session["days"] = { 0: null, 1: ["09:00", "17:30"], 2: ["09:00", "17:30"], 3: ["09:00", "17:30"], 4: ["09:00", "17:30"], 5: ["09:00", "17:30"], 6: null };

export const SESSIONS: Record<string, Session> = {
  XNYS: { tz: "America/New_York", days: WEEKDAY_US },
  XNAS: { tz: "America/New_York", days: WEEKDAY_US },
  XNGS: { tz: "America/New_York", days: WEEKDAY_US },
  ARCX: { tz: "America/New_York", days: WEEKDAY_US },
  BATS: { tz: "America/New_York", days: WEEKDAY_US },
  IEXG: { tz: "America/New_York", days: WEEKDAY_US },
  XTAE: { tz: "Asia/Jerusalem", days: TASE },
  XLON: { tz: "Europe/London", days: { ...EU, 1: ["08:00", "16:30"], 2: ["08:00", "16:30"], 3: ["08:00", "16:30"], 4: ["08:00", "16:30"], 5: ["08:00", "16:30"] } },
  XETR: { tz: "Europe/Berlin", days: EU },
  XPAR: { tz: "Europe/Paris", days: EU },
  XAMS: { tz: "Europe/Amsterdam", days: EU },
};

const EXCHANGE_TO_MIC: Record<string, string> = { NYSE: "XNYS", NASDAQ: "XNAS", TASE: "XTAE", LSE: "XLON", XETR: "XETR", "NYSE ARCA": "ARCX", CBOE: "BATS", IEX: "IEXG", Euronext: "XPAR" };

export const HOLIDAYS: Record<string, string[]> = {
  // e.g. XNYS: ["2026-12-25"], XTAE: [...]. Maintained manually; the provider flag covers gaps.
};

function localParts(now: Date, tz: string) {
  const f = new Intl.DateTimeFormat("en-US", { timeZone: tz, weekday: "short", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false });
  const p = Object.fromEntries(f.formatToParts(now).map((x) => [x.type, x.value]));
  const wd = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(p.weekday);
  return { wd, date: `${p.year}-${p.month}-${p.day}`, hm: `${p.hour === "24" ? "00" : p.hour}:${p.minute}` };
}

export function resolveMic(mic: string | null | undefined, exchange?: string | null): string | null {
  if (mic && SESSIONS[mic]) return mic;
  if (exchange && EXCHANGE_TO_MIC[exchange]) return EXCHANGE_TO_MIC[exchange];
  return mic ?? null;
}

export type MarketPhase = "open" | "closed_today" | "pre_open" | "weekend_or_holiday" | "unknown";

export function marketPhase(mic: string | null, now: Date = new Date()): MarketPhase {
  if (!mic || !SESSIONS[mic]) return "unknown";
  const s = SESSIONS[mic];
  const { wd, date, hm } = localParts(now, s.tz);
  if (HOLIDAYS[mic]?.includes(date)) return "weekend_or_holiday";
  const day = s.days[wd];
  if (!day) return "weekend_or_holiday";
  if (hm < day[0]) return "pre_open";
  if (hm > day[1]) return "closed_today";
  return "open";
}

/**
 * Should a symbol be refreshed now? During the session: yes (subject to
 * interval). After the close: once, to capture the close. Weekends,
 * holidays and pre-open: no — the last close is still current.
 */
export function needsRefresh(mic: string | null, lastFetched: Date | null, now: Date = new Date(), intervalMin = 60): boolean {
  const phase = marketPhase(mic, now);
  if (!lastFetched) return true;
  const ageMin = (now.getTime() - lastFetched.getTime()) / 60000;
  if (phase === "open") return ageMin >= intervalMin - 1;
  if (phase === "closed_today") {
    const s = mic ? SESSIONS[mic] : null;
    if (!s) return ageMin >= 24 * 60;
    const { wd } = localParts(now, s.tz);
    const close = s.days[wd]![1];
    const fetchedLocal = localParts(lastFetched, s.tz);
    const nowLocal = localParts(now, s.tz);
    // refresh if the last fetch happened before today's close
    return fetchedLocal.date !== nowLocal.date || fetchedLocal.hm <= close;
  }
  if (phase === "unknown") return ageMin >= intervalMin;
  return ageMin >= 72 * 60; // weekend / holiday: a sanity refresh at most every 3 days
}
