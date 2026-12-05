"use client";
import * as React from "react";
import Link from "next/link";
import { motion } from "motion/react";
import { ChevronLeft, Info } from "lucide-react";
import type { AccountCategory, ISODate } from "@/lib/domain/types";
import { CATEGORY_META, CATEGORY_ORDER, LIQUIDITY_META } from "@/lib/domain/meta";
import { netWorthSeries, type NetWorthBreakdown, type SeriesPoint } from "@/lib/finance/networth";
import { seriesDates } from "@/lib/utils/dates";
import { cn, fmtDateTime, fmtMoney, fmtPct } from "@/lib/utils/format";
import { useWealth } from "@/components/providers/store";
import { Badge, Card, CardHeader, Segmented } from "@/components/ui/primitives";
import { DataTag, Delta, Money, Sparkline, type DataKind } from "@/components/ui/money";
import { Chart, useChartTheme } from "@/components/charts/chart";
import { donutOption, treemapOption, type Slice } from "@/components/charts/presets";

/** Net worth series for the selected period and view (memoized). */
export function useSeries(range?: { from: ISODate; to: ISODate }): SeriesPoint[] {
  const w = useWealth();
  const r = range ?? w.range;
  return React.useMemo(() => netWorthSeries(w.live, w.index, seriesDates(r.from, r.to), w.view), [w.live, w.index, r.from, r.to, w.view]);
}

export function KpiCard({ label, value, delta, deltaPct, spark, color = "#3B82F6", icon, href, hint, kind, format = "money", index = 0, invert }: {
  label: string; value: number | null; delta?: number | null; deltaPct?: number | null; spark?: number[]; color?: string; icon?: React.ReactNode;
  href?: string; hint?: string; kind?: DataKind; format?: "money" | "pct" | "months" | "ratio"; index?: number; invert?: boolean;
}) {
  const shown = format === "money" ? <Money value={value} /> : format === "pct" ? <span className="num">{fmtPct(value === null ? null : value * 100, { digits: 1 })}</span>
    : format === "months" ? <span className="num">{value === null ? "—" : `${value.toFixed(1)}`}<span className="mr-1 text-sm font-normal text-fg-3">חודשים</span></span>
    : <span className="num">{value === null ? "—" : value.toFixed(2)}</span>;
  const body = (
    <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: index * 0.04, duration: 0.4 }}
      className="card card-hover group relative h-full overflow-hidden p-4">
      <div aria-hidden className="pointer-events-none absolute -left-10 -top-10 h-28 w-28 rounded-full opacity-[0.12] blur-2xl transition-opacity group-hover:opacity-25" style={{ background: color }} />
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-2 text-xs font-medium text-fg-3">
          {icon && <span className="flex h-7 w-7 items-center justify-center rounded-lg" style={{ background: `color-mix(in srgb, ${color} 15%, transparent)`, color }}>{icon}</span>}
          <span className="leading-tight">{label}</span>
          {hint && <span title={hint}><Info className="h-3 w-3 opacity-60" /></span>}
        </div>
        {href && <ChevronLeft className="h-4 w-4 text-fg-3 opacity-0 transition group-hover:opacity-100" />}
      </div>
      <div className="mt-3 text-[22px] font-bold leading-none tracking-tight text-fg">{shown}</div>
      <div className="mt-3 flex items-end justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          {(delta !== undefined || deltaPct !== undefined) && <Delta value={delta} pct={deltaPct} size="xs" compact invert={invert} />}
          {kind && <DataTag kind={kind} compact />}
        </div>
        {spark && spark.length > 1 && <Sparkline data={spark} color={color} width={84} height={30} />}
      </div>
    </motion.div>
  );
  return href ? <Link href={href} className="block h-full rounded-[1.25rem]">{body}</Link> : body;
}

