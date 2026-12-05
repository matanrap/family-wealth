"use client";
import * as React from "react";
import Link from "next/link";
import { motion } from "motion/react";
import { ArrowDownRight, ArrowUpRight, Globe2 } from "lucide-react";
import { useWealth } from "@/components/providers/store";
import { Sparkline } from "@/components/ui/money";
import { cn, fmtDate, fmtDateTime, fmtNumber } from "@/lib/utils/format";

const FRESH: Record<string, string> = { live: "בזמן אמת", delayed: "מושהה", close: "סגירה", stale: "מיושן", demo: "הדגמה" };
/** US benchmarks, tracked through ETFs on the free Twelve Data plan. */
const BENCH = [
  { key: "SPY", label: "S&P 500" },
  { key: "QQQ", label: "NASDAQ 100" },
  { key: "DIA", label: "Dow Jones" },
  { key: "IWM", label: "Russell 2000" },
];

interface Cell { key: string; label: string; value: number | null; chg: number | null; digits: number; badge: string; title: string; via?: string; history?: number[] | null; demo?: boolean }

/** Overview card: official FX (Bank of Israel) + the four main US benchmarks. Reads stored data only. */
export function MarketStrip() {
  const { market } = useWealth();
  const cells: Cell[] = [];
  for (const [cur, label, key] of [["USD", "דולר יציג", "USDILS"], ["EUR", "אירו יציג", "EURILS"]] as const) {
    const b = market.boiRates.find((r) => r.currency === cur);
    const q = market.quotes.find((x) => x.key === key);
    if (b) cells.push({ key, label, value: b.rate, chg: b.change_pct, digits: 3, badge: "בנק ישראל", title: `שער יציג רשמי · ${fmtDate(b.date)}` });
    else if (q) cells.push({ key, label: label.replace(" יציג", ""), value: q.price, chg: q.change_pct, digits: 3, badge: FRESH[q.freshness] ?? q.freshness, title: fmtDateTime(q.price_time), history: q.history?.map((h) => h.close), demo: q.freshness === "demo" });
  }
  for (const b of BENCH) {
    const q = market.quotes.find((x) => x.key === b.key);
    cells.push(q
      ? { key: b.key, label: b.label, value: q.price, chg: q.change_pct, digits: 2, badge: FRESH[q.freshness] ?? q.freshness, via: b.key, title: `לפי קרן הסל ${b.key} העוקבת אחר ${q.tracks ?? b.label} · ${FRESH[q.freshness] ?? ""} · ${fmtDateTime(q.price_time)}`, history: q.history?.map((h) => h.close), demo: q.freshness === "demo" }
      : { key: b.key, label: b.label, value: null, chg: null, digits: 2, badge: "ממתין לעדכון", via: b.key, title: "הנתון יתעדכן בסבב העדכון הבא של מחירי השוק" });
  }
  return (
    <section aria-label="שווקים" className="card p-4">
      <div className="mb-3 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-sm font-medium"><Globe2 className="h-4 w-4 text-gold" />שווקים ומטבעות</div>
        <Link href="/market" className="text-xs text-primary hover:underline">לכל נתוני השוק</Link>
      </div>
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 xl:grid-cols-6">
        {cells.map((c, i) => {
          const up = (c.chg ?? 0) >= 0;
          return (
            <motion.div key={c.key} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.05 + i * 0.04, duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
              className="rounded-2xl border border-line bg-surface-2/40 px-3 py-2.5" title={c.title} data-testid={`mkt-${c.key}`}>
              <div className="flex items-center justify-between gap-1">
                <span className="truncate text-xs text-fg-2">{c.label}</span>
                <span className={cn("shrink-0 rounded px-1 text-[9px]", c.demo ? "bg-gold/15 text-gold" : "bg-surface-2 text-fg-3")}>{c.badge}</span>
              </div>
              <div className="mt-1 flex items-end justify-between gap-2">
                <div>
                  <div className="num text-base font-semibold">{c.value === null ? "—" : fmtNumber(c.value, c.digits)}</div>
                  {c.chg !== null && <div className={cn("num inline-flex items-center text-[11px]", up ? "text-gain" : "text-loss")}>{up ? <ArrowUpRight className="h-3 w-3" /> : <ArrowDownRight className="h-3 w-3" />}{up ? "+" : "−"}{Math.abs(c.chg).toFixed(2)}%</div>}
                </div>
                {c.history && c.history.length > 2 && <Sparkline data={c.history} width={52} height={20} fill={false} color={up ? "var(--gain)" : "var(--loss)"} />}
              </div>
              {c.via && <div className="mt-1 text-[10px] text-fg-3">דרך תעודת סל {c.via}</div>}
            </motion.div>
          );
        })}
      </div>
    </section>
  );
}

