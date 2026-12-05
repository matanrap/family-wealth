"use client";
import * as React from "react";
import Link from "next/link";
import { ArrowDownRight, ArrowUpRight, Landmark } from "lucide-react";
import { useWealth } from "@/components/providers/store";
import { Sparkline } from "@/components/ui/money";
import { cn, fmtDate, fmtDateTime, fmtNumber } from "@/lib/utils/format";
import { primeRate } from "@/lib/finance/loans";
import { daysUntil } from "@/lib/market/bank-of-israel";

const LEGACY: Record<string, string> = { SPX: "SPY", NDX: "QQQ", DJI: "DIA", RUT: "IWM" };
const FRESH: Record<string, string> = { live: "בזמן אמת", delayed: "מושהה", close: "סגירה", stale: "מיושן", demo: "הדגמה" };

/** Compact market strip. Reads stored data only — never triggers an API call on render. */
export function MarketTicker() {
  const { market, data, boiRate } = useWealth();
  // Older settings list the index symbols; the overview now tracks them through ETFs.
  const wanted = new Set(data.settings.market_tickers.map((k) => LEGACY[k] ?? k));
  const items = market.quotes.filter((q) => wanted.size === 0 || wanted.has(q.key) || ["SPY", "QQQ", "DIA", "IWM"].includes(q.key));
  // BOI representative rates override the demo FX quotes when available (official data)
  const boiUsd = market.boiRates.find((r) => r.currency === "USD");
  const boiEur = market.boiRates.find((r) => r.currency === "EUR");
  const next = market.interest?.next ?? null;
  const days = daysUntil(next);
  const cells = (
    <>
      {boiRate !== null && (
        <Link href="/market" className="flex shrink-0 items-center gap-2 px-4">
          <Landmark className="h-3.5 w-3.5 text-gold" />
          <span className="text-fg-3">ריבית בנק ישראל</span><b className="num text-fg">{boiRate.toFixed(2)}%</b>
          <span className="text-fg-3">פריים</span><b className="num text-fg">{primeRate(boiRate, data.settings.prime_spread).toFixed(2)}%</b>
          {next && <span className="text-fg-3">החלטה הבאה <span className="num">{fmtDate(next)}</span>{days !== null && days >= 0 ? ` (בעוד ${days} ימים)` : ""}</span>}
        </Link>
      )}
      {boiUsd && <FxCell label="דולר יציג" rate={boiUsd.rate} chg={boiUsd.change_pct} date={boiUsd.date} />}
      {boiEur && <FxCell label="אירו יציג" rate={boiEur.rate} chg={boiEur.change_pct} date={boiEur.date} />}
      {items.filter((q) => !(boiUsd && q.key === "USDILS") && !(boiEur && q.key === "EURILS")).map((q) => <QuoteCell key={q.key} q={q} />)}
    </>
  );
  if (!items.length && boiRate === null && !boiUsd) return null;
  return (
    <div className="no-print relative overflow-hidden border-b border-line bg-surface/40 text-xs" aria-label="נתוני שוק">
      <div className="pointer-events-none absolute inset-y-0 left-0 z-10 w-12 bg-gradient-to-r from-bg to-transparent" />
      <div className="pointer-events-none absolute inset-y-0 right-0 z-10 w-12 bg-gradient-to-l from-bg to-transparent" />
      <div className="ticker-track flex w-max items-center py-2" dir="rtl">
        {cells}
        <span aria-hidden className="flex items-center">{cells}</span>
      </div>
    </div>
  );
}

function FxCell({ label, rate, chg, date }: { label: string; rate: number; chg: number | null; date: string }) {
  const up = (chg ?? 0) >= 0;
  return (
    <Link href="/market" className="flex shrink-0 items-center gap-2 border-r border-line px-4" title={`בנק ישראל · שער יציג ${fmtDate(date)}`}>
      <span className="text-fg-3">{label}</span>
      <b className="num text-fg">{fmtNumber(rate, 4)}</b>
      {chg !== null && <span className={cn("num inline-flex items-center", up ? "text-gain" : "text-loss")}>{up ? <ArrowUpRight className="h-3 w-3" /> : <ArrowDownRight className="h-3 w-3" />}{Math.abs(chg).toFixed(2)}%</span>}
      <span className="rounded bg-surface-2 px-1 text-[9px] text-fg-3">בנק ישראל</span>
    </Link>
  );
}

function QuoteCell({ q }: { q: { key: string; name: string; kind: string; tracks: string | null; price: number; change_pct: number | null; price_time: string; freshness: string; history: { close: number }[] | null } }) {
  const prev = React.useRef(q.price);
  const [flash, setFlash] = React.useState<"" | "flash-up" | "flash-down">("");
  React.useEffect(() => {
    if (q.price !== prev.current) { setFlash(q.price > prev.current ? "flash-up" : "flash-down"); prev.current = q.price; const t = setTimeout(() => setFlash(""), 1300); return () => clearTimeout(t); }
  }, [q.price]);
  const up = (q.change_pct ?? 0) >= 0;
  return (
    <Link href="/market" className={cn("flex shrink-0 items-center gap-2 rounded-md border-r border-line px-4", flash)} title={`${q.kind === "etf" ? `קרן סל העוקבת אחר ${q.tracks}` : q.name} · ${FRESH[q.freshness] ?? q.freshness} · ${fmtDateTime(q.price_time)}`}>
      <span className="text-fg-2">{q.name}</span>
      {q.kind === "etf" && <span className="rounded bg-surface-2 px-1 text-[9px] text-fg-3">ETF</span>}
      <b className="num text-fg">{fmtNumber(q.price, q.price < 20 ? 4 : 2)}</b>
      {q.change_pct !== null && <span className={cn("num inline-flex items-center", up ? "text-gain" : "text-loss")}>{up ? <ArrowUpRight className="h-3 w-3" /> : <ArrowDownRight className="h-3 w-3" />}{Math.abs(q.change_pct).toFixed(2)}%</span>}
      {q.history && q.history.length > 2 && <Sparkline data={q.history.map((h) => h.close)} width={44} height={16} fill={false} color={up ? "var(--gain)" : "var(--loss)"} />}
      <span className={cn("rounded px-1 text-[9px]", q.freshness === "demo" ? "bg-gold/15 text-gold" : "bg-surface-2 text-fg-3")}>{FRESH[q.freshness] ?? q.freshness}</span>
    </Link>
  );
}