/** Category allocation as donut or treemap. */
export function AllocationCard({ nw, title = "פיזור נכסים", className }: { nw: NetWorthBreakdown; title?: string; className?: string }) {
  const t = useChartTheme();
  const [mode, setMode] = React.useState<"donut" | "treemap" | "liquidity">("donut");
  const slices: Slice[] = CATEGORY_ORDER.filter((c) => nw.byCategory[c] > 0).map((c) => ({ name: CATEGORY_META[c].label, value: nw.byCategory[c], color: CATEGORY_META[c].color, key: c }));
  const liq: Slice[] = (Object.keys(LIQUIDITY_META) as (keyof typeof LIQUIDITY_META)[]).filter((k) => nw.byLiquidity[k] > 0).map((k) => ({ name: LIQUIDITY_META[k].label, value: nw.byLiquidity[k], color: LIQUIDITY_META[k].color }));
  const option = React.useMemo(() => {
    if (mode === "treemap") {
      return treemapOption(t, slices.map((s) => ({
        name: s.name, value: s.value, color: s.color,
        children: nw.lines.filter((l) => l.account.category === (s.key as AccountCategory) && (l.attributed ?? 0) > 0).map((l) => ({ name: l.account.name, value: l.attributed ?? 0 })),
      })));
    }
    const data = mode === "donut" ? slices : liq;
    return donutOption(t, data, { centerLabel: "סך נכסים", centerValue: fmtMoney(nw.assets, { compact: true }) });
  }, [mode, t, nw]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <Card className={cn("flex flex-col", className)}>
      <CardHeader title={title} subtitle="לפי קטגוריה · מטבע בסיס ₪" action={<Segmented size="sm" value={mode} onChange={setMode} options={[{ value: "donut", label: "קטגוריה" }, { value: "liquidity", label: "נזילות" }, { value: "treemap", label: "מפה" }]} />} />
      <div className="grid flex-1 items-center gap-2 p-4 md:grid-cols-[1fr_auto]">
        <Chart option={option} height={260} ariaLabel={title} />
        {mode !== "treemap" && (
          <ul className="min-w-[180px] space-y-1.5 text-sm">
            {(mode === "donut" ? slices : liq).map((s) => (
              <li key={s.name} className="flex items-center justify-between gap-4">
                <span className="flex items-center gap-2 text-fg-2"><i className="h-2.5 w-2.5 rounded-[3px]" style={{ background: s.color }} />{s.name}</span>
                <span className="num text-xs text-fg-3">{fmtPct((s.value / (nw.assets || 1)) * 100, { digits: 1 })}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </Card>
  );
}

/** Segmented horizontal split bar (e.g. cash vs invested). */
export function SplitBar({ parts, height = 12 }: { parts: { label: string; value: number; color: string }[]; height?: number }) {
  const total = parts.reduce((a, p) => a + Math.max(0, p.value), 0) || 1;
  return (
    <div>
      <div className="flex w-full overflow-hidden rounded-full bg-surface-3" style={{ height }}>
        {parts.map((p, i) => (
          <motion.div key={p.label} initial={{ width: 0 }} animate={{ width: `${(Math.max(0, p.value) / total) * 100}%` }} transition={{ duration: 1, delay: i * 0.08, ease: [0.2, 0.8, 0.2, 1] }} style={{ background: p.color }} title={`${p.label}: ${fmtMoney(p.value)}`} />
        ))}
      </div>
      <div className="mt-3 flex flex-wrap gap-x-5 gap-y-2 text-xs">
        {parts.map((p) => (
          <span key={p.label} className="flex items-center gap-1.5 text-fg-2"><i className="h-2.5 w-2.5 rounded-[3px]" style={{ background: p.color }} />{p.label}<b className="num font-semibold text-fg">{fmtMoney(p.value, { compact: true })}</b><span className="num text-fg-3">{fmtPct((p.value / total) * 100, { digits: 0 })}</span></span>
        ))}
      </div>
    </div>
  );
}

export function Stat({ label, value, sub, className }: { label: string; value: React.ReactNode; sub?: React.ReactNode; className?: string }) {
  return (
    <div className={cn("rounded-2xl border border-line bg-surface-2/40 p-3", className)}>
      <div className="text-[11px] text-fg-3">{label}</div>
      <div className="mt-1 text-lg font-semibold text-fg">{value}</div>
      {sub && <div className="mt-0.5 text-[11px] text-fg-3">{sub}</div>}
    </div>
  );
}

/** Banner listing accounts with missing/stale values so totals are never silently wrong. */
export function DataQualityNote({ nw }: { nw: NetWorthBreakdown }) {
  if (!nw.missing.length && !nw.stale.length) return null;
  return (
    <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-gold/25 bg-gold/[0.07] px-4 py-2.5 text-xs text-fg-2">
      <DataTag kind="stale" compact />
      {nw.stale.length > 0 && <span>ערכים מיושנים ({nw.stale.length}): {nw.stale.map((l) => l.account.name).join(", ")}.</span>}
      {nw.missing.length > 0 && <span>חסרים ערכים ({nw.missing.length}): {nw.missing.map((l) => l.account.name).join(", ")} — לא נכללו בסכום.</span>}
    </div>
  );
}

/** Honest price freshness label — never claims real-time unless the provider says so. */
export function FreshTag({ f, time }: { f: string; time: string | null }) {
  const map: Record<string, { l: string; tone: "gain" | "gold" | "neutral" | "loss" | "primary" }> = {
    live: { l: "בזמן אמת", tone: "gain" }, delayed: { l: "מושהה", tone: "primary" }, close: { l: "שער סגירה", tone: "neutral" }, stale: { l: "מיושן", tone: "gold" }, manual: { l: "ידני", tone: "neutral" }, missing: { l: "חסר מחיר", tone: "loss" },
  };
  const m = map[f] ?? map.missing;
  return <span title={time ? fmtDateTime(time) : undefined}><Badge tone={m.tone}>{m.l}</Badge></span>;
}