const GROUPS: { k: string; label: string }[] = [
  { k: "us", label: "ארה״ב" }, { k: "global", label: "עולם" }, { k: "commodity", label: "סחורות" }, { k: "crypto", label: "קריפטו" },
];

/** Market page: every leading index, grouped, including ones still waiting for their first refresh. */
export function LeadingIndices() {
  const { market } = useWealth();
  const catalog = market.catalog ?? market.quotes.map((q) => ({ key: q.key, name: q.name, kind: q.kind, tracks: q.tracks, grp: q.kind === "fx" ? "fx" : "other", symbol: q.key }));
  const waiting = catalog.filter((c) => c.grp !== "fx" && !market.quotes.some((q) => q.key === c.key)).length;
  return (
    <section className="card p-5" aria-label="מדדים מובילים">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="flex items-center gap-2 font-semibold"><Globe2 className="h-4 w-4 text-gold" />מדדים מובילים</div>
          <div className="mt-0.5 text-xs text-fg-3">Twelve Data · מחירים מושהים או שערי סגירה · כל מדד לפי תעודת הסל העוקבת אחריו</div>
        </div>
        <div className="text-xs text-fg-3">
          {market.overviewAt ? <>עדכון אחרון: <span className="num">{fmtDateTime(market.overviewAt)}</span></> : "טרם עודכן"}
          {waiting > 0 && <span className="mr-2 text-gold">· {waiting} ממתינים לעדכון הראשון</span>}
        </div>
      </div>
      <div className="space-y-5">
        {GROUPS.map((g) => {
          const items = catalog.filter((c) => c.grp === g.k);
          if (!items.length) return null;
          return (
            <div key={g.k}>
              <div className="mb-2 text-[11px] font-semibold uppercase tracking-widest text-fg-3">{g.label}</div>
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
                {items.map((c, i) => {
                  const q = market.quotes.find((x) => x.key === c.key);
                  const up = (q?.change_pct ?? 0) >= 0;
                  return (
                    <motion.div key={c.key} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.03, duration: 0.3 }}
                      className="rounded-2xl border border-line bg-surface-2/40 px-3 py-2.5" data-testid={`idx-${c.key}`}
                      title={q ? `${c.kind === "etf" ? `לפי ${c.symbol}, העוקבת אחר ${c.tracks}` : c.name} · ${FRESH[q.freshness] ?? q.freshness} · ${fmtDateTime(q.price_time)}` : "יתעדכן בסבב העדכון הבא"}>
                      <div className="flex items-center justify-between gap-1">
                        <span className="truncate text-sm font-medium">{c.name}</span>
                        <span className={cn("shrink-0 rounded px-1 text-[9px]", q?.freshness === "demo" ? "bg-gold/15 text-gold" : "bg-surface-2 text-fg-3")}>{q ? FRESH[q.freshness] ?? q.freshness : "ממתין"}</span>
                      </div>
                      <div className="mt-1 flex items-end justify-between gap-2">
                        <div>
                          <div className="num text-base font-semibold">{q ? fmtNumber(q.price, q.price < 20 ? 3 : 2) : "—"}</div>
                          {q?.change_pct != null && <div className={cn("num inline-flex items-center text-[11px]", up ? "text-gain" : "text-loss")}>{up ? <ArrowUpRight className="h-3 w-3" /> : <ArrowDownRight className="h-3 w-3" />}{up ? "+" : "−"}{Math.abs(q.change_pct).toFixed(2)}%</div>}
                        </div>
                        {q?.history && q.history.length > 2 && <Sparkline data={q.history.map((h) => h.close)} width={56} height={22} fill={false} color={up ? "var(--gain)" : "var(--loss)"} />}
                      </div>
                      <div className="mt-1 truncate text-[10px] text-fg-3">{c.kind === "etf" ? `דרך ${c.symbol}` : c.kind === "crypto" ? "BTC/USD" : c.symbol}</div>
                    </motion.div>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
