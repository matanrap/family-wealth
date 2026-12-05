"use client";
import * as React from "react";
import Link from "next/link";
import { motion } from "motion/react";
import { LineChart, Coins, PieChart, Globe2, ChevronLeft, Layers, Plus } from "lucide-react";
import { useWealth } from "@/components/providers/store";
import { Card, CardHeader, PageHeader, Badge, Table, Button, Segmented, EmptyState } from "@/components/ui/primitives";
import { Money, Delta, DataTag } from "@/components/ui/money";
import { AccountIcon } from "@/components/ui/icon";
import { Chart, useChartTheme } from "@/components/charts/chart";
import { donutOption, barOption, lineOption } from "@/components/charts/presets";
import { SplitBar, Stat, useSeries, FreshTag } from "@/components/features/widgets";
import { SECURITY_TYPE_META, currencyColor, CATEGORY_META } from "@/lib/domain/meta";
import { valuePortfolioLive, accountValueAt, type PositionValue } from "@/lib/finance/valuation";
import { periodPerformance } from "@/lib/finance/returns";
import { allFlows } from "@/lib/finance/flows";
import { fmtMoney, fmtPct, fmtDateTime } from "@/lib/utils/format";

const INV = ["portfolio", "fund", "crypto"] as const;

export default function InvestmentsPage() {
  const w = useWealth();
  const t = useChartTheme();
  const { live, index, today, range, kpis, view } = w;
  const [by, setBy] = React.useState<"type" | "currency" | "sector" | "country">("type");
  const series = useSeries();
  const flows = React.useMemo(() => allFlows(live), [live]);
  const accounts = live.accounts.filter((a) => (INV as readonly string[]).includes(a.category) && a.status === "active");
  const lines = kpis.nw.lines.filter((l) => (INV as readonly string[]).includes(l.account.category));
  const advanced = accounts.filter((a) => a.category === "portfolio" && a.portfolio_mode === "advanced");
  const positions: PositionValue[] = React.useMemo(() => advanced.flatMap((a) => valuePortfolioLive(a.id, live, today).positions), [advanced, live, today]);

  const totalCash = lines.reduce((s, l) => s + l.cash_ils * l.share, 0);
  const totalInv = lines.reduce((s, l) => s + l.invested_ils * l.share, 0);
  const total = lines.reduce((s, l) => s + (l.attributed ?? 0), 0);
  const perfs = accounts.map((a) => ({ a, p: periodPerformance(a, range.from, today, index, flows) }));
  const gain = perfs.reduce((s, x) => s + (x.p.gain ?? 0) * (lines.find((l) => l.account.id === x.a.id)?.share ?? 0), 0);
  const deposits = perfs.reduce((s, x) => s + (x.p.netFlow) * (lines.find((l) => l.account.id === x.a.id)?.share ?? 0), 0);

  const alloc = React.useMemo(() => {
    const m = new Map<string, { value: number; color: string }>();
    const keyOf = (p: PositionValue) => by === "type" ? SECURITY_TYPE_META[p.security?.type ?? "other"].label : by === "currency" ? p.security?.currency ?? "?" : by === "sector" ? p.security?.sector ?? "לא מסווג" : p.security?.country ?? "לא ידוע";
    const colorOf = (k: string, p: PositionValue) => by === "type" ? SECURITY_TYPE_META[p.security?.type ?? "other"].color : by === "currency" ? currencyColor(k) : undefined;
    const palette = ["#6366F1", "#3B82F6", "#06B6D4", "#10B981", "#84CC16", "#F59E0B", "#FB923C", "#F43F5E", "#A78BFA", "#EC4899"];
    for (const p of positions) {
      if (p.value_ils === null) continue;
      const k = keyOf(p);
      const e = m.get(k) ?? { value: 0, color: colorOf(k, p) ?? palette[m.size % palette.length] };
      e.value += p.value_ils; m.set(k, e);
    }
    return [...m.entries()].map(([name, v]) => ({ name, value: v.value, color: v.color })).sort((a, b) => b.value - a.value);
  }, [positions, by]);

  const invOption = React.useMemo(() => lineOption(t, series.map((p) => p.date), [
    { name: "מושקע", color: "#6366F1", data: series.map((p) => p.invested), area: true, stack: "i" },
    { name: "מזומן בתיקים ובחשבונות", color: "#06B6D4", data: series.map((p) => p.cash), area: true, stack: "i" },
  ], { legend: true }), [series, t]);

  const perAccount = barOption(t, perfs.map((x) => x.a.name), [{ name: "רווח בתקופה", color: (v: number) => (v >= 0 ? "#10B981" : "#F43F5E"), data: perfs.map((x) => x.p.gain) }], { horizontal: true });

  if (!accounts.length) return (<><PageHeader title="תיקי השקעות" icon={<LineChart className="h-5 w-5" />} /><Card><EmptyState icon={<LineChart className="h-6 w-6" />} title="אין עדיין תיקי השקעות" action={<Button onClick={() => w.ui.openAddAsset("portfolio")}><Plus className="h-4 w-4" />הוספת תיק</Button>} /></Card></>);

  return (
    <div className="space-y-5">
      <PageHeader title="תיקי השקעות" subtitle="תיקים, קופות גמל להשקעה וקריפטו" icon={<LineChart className="h-5 w-5" />} actions={<Button onClick={() => w.ui.openAddAsset("portfolio")}><Plus className="h-4 w-4" />תיק חדש</Button>} />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <Stat label="שווי כולל" value={<Money value={total} />} />
        <Stat label="מושקע בניירות ערך" value={<Money value={totalInv} />} sub={fmtPct((totalInv / (total || 1)) * 100, { digits: 1 })} />
        <Stat label="מזומן בתוך התיקים" value={<Money value={totalCash} />} sub={fmtPct((totalCash / (total || 1)) * 100, { digits: 1 })} />
        <Stat label="רווח בתקופה" value={<Delta value={gain} size="md" />} sub="שינוי בשווי פחות הפקדות נטו" />
        <Stat label="הפקדות נטו בתקופה" value={<span className="num">{fmtMoney(deposits, { sign: true })}</span>} />
      </div>

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
        <Card>
          <CardHeader title="מושקע מול מזומן לאורך זמן" subtitle="כל הנכסים הפיננסיים שאינם פנסיוניים" icon={<Layers className="h-4 w-4" />} />
          <div className="p-4 pt-2"><Chart option={invOption} height={300} ariaLabel="מושקע מול מזומן" /></div>
        </Card>
        <Card className="flex flex-col">
          <CardHeader title="מזומן מול מושקע בתיקים" icon={<Coins className="h-4 w-4" />} />
          <div className="p-4"><Chart option={donutOption(t, [{ name: "מושקע", value: totalInv, color: "#6366F1" }, { name: "מזומן", value: totalCash, color: "#06B6D4" }], { centerLabel: "שיעור מזומן", centerValue: fmtPct((totalCash / (total || 1)) * 100, { digits: 1 }) })} height={220} ariaLabel="מזומן מול מושקע" /></div>
          <div className="px-5 pb-5"><SplitBar parts={[{ label: "מושקע", value: totalInv, color: "#6366F1" }, { label: "מזומן", value: totalCash, color: "#06B6D4" }]} /></div>
        </Card>
      </div>

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {lines.map((l, i) => {
          const a = l.account;
          const live2 = a.portfolio_mode === "advanced" ? valuePortfolioLive(a.id, live, today) : null;
          const p = perfs.find((x) => x.a.id === a.id)!.p;
          const cashPct = (l.value_ils ?? 0) ? (l.cash_ils / (l.value_ils || 1)) * 100 : null;
          return (
            <motion.div key={a.id} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.04 }}>
              <Link href={a.category === "portfolio" ? `/investments/${a.id}` : `/accounts/${a.id}`} className="card card-hover block p-5">
                <div className="flex items-center gap-3">
                  <AccountIcon account={a} size={40} />
                  <div className="min-w-0 flex-1"><div className="truncate font-semibold">{a.name}</div><div className="text-xs text-fg-3">{CATEGORY_META[a.category].label}{a.institution ? ` · ${a.institution}` : ""}</div></div>
                  {a.category === "portfolio" && <Badge tone={a.portfolio_mode === "advanced" ? "violet" : "neutral"}>{a.portfolio_mode === "advanced" ? "מתקדם" : "פשוט"}</Badge>}
                </div>
                <div className="mt-4 flex items-end justify-between">
                  <div className="text-xl font-bold"><Money value={l.attributed} animate={false} /></div>
                  {p.md.value !== null ? <Delta pct={p.md.value * 100} size="xs" /> : <span className="text-[11px] text-fg-3">{p.md.reason}</span>}
                </div>
                {a.category === "portfolio" && (
                  <div className="mt-3">
                    <SplitBar height={8} parts={[{ label: "מושקע", value: l.invested_ils, color: "#6366F1" }, { label: "מזומן", value: l.cash_ils, color: "#06B6D4" }]} />
                    {a.cash_target_pct !== null && cashPct !== null && cashPct > a.cash_target_pct && <div className="mt-2"><Badge tone="gold">מזומן {fmtPct(cashPct, { digits: 0 })} מעל היעד ({a.cash_target_pct}%)</Badge></div>}
                  </div>
                )}
                <div className="mt-3 flex items-center justify-between border-t border-line pt-2.5 text-[11px] text-fg-3">
                  <span>{live2 ? `${live2.positions.length} פוזיציות` : `עודכן ${l.as_of ? l.as_of.split("-").reverse().join(".") : "—"}`}</span>
                  {live2?.as_of ? <span>מחירים: <span className="num">{fmtDateTime(live2.as_of)}</span></span> : <DataTag kind={view === "household" ? "manual" : "computed"} compact />}
                  <ChevronLeft className="h-4 w-4" />
                </div>
              </Link>
            </motion.div>
          );
        })}
      </div>

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <Card>
          <CardHeader title="פיזור הפוזיציות" subtitle="תיקים במצב מתקדם" icon={<PieChart className="h-4 w-4" />} action={<Segmented size="sm" value={by} onChange={setBy} options={[{ value: "type", label: "סוג" }, { value: "currency", label: "מטבע" }, { value: "sector", label: "סקטור" }, { value: "country", label: "מדינה" }]} />} />
          <div className="p-4">{alloc.length ? <Chart option={donutOption(t, alloc, { centerLabel: "פוזיציות", centerValue: fmtMoney(alloc.reduce((s, a) => s + a.value, 0), { compact: true }) })} height={280} ariaLabel="פיזור הפוזיציות" /> : <EmptyState icon={<Globe2 className="h-6 w-6" />} title="אין פוזיציות מפורטות" body="עברו למצב מתקדם בתיק כדי לנהל ניירות ערך." className="py-10" />}</div>
        </Card>
        <Card>
          <CardHeader title="רווח לפי חשבון בתקופה" icon={<LineChart className="h-4 w-4" />} />
          <div className="p-4 pt-2"><Chart option={perAccount} height={Math.max(220, perfs.length * 44)} ariaLabel="רווח לפי חשבון" /></div>
        </Card>
      </div>

      {positions.length > 0 && (
        <Card>
          <CardHeader title="כל הפוזיציות" subtitle="מחירים מ-Twelve Data (מושהים) · שערים מבנק ישראל" icon={<Layers className="h-4 w-4" />} />
          <Table className="mt-2">
            <thead><tr><th>נייר</th><th>כמות</th><th>מחיר</th><th>שווי ₪</th><th>רווח לא ממומש</th><th>שינוי יומי</th><th>משקל</th><th>עדכניות</th></tr></thead>
            <tbody>
              {[...positions].sort((a, b) => (b.value_ils ?? 0) - (a.value_ils ?? 0)).map((p) => (
                <tr key={p.holding.id}>
                  <td><div className="font-medium">{p.security?.symbol}</div><div className="max-w-[220px] truncate text-[11px] text-fg-3">{p.security?.name}</div></td>
                  <td className="num">{p.holding.quantity.toLocaleString("he-IL")}</td>
                  <td className="num">{p.price === null ? "—" : fmtMoney(p.price, { currency: p.security?.currency, digits: 2 })}</td>
                  <td className="num font-medium">{fmtMoney(p.value_ils)}</td>
                  <td>{p.unrealized_local !== null ? <Delta pct={p.unrealized_pct} size="xs" /> : "—"}</td>
                  <td>{p.day_change_ils !== null ? <Delta value={p.day_change_ils} size="xs" compact /> : "—"}</td>
                  <td className="num text-fg-3">{fmtPct(p.weight, { digits: 1 })}</td>
                  <td><FreshTag f={p.freshness} time={p.price_time} /></td>
                </tr>
              ))}
            </tbody>
          </Table>
        </Card>
      )}
    </div>
  );
}

