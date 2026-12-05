import { ProviderError, type BoiInterest, type BoiRate, type CentralBankProvider } from "./types";
import { withBackoff } from "./quota";

/**
 * Bank of Israel — official public APIs (no key required).
 *  - https://boi.org.il/PublicApi/GetInterest          current policy rate + next decision
 *  - https://boi.org.il/PublicApi/GetExchangeRates     representative rates (unit-normalized here)
 *  - SDMX series database (edge.boi.org.il)            history:
 *       BR / MNT_RIB_BOI_D   — policy rate, daily
 *       EXR / RER_{CUR}_ILS  — representative exchange rate, daily
 * Response formats were verified against the live API on 2026-12-05.
 */
const API = "https://boi.org.il/PublicApi";
const SDMX = "https://edge.boi.org.il/FusionEdgeServer/sdmx/v2/data/dataflow/BOI.STATISTICS";

type Fetch = typeof fetch;

export class BankOfIsraelProvider implements CentralBankProvider {
  readonly name = "boi";
  constructor(private fetchImpl: Fetch = fetch) {}

  private async get(url: string, as: "json" | "text"): Promise<unknown> {
    return withBackoff(async () => {
      let res: Response;
      try {
        res = await this.fetchImpl(url, { cache: "no-store", headers: { Accept: as === "json" ? "application/json" : "text/csv" } });
      } catch {
        throw new ProviderError("שגיאת רשת בפנייה לבנק ישראל", "network");
      }
      if (!res.ok) throw new ProviderError(`בנק ישראל החזיר שגיאה ${res.status}`, res.status === 429 ? "rate_limited" : "bad_response", res.status);
      return as === "json" ? res.json() : res.text();
    }, { retries: 2, retryIf: (e) => e instanceof ProviderError && (e.kind === "network" || (e.status ?? 0) >= 500) });
  }

  async interest(): Promise<BoiInterest> {
    const b = (await this.get(`${API}/GetInterest`, "json")) as Record<string, unknown>;
    const rate = Number(b?.currentInterest);
    if (!Number.isFinite(rate)) throw new ProviderError("מבנה תשובה לא צפוי מבנק ישראל (ריבית)", "bad_response");
    const next = typeof b.nextInterestDate === "string" ? b.nextInterestDate.slice(0, 10) : null;
    return { currentInterest: rate, nextInterestDate: next, lastPublishedDate: typeof b.lastPublishedDate === "string" ? b.lastPublishedDate : null };
  }

  async exchangeRates(): Promise<BoiRate[]> {
    const b = (await this.get(`${API}/GetExchangeRates`, "json")) as { exchangeRates?: Record<string, unknown>[] };
    if (!Array.isArray(b?.exchangeRates)) throw new ProviderError("מבנה תשובה לא צפוי מבנק ישראל (שערים)", "bad_response");
    return b.exchangeRates
      .map((r) => {
        const raw = Number(r.currentExchangeRate);
        const unit = Number(r.unit ?? 1) || 1;
        return {
          currency: String(r.key), rawRate: raw, unit, rate: raw / unit,
          change_pct: r.currentChange === undefined ? null : Number(r.currentChange),
          date: typeof r.lastUpdate === "string" ? israelDate(r.lastUpdate) : new Date().toISOString().slice(0, 10),
        };
      })
      .filter((r) => Number.isFinite(r.rate) && r.rate > 0);
  }

  private async series(flow: string, code: string, start: string, end?: string) {
    const qs = new URLSearchParams({ startperiod: start, format: "csv" });
    if (end) qs.set("endperiod", end);
    const csv = (await this.get(`${SDMX}/${flow}/1.0/${code}?${qs}`, "text")) as string;
    return parseSdmxCsv(csv);
  }

  /** Policy-rate history, compressed to change points. Never derived from the current rate. */
  async interestHistory(start: string, end?: string) {
    const rows = await this.series("BR", "MNT_RIB_BOI_D", start, end);
    const out: { date: string; rate: number }[] = [];
    for (const r of rows) if (!out.length || out[out.length - 1].rate !== r.value) out.push({ date: r.date, rate: r.value });
    return out;
  }

  async fxHistory(currency: string, start: string, end?: string) {
    const rows = await this.series("EXR", `RER_${currency.toUpperCase()}_ILS`, start, end);
    return rows.map((r) => ({ date: r.date, rate: r.value }));
  }
}

export function parseSdmxCsv(csv: string): { date: string; value: number }[] {
  const lines = csv.trim().split(/\r?\n/);
  if (lines.length < 2) return [];
  const head = lines[0].split(",");
  const iT = head.indexOf("TIME_PERIOD"), iV = head.indexOf("OBS_VALUE"), iM = head.indexOf("UNIT_MULT");
  if (iT < 0 || iV < 0) throw new ProviderError("מבנה CSV לא צפוי ממאגר הסדרות של בנק ישראל", "bad_response");
  return lines.slice(1).map((l) => {
    const c = l.split(",");
    const mult = iM >= 0 ? Number(c[iM] || 0) : 0;
    return { date: c[iT], value: Number(c[iV]) * Math.pow(10, mult) };
  }).filter((r) => /^\d{4}-\d{2}-\d{2}$/.test(r.date) && Number.isFinite(r.value));
}

function israelDate(iso: string) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jerusalem", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(iso));
}

export function daysUntil(date: string | null, today = new Date()): number | null {
  if (!date) return null;
  const t = Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate());
  const [y, m, d] = date.split("-").map(Number);
  return Math.round((Date.UTC(y, m - 1, d) - t) / 86_400_000);
}
