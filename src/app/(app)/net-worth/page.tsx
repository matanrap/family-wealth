"use client";
import * as React from "react";
import { TrendingUp, Layers, Droplets, CalendarRange } from "lucide-react";
import { useWealth, viewLabel } from "@/components/providers/store";
import { Card, CardHeader, PageHeader, Segmented, Table, Badge } from "@/components/ui/primitives";
import { Money, Delta } from "@/components/ui/money";
import { Chart, useChartTheme } from "@/components/charts/chart";
import { lineOption, heatmapOption, barOption } from "@/components/charts/presets";
import { AllocationCard, useSeries, Stat, DataQualityNote } from "@/components/features/widgets";
import { CATEGORY_META, CATEGORY_ORDER, LIQUIDITY_META } from "@/lib/domain/meta";
import type { AccountCategory } from "@/lib/domain/types";
import { fmtDate, fmtMonth, fmtMoney, fmtPct } from "@/lib/utils/format";

export default function NetWorthPage() {
  const w = useWealth();
  const t = useChartTheme();
  const { kpis, live, view } = w;
  const nw = kpis.nw;
  const series = useSeries();
  const [mode, setMode] = React.useState<"category" | "group" | "liquidity">("category");
  const dates = series.map((p) => p.date);

  const stacked = React.useMemo(() => {
    if (mode === "liquidity") return lineOption(t, dates, [
      { name: "נזיל", color: "#06B6D4", data: series.map((p) => p.liquid), area: true, stack: "s" },
      { name: "לא נזיל", color: "#A78BFA", data: series.map((p) => p.illiquid), area: true, stack: "s" },
    ], { legend: true });
    if (mode === "group") return lineOption(t, dates, [
      { name: "מזומן", color: "#06B6D4", data: series.map((p) => p.cash), area: true, stack: "s" },
      { name: "השקעות", color: "#6366F1", data: series.map((p) => p.invested), area: true, stack: "s" },
      { name: "פנסיוני", color: "#A78BFA", data: series.map((p) => p.pension), area: true, stack: "s" },
      { name: "אחר", color: "#FB923C", data: series.map((p) => p.assets - p.cash - p.invested - p.pension), area: true, stack: "s" },
    ], { legend: true });
    const cats = CATEGORY_ORDER.filter((c) => series.some((p) => p.byCategory[c] > 0));
    return lineOption(t, dates, cats.map((c) => ({ name: CATEGORY_META[c].label, color: CATEGORY_META[c].color, data: series.map((p) => p.byCategory[c]), area: true, stack: "s", width: 1.2 })), { legend: true, zoom: series.length > 24 });
  }, [mode, series, t]); // eslint-disable-line react-hooks/exhaustive-deps

  const heat = React.useMemo(() => heatmapOption(t, kpis.months.map((m) => ({ year: m.month.slice(0, 4), month: Number(m.month.slice(5)), value: m.change })), { money: true }), [kpis.months, t]);
  const yearly = React.useMemo(() => {
    const years = [...new Set(kpis.months.map((m) => m.month.slice(0, 4)))];
    return barOption(t, years, [{ name: "שינוי שנתי", color: (v: number) => (v >= 0 ? "#10B981" : "#F43F5E"), data: years.map((y) => kpis.months.filter((m) => m.month.startsWith(y)).reduce((a, m) => a + m.change, 0)) }]);
  }, [kpis.months, t]);

  const first = series[0];
  const best = [...kpis.months].sort((a, b) => b.change - a.change)[0];
  const worst = [...kpis.months].sort((a, b) => a.change - b.change)[0];

  return (
    <div className="space-y-5">
      <PageHeader title="ההון שלי" subtitle={`שווי נקי · ${viewLabel(live, view)} · נכון ל-${fmtDate(w.today)}`} icon={<TrendingUp className="h-5 w-5" />} />
      <DataQualityNote nw={nw} />
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-6">
        <Stat label="שווי נקי" value={<Money value={nw.netWorth} />} sub={first ? <Delta value={nw.netWorth - first.netWorth} size="xs" compact /> : undefined} />
        <Stat label="סך נכסים" value={<Money value={nw.assets} />} />
        <Stat label="סך התחייבויות" value={<Money value={nw.liabilities} className="text-loss" />} />
        <Stat label="הון נזיל" value={<Money value={nw.liquid} />} sub={`${fmtPct((nw.liquid / (nw.assets || 1)) * 100, { digits: 0 })} מהנכסים`} />
        <Stat label="הון פיננסי" value={<Money value={nw.financial} />} sub="ללא נדל״ן, רכב ועסקים" />
        <Stat label="הון עצמי בדירה" value={<Money value={nw.homeEquity} />} />
      </div>

      <Card>
        <CardHeader title="הרכב ההון לאורך זמן" icon={<Layers className="h-4 w-4" />} action={<Segmented size="sm" value={mode} onChange={setMode} options={[{ value: "category", label: "קטגוריות" }, { value: "group", label: "קבוצות" }, { value: "liquidity", label: "נזילות" }]} />} />
        <div className="p-4 pt-2"><Chart option={stacked} height={360} ariaLabel="הרכב ההון לאורך זמן" /></div>
      </Card>

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]">
        <AllocationCard nw={nw} />
        <Card>
          <CardHeader title="מפת חום — שינוי חודשי" subtitle="ירוק = עלייה, אדום = ירידה" icon={<CalendarRange className="h-4 w-4" />} />
          <div className="p-4 pt-2"><Chart option={heat} height={Math.max(160, 70 + new Set(kpis.months.map((m) => m.month.slice(0, 4))).size * 46)} ariaLabel="מפת חום של שינוי חודשי" /></div>
          <div className="grid grid-cols-2 gap-3 px-5 pb-5">
            {best && <Stat label="החודש הטוב ביותר" value={<span className="num text-gain">{fmtMoney(best.change, { sign: true })}</span>} sub={fmtMonth(best.month)} />}
            {worst && <Stat label="החודש החלש ביותר" value={<span className="num text-loss">{fmtMoney(worst.change, { sign: true })}</span>} sub={fmtMonth(worst.month)} />}
          </div>
        </Card>
      </div>

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
        <Card>
          <CardHeader title="פירוט לפי קטגוריה" icon={<Layers className="h-4 w-4" />} />
          <Table>
            <thead><tr><th>קטגוריה</th><th>שווי</th><th>שיעור</th><th>בתחילת התקופה</th><th>שינוי</th></tr></thead>
            <tbody>
              {CATEGORY_ORDER.filter((c) => nw.byCategory[c] !== 0 || (first?.byCategory[c] ?? 0) !== 0).map((c: AccountCategory) => (
                <tr key={c}>
                  <td><span className="flex items-center gap-2"><i className="h-2.5 w-2.5 rounded-[3px]" style={{ background: CATEGORY_META[c].color }} />{CATEGORY_META[c].label}</span></td>
                  <td className="num font-medium">{fmtMoney(nw.byCategory[c])}</td>
                  <td className="num text-fg-3">{fmtPct((nw.byCategory[c] / (nw.assets || 1)) * 100, { digits: 1 })}</td>
                  <td className="num text-fg-3">{first ? fmtMoney(first.byCategory[c]) : "—"}</td>
                  <td>{first ? <Delta value={nw.byCategory[c] - first.byCategory[c]} size="xs" compact /> : "—"}</td>
                </tr>
              ))}
              <tr className="font-semibold"><td>התחייבויות</td><td className="num text-loss">{fmtMoney(-nw.liabilities)}</td><td /><td className="num text-fg-3">{first ? fmtMoney(-first.liabilities) : "—"}</td><td>{first ? <Delta value={-(nw.liabilities - first.liabilities)} size="xs" compact /> : "—"}</td></tr>
            </tbody>
          </Table>
        </Card>
        <div className="space-y-5">
          <Card>
            <CardHeader title="שינוי שנתי" icon={<TrendingUp className="h-4 w-4" />} />
            <div className="p-4 pt-2"><Chart option={yearly} height={200} ariaLabel="שינוי שנתי בשווי הנקי" /></div>
          </Card>
          <Card>
            <CardHeader title="לפי נזילות" icon={<Droplets className="h-4 w-4" />} />
            <ul className="space-y-2 p-5 text-sm">
              {(Object.keys(LIQUIDITY_META) as (keyof typeof LIQUIDITY_META)[]).map((k) => (
                <li key={k} className="flex items-center justify-between"><span className="flex items-center gap-2"><i className="h-2.5 w-2.5 rounded-full" style={{ background: LIQUIDITY_META[k].color }} />{LIQUIDITY_META[k].label}</span><span className="num">{fmtMoney(nw.byLiquidity[k])}</span></li>
              ))}
            </ul>
            {series.some((p) => p.incomplete) && <div className="px-5 pb-4"><Badge tone="gold">חלק מהנקודות בגרף חסרות נתונים לחלק מהחשבונות</Badge></div>}
          </Card>
        </div>
      </div>
    </div>
  );
}
