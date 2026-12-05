"use client";
import * as React from "react";
import Link from "next/link";
import { motion } from "motion/react";
import { TrendingUp, Wallet, PiggyBank, Percent, ShieldCheck, Coins, Landmark, LineChart, Sparkles, CreditCard, Target, ArrowLeftRight, Users, Lightbulb, RefreshCcw, ChevronLeft, CalendarClock } from "lucide-react";
import { useWealth, viewLabel } from "@/components/providers/store";
import { Card, CardHeader, Segmented, Button, Progress, Badge, EmptyState } from "@/components/ui/primitives";
import { Money, Delta, DataTag } from "@/components/ui/money";
import { AccountIcon } from "@/components/ui/icon";
import { Chart, useChartTheme, ils } from "@/components/charts/chart";
import { lineOption, barOption } from "@/components/charts/presets";
import { KpiCard, AllocationCard, SplitBar, useSeries, DataQualityNote } from "@/components/features/widgets";
import { InsightList } from "@/components/features/insights";
import { MarketStrip } from "@/components/features/market-strip";
import { goalProgress } from "@/lib/finance/goals";
import { netWorthAt } from "@/lib/finance/networth";
import { PERIOD_LABELS } from "@/lib/utils/dates";
import { fmtDate, fmtDateTime, fmtMonth, fmtPct, fmtMoney } from "@/lib/utils/format";

function greeting(d = new Date()) {
  const h = Number(new Intl.DateTimeFormat("en-GB", { hour: "numeric", hour12: false, timeZone: "Asia/Jerusalem" }).format(d));
  return h >= 5 && h < 12 ? "בוקר טוב" : h < 17 ? "צהריים טובים" : h < 21 ? "ערב טוב" : "לילה טוב";
}
function familyName(n: string) {
  const t = n.trim();
  return !t ? "משפחה יקרה" : t.startsWith("משפחת") || t.startsWith("משק") ? t : `משפחת ${t}`;
}
function HeroWave() {
  return (
    <svg aria-hidden viewBox="0 0 1200 160" preserveAspectRatio="none" className="pointer-events-none absolute inset-x-0 bottom-0 h-28 w-full opacity-70">
      <defs>
        <linearGradient id="hw1" x1="0" x2="1"><stop offset="0" stopColor="var(--gold)" stopOpacity="0" /><stop offset=".5" stopColor="var(--gold)" stopOpacity=".35" /><stop offset="1" stopColor="var(--gold)" stopOpacity="0" /></linearGradient>
        <linearGradient id="hw2" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="var(--primary)" stopOpacity=".10" /><stop offset="1" stopColor="var(--primary)" stopOpacity="0" /></linearGradient>
      </defs>
      <path d="M0 110 C 180 60, 320 150, 520 100 S 860 40, 1200 90 V160 H0 Z" fill="url(#hw2)" />
      <path d="M0 110 C 180 60, 320 150, 520 100 S 860 40, 1200 90" fill="none" stroke="url(#hw1)" strokeWidth="1.5" />
      <path d="M0 130 C 220 95, 380 160, 600 122 S 940 80, 1200 116" fill="none" stroke="url(#hw1)" strokeOpacity=".5" strokeWidth="1" />
    </svg>
  );
}

export default function OverviewPage() {
  const w = useWealth();
  const t = useChartTheme();
  const { kpis, live, index, view, range, today } = w;
  const nw = kpis.nw;
  const series = useSeries();
  const [chartMode, setChartMode] = React.useState<"nw" | "split" | "liquid">("nw");

  const first = series[0];
  const periodChange = first ? nw.netWorth - first.netWorth : null;
  const periodPct = first && first.netWorth ? (periodChange! / Math.abs(first.netWorth)) * 100 : null;
  const spark = series.map((p) => p.netWorth);
  const months = kpis.months.slice(-12);
  const owners = live.owners;

  const nwOption = React.useMemo(() => {
    const dates = series.map((p) => p.date);
    if (chartMode === "split") return lineOption(t, dates, [
      { name: "נכסים", color: "#10B981", data: series.map((p) => p.assets), area: true },
      { name: "התחייבויות", color: "#DC2626", data: series.map((p) => -p.liabilities), area: true },
      { name: "שווי נקי", color: "#3B82F6", data: series.map((p) => p.netWorth), width: 3 },
    ], { legend: true, zoom: series.length > 24 });
    if (chartMode === "liquid") return lineOption(t, dates, [
      { name: "נזיל", color: "#06B6D4", data: series.map((p) => p.liquid), area: true, stack: "l" },
      { name: "לא נזיל", color: "#A78BFA", data: series.map((p) => p.illiquid), area: true, stack: "l" },
    ], { legend: true });
    return lineOption(t, dates, [{ name: "שווי נקי", color: "#3B82F6", data: series.map((p) => p.netWorth), area: true, width: 3 }], { yMin: "dataMin", zoom: series.length > 24 });
  }, [series, chartMode, t]);

  const growthOption = React.useMemo(() => barOption(t, months.map((m) => m.month), [
    { name: "חיסכון", color: "#06B6D4", data: months.map((m) => m.savings ?? 0), stack: "g" },
    { name: "הפרשות", color: "#A78BFA", data: months.map((m) => m.contributions.total), stack: "g" },
    { name: "תשואה ושערוך", color: (v: number) => (v >= 0 ? "#10B981" : "#F43F5E"), data: months.map((m) => m.investmentGain + m.revaluation + m.fxEffect), stack: "g" },
    { name: "פער לא מוסבר", color: "#64748B", data: months.map((m) => m.unexplained ?? 0), stack: "g" },
  ], { legend: true, labelFmt: (c) => fmtMonth(c, true) }), [months, t]);

  const ownerOption = React.useMemo(() => {
    const dates = series.map((p) => p.date);
    return lineOption(t, dates, owners.map((o) => ({ name: o.display_name, color: o.color, data: series.map((p) => p.byOwner[o.id] ?? 0), width: 2.4 })), { legend: true });
  }, [series, owners, t]);

  // top movers over the selected period
  const startNw = React.useMemo(() => netWorthAt(live, index, range.from, view), [live, index, range.from, view]);
  const movers = React.useMemo(() => nw.lines
    .map((l) => { const s = startNw.lines.find((x) => x.account.id === l.account.id); return { l, change: l.attributed !== null && s?.attributed != null ? l.attributed - s.attributed : null }; })
    .filter((m) => m.change !== null && Math.abs(m.change) > 0.5)
    .sort((a, b) => Math.abs(b.change!) - Math.abs(a.change!)).slice(0, 6), [nw, startNw]);

  const goals = live.goals.filter((g) => g.status !== "paused").map((g) => goalProgress(g, live, nw, today)).sort((a, b) => a.goal.priority - b.goal.priority).slice(0, 4);
  const lastMonth = kpis.months[kpis.months.length - 1];

  if (!live.accounts.length) {
    return <Card><EmptyState icon={<Wallet className="h-6 w-6" />} title="עדיין אין נכסים" body="הוסיפו חשבון ראשון כדי לראות את התמונה הפיננסית." action={<Button onClick={() => w.ui.openAddAsset()}>הוספת נכס</Button>} /></Card>;
  }

  return (
    <div className="space-y-5">
      {/* ---------------- HERO ---------------- */}
      <section className="card relative overflow-hidden p-6 sm:p-8">
        <div aria-hidden className="pointer-events-none absolute inset-0 bg-[radial-gradient(700px_260px_at_85%_0%,color-mix(in_srgb,var(--gold)_16%,transparent),transparent_70%),radial-gradient(500px_220px_at_10%_100%,rgba(59,130,246,0.12),transparent_70%)]" />
        <HeroWave />
        <div className="relative grid gap-6 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)] lg:items-center">
          <div>
            <h1 className="text-xl font-semibold sm:text-2xl">{greeting()}, {familyName(live.household.name)} <span aria-hidden>👋</span></h1>
            <div className="mt-1 flex flex-wrap items-center gap-2 text-sm text-fg-3">
              <span>הנה התמונה הפיננסית שלכם · {viewLabel(live, view)}</span>
              <span className="h-1 w-1 rounded-full bg-fg-3" />
              <span className="num">{fmtDate(today)}</span>
              {w.mode === "demo" && <Badge tone="gold">נתוני הדגמה</Badge>}
            </div>
            <div className="relative mt-5 inline-block rounded-2xl border border-gold/40 bg-gradient-to-l from-gold/12 via-gold/5 to-transparent px-5 py-4 shadow-[0_0_0_1px_color-mix(in_srgb,var(--gold)_12%,transparent),0_18px_50px_-24px_color-mix(in_srgb,var(--gold)_55%,transparent)]">
              <div className="text-xs font-medium text-gold">שווי נקי</div>
              <div className="mt-1 text-[40px] font-extrabold leading-none tracking-tight sm:text-[52px]">
                <Money value={nw.netWorth} className="bg-gradient-to-l from-gold-2 via-fg to-fg bg-clip-text text-transparent" />
              </div>
            </div>
            <div className="mt-4 flex flex-wrap items-center gap-2">
              <Delta value={periodChange} pct={periodPct} size="md" />
              <span className="text-sm text-fg-3">{PERIOD_LABELS[w.period]}</span>
            </div>
            <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
              {[
                { l: "סך נכסים", v: nw.assets, c: "text-gain" },
                { l: "התחייבויות", v: -nw.liabilities, c: "text-loss" },
                { l: "הון נזיל", v: nw.liquid, c: "text-cyan-400" },
                { l: "צמיחה החודש", v: kpis.monthGrowth, c: (kpis.monthGrowth ?? 0) >= 0 ? "text-gain" : "text-loss" },
              ].map((s, i) => (
                <motion.div key={s.l} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.15 + i * 0.05 }} className="rounded-2xl border border-line bg-surface-2/50 px-3 py-2.5">
                  <div className="text-[11px] text-fg-3">{s.l}</div>
                  <div className={`mt-1 text-base font-semibold ${s.c}`}><Money value={s.v} compact sign={s.l === "צמיחה החודש"} /></div>
                </motion.div>
              ))}
            </div>
          </div>
          <div className="min-w-0">
            <Chart option={lineOption(t, series.map((p) => p.date), [{ name: "שווי נקי", color: "#3B82F6", data: spark, area: true, width: 3 }], { yMin: "dataMin" })} height={230} ariaLabel="מגמת השווי הנקי" />
            <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs text-fg-3">
              <span className="flex items-center gap-1.5"><CalendarClock className="h-3.5 w-3.5" />עדכון אחרון: <span className="num">{fmtDateTime(w.lastUpdated)}</span></span>
              <Button size="sm" variant="secondary" onClick={w.ui.openQuickUpdate}><RefreshCcw className="h-3.5 w-3.5" />עדכון יתרות</Button>
            </div>
          </div>
        </div>
      </section>

      <DataQualityNote nw={nw} />

      <MarketStrip />

      {/* ---------------- KPI GRID ---------------- */}
      <section className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <KpiCard index={0} label="צמיחה מתחילת השנה" value={kpis.ytdGrowth} color="#10B981" icon={<TrendingUp className="h-4 w-4" />} href="/net-worth" spark={spark} />
        <KpiCard index={1} label="צמיחה ב-12 חודשים" value={kpis.growth12m} color="#3B82F6" icon={<LineChart className="h-4 w-4" />} href="/net-worth" />
        <KpiCard index={2} label="חיסכון החודש" value={kpis.savingsThisMonth} color="#06B6D4" icon={<PiggyBank className="h-4 w-4" />} href="/savings" kind={kpis.savingsThisMonth === null ? "missing" : "manual"} spark={months.map((m) => m.savings ?? 0)} />
        <KpiCard index={3} label="שיעור חיסכון" value={kpis.savingsRate} format="pct" color="#84CC16" icon={<Percent className="h-4 w-4" />} href="/savings" hint="חיסכון ÷ הכנסה נטו, 12 חודשים אחרונים" />
        <KpiCard index={4} label="רווח השקעות מתחילת השנה" value={kpis.investmentGainYtd} color="#6366F1" icon={<Sparkles className="h-4 w-4" />} href="/investments" kind="computed" />
        <KpiCard index={5} label="הפרשות מעסיק מתחילת השנה" value={kpis.employerYtd} color="#A78BFA" icon={<ShieldCheck className="h-4 w-4" />} href="/pension" />
        <KpiCard index={6} label="מזומן זמין מיידית" value={nw.immediateCash} color="#06B6D4" icon={<Coins className="h-4 w-4" />} href="/accounts" spark={series.map((p) => p.cash)} />
        <KpiCard index={7} label="כרית ביטחון" value={kpis.emergencyMonths} format="months" color="#F59E0B" icon={<ShieldCheck className="h-4 w-4" />} hint="הון נזיל ÷ הוצאה חודשית ממוצעת" href="/savings" />
        <KpiCard index={8} label="מושקע בשוק" value={nw.invested} color="#6366F1" icon={<LineChart className="h-4 w-4" />} href="/investments" spark={series.map((p) => p.invested)} />
        <KpiCard index={9} label="פנסיה והשתלמות" value={nw.pension} color="#A78BFA" icon={<Landmark className="h-4 w-4" />} href="/pension" spark={series.map((p) => p.pension)} />
        <KpiCard index={10} label="חוב ביחס לנכסים" value={kpis.debtToAssets} format="pct" color="#DC2626" icon={<CreditCard className="h-4 w-4" />} href="/liabilities" />
        <KpiCard index={11} label="צמיחה חודשית ממוצעת" value={kpis.avgCapitalGrowth} color="#10B981" icon={<TrendingUp className="h-4 w-4" />} hint="ממוצע שינוי השווי הנקי, 12 חודשים" href="/savings" />
      </section>

      {/* ---------------- NET WORTH + ALLOCATION ---------------- */}
      <section className="grid gap-5 xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <Card>
          <CardHeader title="התפתחות ההון" subtitle={<span className="num">{fmtDate(range.from)} – {fmtDate(range.to)}</span>} icon={<TrendingUp className="h-4 w-4" />}
            action={<Segmented size="sm" value={chartMode} onChange={setChartMode} options={[{ value: "nw", label: "שווי נקי" }, { value: "split", label: "נכסים מול חוב" }, { value: "liquid", label: "נזילות" }]} />} />
          <div className="p-4 pt-2">
            {series.length > 1 ? <Chart option={nwOption} height={320} ariaLabel="גרף התפתחות ההון" /> : <EmptyState icon={<TrendingUp className="h-6 w-6" />} title="אין עדיין היסטוריה" body="הגרף ייבנה מעדכוני היתרות שלכם." />}
          </div>
        </Card>
        <AllocationCard nw={nw} />
      </section>

      {/* ---------------- GROWTH + CASH/INVESTED ---------------- */}
      <section className="grid gap-5 xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <Card>
          <CardHeader title="מקורות הצמיחה החודשית" subtitle="חיסכון · הפרשות · תשואה · פער לא מוסבר" icon={<PiggyBank className="h-4 w-4" />} action={<Link href="/savings" className="flex items-center text-xs text-primary hover:underline">לפירוט<ChevronLeft className="h-3.5 w-3.5" /></Link>} />
          <div className="p-4 pt-2"><Chart option={growthOption} height={300} ariaLabel="מקורות הצמיחה החודשית" /></div>
        </Card>
        <Card className="flex flex-col">
          <CardHeader title="מזומן מול השקעות" subtitle="כולל מזומן בתוך תיקי ההשקעות" icon={<ArrowLeftRight className="h-4 w-4" />} />
          <div className="flex flex-1 flex-col justify-center gap-6 p-5">
            <SplitBar parts={[
              { label: "מזומן", value: nw.cash, color: "#06B6D4" },
              { label: "מושקע", value: nw.invested, color: "#6366F1" },
              { label: "פנסיוני", value: nw.pension, color: "#A78BFA" },
              { label: "נכסים פיזיים", value: nw.physical, color: "#FB923C" },
            ]} />
            <div className="grid grid-cols-2 gap-3">
              <div className="rounded-2xl border border-line p-3"><div className="text-[11px] text-fg-3">שיעור מזומן (ללא פנסיה)</div><div className="num mt-1 text-lg font-semibold">{fmtPct(kpis.cashAllocation === null ? null : kpis.cashAllocation * 100, { digits: 1 })}</div></div>
              <div className="rounded-2xl border border-line p-3"><div className="text-[11px] text-fg-3">שיעור מושקע (ללא פנסיה)</div><div className="num mt-1 text-lg font-semibold">{fmtPct(kpis.investedAllocation === null ? null : kpis.investedAllocation * 100, { digits: 1 })}</div></div>
            </div>
            {lastMonth && (
              <div className="rounded-2xl bg-surface-2/50 p-3 text-xs text-fg-2">
                <div className="mb-1 font-medium text-fg">{fmtMonth(lastMonth.month)}</div>
                שינוי בשווי: <b className="num">{fmtMoney(lastMonth.change, { sign: true })}</b> · מתוכו תשואה: <b className="num">{fmtMoney(lastMonth.investmentGain, { sign: true })}</b>
                {lastMonth.unexplained !== null && <> · פער לא מוסבר: <b className="num">{fmtMoney(lastMonth.unexplained, { sign: true })}</b></>}
              </div>
            )}
          </div>
        </Card>
      </section>

      {/* ---------------- GOALS / MOVERS / OWNERS / INSIGHTS ---------------- */}
      <section className="grid gap-5 lg:grid-cols-2 xl:grid-cols-3">
        <Card>
          <CardHeader title="יעדים" icon={<Target className="h-4 w-4" />} action={<Link href="/goals" className="flex items-center text-xs text-primary hover:underline">כל היעדים<ChevronLeft className="h-3.5 w-3.5" /></Link>} />
          <div className="space-y-4 p-5">
            {goals.length ? goals.map((g) => (
              <div key={g.goal.id}>
                <div className="mb-1.5 flex items-center justify-between gap-2 text-sm">
                  <span className="font-medium">{g.goal.name}</span>
                  <span className="num text-xs text-fg-3">{fmtMoney(g.saved, { compact: true })} / {fmtMoney(g.goal.target_amount, { compact: true })}</span>
                </div>
                <Progress value={g.progress} color={g.goal.color} />
                <div className="mt-1 flex justify-between text-[11px] text-fg-3">
                  <span className="num">{fmtPct(g.progress * 100, { digits: 0 })}</span>
                  {g.onTrack !== null && <span className={g.onTrack ? "text-gain" : "text-gold"}>{g.onTrack ? "✓ בקצב" : "⚠ מתחת לקצב"}</span>}
                </div>
              </div>
            )) : <EmptyState icon={<Target className="h-6 w-6" />} title="אין יעדים" className="py-6" />}
          </div>
        </Card>
        <Card>
          <CardHeader title="השינויים הבולטים" subtitle={PERIOD_LABELS[w.period]} icon={<ArrowLeftRight className="h-4 w-4" />} />
          <ul className="space-y-1 p-3">
            {movers.map(({ l, change }, i) => (
              <motion.li key={l.account.id} initial={{ opacity: 0, x: -8 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: i * 0.05 }}>
                <Link href={`/accounts/${l.account.id}`} className="flex items-center gap-3 rounded-xl p-2 transition hover:bg-surface-2">
                  <AccountIcon account={l.account} size={34} />
                  <div className="min-w-0 flex-1"><div className="truncate text-sm font-medium">{l.account.name}</div><div className="text-[11px] text-fg-3"><Money value={l.attributed} animate={false} /></div></div>
                  <Delta value={change} size="xs" compact />
                </Link>
              </motion.li>
            ))}
            {!movers.length && <li className="p-4 text-center text-sm text-fg-3">אין שינויים בתקופה</li>}
          </ul>
        </Card>
        <Card className="lg:col-span-2 xl:col-span-1">
          <CardHeader title="תובנות והתראות" icon={<Lightbulb className="h-4 w-4" />} />
          <div className="p-3"><InsightList items={w.insights} compact limit={6} /></div>
        </Card>
      </section>

      {view === "household" && owners.length > 1 && (
        <section className="grid gap-5 xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
          <Card>
            <CardHeader title="הון לפי בעלים" subtitle="נכסים משותפים מחולקים לפי אחוזי בעלות" icon={<Users className="h-4 w-4" />} />
            <div className="p-4 pt-2"><Chart option={ownerOption} height={260} ariaLabel="הון לפי בעלים" /></div>
          </Card>
          <Card>
            <CardHeader title="חלוקה נוכחית" icon={<Users className="h-4 w-4" />} />
            <div className="space-y-4 p-5">
              {owners.map((o) => {
                const v = nw.byOwner[o.id] ?? 0;
                return (
                  <div key={o.id}>
                    <div className="mb-1.5 flex justify-between text-sm"><span className="flex items-center gap-2"><i className="h-2.5 w-2.5 rounded-full" style={{ background: o.color }} />{o.display_name}</span><span className="num font-semibold">{ils(v)}</span></div>
                    <Progress value={nw.netWorth ? v / nw.netWorth : 0} color={o.color} />
                  </div>
                );
              })}
              <p className="text-[11px] text-fg-3">בתצוגת משק הבית כל נכס נספר פעם אחת. <DataTag kind="computed" compact /></p>
            </div>
          </Card>
        </section>
      )}
    </div>
  );
}
