"use client";
import * as React from "react";
import { Telescope, Percent, Flame, Home, Globe2, TrendingDown, Coins, Sliders, Save } from "lucide-react";
import { useWealth } from "@/components/providers/store";
import { Card, CardHeader, PageHeader, Segmented, Field, Input, Button, Badge } from "@/components/ui/primitives";
import { Chart, useChartTheme } from "@/components/charts/chart";
import { lineOption, barOption } from "@/components/charts/presets";
import { Stat } from "@/components/features/widgets";
import { project, SCENARIO_PRESETS, monthsToTarget } from "@/lib/finance/forecast";
import { fxShock } from "@/lib/finance/fx";
import { currencyExposure } from "@/lib/finance/analytics";
import { spitzerPayment } from "@/lib/finance/loans";
import { fmtMoney, fmtPct, parseAmount, uid } from "@/lib/utils/format";
import type { ForecastParams } from "@/lib/domain/types";

type Sim = "compound" | "fees" | "inflation" | "rent" | "fx" | "drop" | "fire";
const SIMS: { value: Sim; label: string; icon: React.ReactNode }[] = [
  { value: "compound", label: "ריבית דריבית", icon: <Coins className="h-4 w-4" /> },
  { value: "fees", label: "דמי ניהול", icon: <Percent className="h-4 w-4" /> },
  { value: "inflation", label: "אינפלציה", icon: <TrendingDown className="h-4 w-4" /> },
  { value: "rent", label: "קנייה מול שכירות", icon: <Home className="h-4 w-4" /> },
  { value: "fx", label: "שינוי שער מט״ח", icon: <Globe2 className="h-4 w-4" /> },
  { value: "drop", label: "ירידה בשוק", icon: <TrendingDown className="h-4 w-4" /> },
  { value: "fire", label: "עצמאות כלכלית", icon: <Flame className="h-4 w-4" /> },
];

function Num({ label, value, onChange, suffix, step, range }: { label: string; value: number; onChange: (v: number) => void; suffix?: string; step?: number; range?: [number, number] }) {
  return (
    <Field label={label}>
      <div className="relative"><Input inputMode="decimal" data-step={step} dir="ltr" className="num pl-10" value={Number.isFinite(value) ? value : ""} onChange={(e) => onChange(parseAmount(e.target.value) ?? 0)} />{suffix && <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-xs text-fg-3">{suffix}</span>}</div>
      {range && (
        <input type="range" dir="ltr" min={range[0]} max={range[1]} step={step ?? 1} value={Math.min(range[1], Math.max(range[0], Number.isFinite(value) ? value : range[0]))}
          onChange={(e) => onChange(Number(e.target.value))} aria-label={label} className="fw-range mt-2 w-full" style={{ ["--fill" as string]: `${((Math.min(range[1], Math.max(range[0], value)) - range[0]) / (range[1] - range[0])) * 100}%` }} />
      )}
    </Field>
  );
}

/** Pins on the forecast line where round amounts and the household's own goals are crossed. */
function milestonePoints(years: string[], data: number[], goals: { name: string; amount: number }[]) {
  const marks: { amount: number; label: string; goal: boolean }[] = [
    ...[1e6, 2e6, 3e6, 5e6, 10e6, 20e6].map((a) => ({ amount: a, label: `₪${a / 1e6}M`, goal: false })),
    ...goals.map((g) => ({ amount: g.amount, label: g.name, goal: true })),
  ];
  const out: { coord: [string, number]; name: string; goal: boolean }[] = [];
  for (const m of marks) {
    if (data[0] >= m.amount) continue; // already there today
    const i = data.findIndex((v) => v >= m.amount);
    if (i < 0) continue;
    if (!m.goal && out.some((o) => o.coord[0] === years[i])) continue;
    out.push({ coord: [years[i], data[i]], name: m.label, goal: m.goal });
  }
  return out.slice(0, 7);
}

export default function ForecastPage() {
  const w = useWealth();
  const t = useChartTheme();
  const { kpis, live } = w;
  const nw = kpis.nw;
  const [preset, setPreset] = React.useState<keyof typeof SCENARIO_PRESETS>("base");
  const [real, setReal] = React.useState(false);
  const [sim, setSim] = React.useState<Sim>("compound");
  const base = React.useMemo<ForecastParams>(() => ({
    initial: Math.round(nw.financial), monthly_deposit: Math.max(0, Math.round(kpis.avgMonthlySavings ?? 5000)), annual_deposit: 0,
    employee_monthly: Math.round(kpis.employeeYtd / Math.max(1, Number(w.today.slice(5, 7)))), employer_monthly: Math.round(kpis.employerYtd / Math.max(1, Number(w.today.slice(5, 7)))),
    salary_growth_pct: 2, savings_growth_pct: SCENARIO_PRESETS.base.savings_growth_pct, return_pct: SCENARIO_PRESETS.base.return_pct, inflation_pct: SCENARIO_PRESETS.base.inflation_pct,
    fee_pct: 0.5, tax_pct: 25, years: 20, withdrawals: [], target_amount: 5_000_000,
  }), [nw.financial, kpis, w.today]);
  const [p, setP] = React.useState<ForecastParams>(base);
  const set = (x: Partial<ForecastParams>) => setP((o) => ({ ...o, ...x }));
  const applyPreset = (k: keyof typeof SCENARIO_PRESETS) => { setPreset(k); set({ return_pct: SCENARIO_PRESETS[k].return_pct, inflation_pct: SCENARIO_PRESETS[k].inflation_pct, savings_growth_pct: SCENARIO_PRESETS[k].savings_growth_pct }); };

  const res = React.useMemo(() => project(p), [p]);
  const all = React.useMemo(() => (Object.keys(SCENARIO_PRESETS) as (keyof typeof SCENARIO_PRESETS)[]).map((k) => ({ k, r: project({ ...p, ...SCENARIO_PRESETS[k] }) })), [p]);
  const years = res.yearly.map((x) => String(Number(w.today.slice(0, 4)) + x.year));
  const defl = (i: number) => (real ? Math.pow(1 + p.inflation_pct / 100, res.yearly[i].year) : 1);
  const stackOpt = lineOption(t, years, [
    { name: "הון התחלתי", color: "#64748B", data: res.yearly.map((x, i) => x.principal / defl(i)), area: true, stack: "s" },
    { name: "הפקדות", color: "#3B82F6", data: res.yearly.map((x, i) => x.contributions / defl(i)), area: true, stack: "s" },
    { name: "צמיחה", color: "#10B981", data: res.yearly.map((x, i) => x.growth / defl(i)), area: true, stack: "s" },
  ], { legend: true, labelFmt: (d) => d });
  const scenOpt = lineOption(t, years, all.map(({ k, r }) => ({ name: SCENARIO_PRESETS[k].label, color: k === "conservative" ? "#F59E0B" : k === "base" ? "#3B82F6" : "#10B981", data: r.yearly.map((x) => (real ? x.real : x.balance)), width: k === preset ? 3.2 : 1.8, dashed: k !== preset })), { legend: true, labelFmt: (d) => d });
  {
    // milestone pins on the selected scenario
    const idx = all.findIndex((a) => a.k === preset);
    const data = all[idx].r.yearly.map((x) => (real ? x.real : x.balance));
    const goals = live.goals.filter((g) => g.status === "active" && g.kind !== "reserved").map((g) => ({ name: g.name, amount: g.target_amount }));
    if (p.target_amount) goals.push({ name: "היעד שלי", amount: p.target_amount });
    const pins = milestonePoints(years, data, goals);
    const series = (scenOpt as { series: Record<string, unknown>[] }).series;
    series[idx] = {
      ...series[idx],
      markPoint: {
        symbol: "pin", symbolSize: 38, silent: false,
        label: { color: "#0b1120", fontSize: 9, fontWeight: 700, formatter: (q: { name: string }) => (q.name.startsWith("₪") ? q.name.replace("₪", "") : "★") },
        data: pins.map((pin) => ({ coord: pin.coord, name: pin.name, value: pin.name, itemStyle: { color: pin.goal ? "#e3b55c" : "#93c5fd" } })),
        tooltip: { formatter: (q: { name: string; data: { coord: [string, number] } }) => `${q.name}<br/>${q.data.coord[0]} · ${fmtMoney(q.data.coord[1], { compact: true })}` },
      },
    };
  }

  const saveScenario = () => w.actions.upsert("scenarios", [{ id: uid(), household_id: live.household.id, name: `${SCENARIO_PRESETS[preset].label} · ${p.years} שנים`, params: p }], "התרחיש נשמר");

  return (
    <div className="space-y-5">
      <PageHeader title="תחזיות וסימולטורים" subtitle="הערכות בלבד — אינן ייעוץ השקעות ואינן הבטחה לתשואה" icon={<Telescope className="h-5 w-5" />} actions={<Button variant="secondary" onClick={saveScenario}><Save className="h-4 w-4" />שמירת תרחיש</Button>} />

      <div className="grid gap-5 xl:grid-cols-[360px_1fr]">
        <Card className="p-5">
          <div className="mb-4 flex items-center gap-2 font-semibold"><Sliders className="h-4 w-4" />הנחות</div>
          <Segmented value={preset} onChange={applyPreset} className="mb-4 w-full" options={(Object.keys(SCENARIO_PRESETS) as (keyof typeof SCENARIO_PRESETS)[]).map((k) => ({ value: k, label: SCENARIO_PRESETS[k].label }))} />
          <div className="grid grid-cols-2 gap-3">
            <Num label="הון התחלתי" value={p.initial} onChange={(v) => set({ initial: v })} suffix="₪" />
            <Num label="חיסכון חודשי" value={p.monthly_deposit} onChange={(v) => set({ monthly_deposit: v })} suffix="₪" range={[0, 50000]} />
            <Num label="הפרשות עובד/חודש" value={p.employee_monthly} onChange={(v) => set({ employee_monthly: v })} suffix="₪" />
            <Num label="הפרשות מעסיק/חודש" value={p.employer_monthly} onChange={(v) => set({ employer_monthly: v })} suffix="₪" />
            <Num label="תשואה שנתית" value={p.return_pct} onChange={(v) => set({ return_pct: v })} suffix="%" step={0.1} range={[0, 12]} />
            <Num label="דמי ניהול" value={p.fee_pct} onChange={(v) => set({ fee_pct: v })} suffix="%" step={0.05} range={[0, 2]} />
            <Num label="אינפלציה" value={p.inflation_pct} onChange={(v) => set({ inflation_pct: v })} suffix="%" step={0.1} range={[0, 6]} />
            <Num label="מס על רווח" value={p.tax_pct} onChange={(v) => set({ tax_pct: v })} suffix="%" />
            <Num label="גידול בחיסכון/שנה" value={p.savings_growth_pct} onChange={(v) => set({ savings_growth_pct: v })} suffix="%" step={0.5} />
            <Num label="גידול בשכר/שנה" value={p.salary_growth_pct} onChange={(v) => set({ salary_growth_pct: v })} suffix="%" step={0.5} />
            <Num label="שנים" value={p.years} onChange={(v) => set({ years: Math.max(1, Math.min(60, v)) })} range={[1, 40]} />
            <Num label="יעד" value={p.target_amount ?? 0} onChange={(v) => set({ target_amount: v || null })} suffix="₪" />
          </div>
          <Button variant="ghost" size="sm" className="mt-3" onClick={() => { setP(base); setPreset("base"); }}>איפוס לנתונים שלי</Button>
          <p className="mt-2 text-[11px] text-fg-3">ההון ההתחלתי הוא ההון הפיננסי הנוכחי (ללא נדל״ן ורכב). המס מחושב על רווח חודשי כקירוב.</p>
        </Card>
        <div className="space-y-5">
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Stat label={`צפי בעוד ${p.years} שנים`} value={<span className="num">{fmtMoney(real ? res.final.real : res.final.balance, { compact: true })}</span>} sub={real ? "בכסף של היום" : "נומינלי"} />
            <Stat label="מתוכו הפקדות" value={<span className="num">{fmtMoney(res.final.contributions, { compact: true })}</span>} />
            <Stat label="מתוכו צמיחה" value={<span className="num text-gain">{fmtMoney(res.final.growth, { compact: true })}</span>} />
            <Stat label="הגעה ליעד" value={res.targetReachedMonth === null ? <span className="text-sm text-fg-3">לא בטווח</span> : <span className="num">{(res.targetReachedMonth / 12).toFixed(1)} שנים</span>} sub={res.targetReachedMonth !== null ? `שנת ${Number(w.today.slice(0, 4)) + Math.ceil(res.targetReachedMonth / 12)}` : undefined} />
          </div>
          <Card>
            <CardHeader title="הרכב ההון העתידי" icon={<Telescope className="h-4 w-4" />} action={<Segmented size="sm" value={real ? "real" : "nom"} onChange={(v) => setReal(v === "real")} options={[{ value: "nom", label: "נומינלי" }, { value: "real", label: "ריאלי" }]} />} />
            <div className="p-4 pt-2"><Chart option={stackOpt} height={300} ariaLabel="הרכב ההון העתידי" /></div>
          </Card>
          <Card>
            <CardHeader title="השוואת תרחישים" icon={<Telescope className="h-4 w-4" />} />
            <div className="p-4 pt-2"><Chart option={scenOpt} height={260} ariaLabel="השוואת תרחישים" /></div>
          </Card>
        </div>
      </div>

      <Card>
        <div className="flex flex-wrap gap-2 border-b border-line p-3">
          {SIMS.map((s) => <button key={s.value} onClick={() => setSim(s.value)} className={`flex items-center gap-1.5 rounded-xl px-3 py-2 text-sm transition ${sim === s.value ? "bg-primary text-white shadow" : "text-fg-2 hover:bg-surface-2"}`}>{s.icon}{s.label}</button>)}
        </div>
        <div className="p-5">
          {sim === "compound" && <CompoundSim />}
          {sim === "fees" && <FeesSim initial={p.initial} monthly={p.monthly_deposit} />}
          {sim === "inflation" && <InflationSim cash={nw.cash} />}
          {sim === "rent" && <RentSim />}
          {sim === "fx" && <FxSim />}
          {sim === "drop" && <DropSim />}
          {sim === "fire" && <FireSim invested={nw.financial} monthly={kpis.avgMonthlySavings ?? 0} />}
        </div>
      </Card>
    </div>
  );
}

function CompoundSim() {
  const t = useChartTheme();
  const [a, setA] = React.useState({ initial: 100000, monthly: 2000, rate: 6, years: 25 });
  const r = project({ initial: a.initial, monthly_deposit: a.monthly, annual_deposit: 0, employee_monthly: 0, employer_monthly: 0, salary_growth_pct: 0, savings_growth_pct: 0, return_pct: a.rate, inflation_pct: 0, fee_pct: 0, tax_pct: 0, years: a.years, withdrawals: [], target_amount: null });
  return (
    <div className="grid gap-5 lg:grid-cols-[300px_1fr]">
      <div className="grid grid-cols-2 gap-3 content-start">
        <Num label="סכום התחלתי" value={a.initial} onChange={(v) => setA({ ...a, initial: v })} suffix="₪" />
        <Num label="הפקדה חודשית" value={a.monthly} onChange={(v) => setA({ ...a, monthly: v })} suffix="₪" />
        <Num label="תשואה שנתית" value={a.rate} onChange={(v) => setA({ ...a, rate: v })} suffix="%" />
        <Num label="שנים" value={a.years} onChange={(v) => setA({ ...a, years: Math.max(1, Math.min(60, v)) })} />
        <Stat className="col-span-2" label="סכום סופי" value={<span className="num">{fmtMoney(r.final.balance)}</span>} sub={<>הפקדתם <span className="num">{fmtMoney(a.initial + r.final.contributions)}</span> · ריבית דריבית <span className="num text-gain">{fmtMoney(r.final.growth)}</span></>} />
      </div>
      <Chart height={280} ariaLabel="ריבית דריבית" option={barOption(t, r.yearly.map((x) => String(x.year)), [{ name: "הפקדות", color: "#3B82F6", data: r.yearly.map((x) => x.principal + x.contributions), stack: "a" }, { name: "ריבית", color: "#10B981", data: r.yearly.map((x) => x.growth), stack: "a" }], { legend: true, labelFmt: (c) => `שנה ${c}` })} />
    </div>
  );
}

function FeesSim({ initial, monthly }: { initial: number; monthly: number }) {
  const t = useChartTheme();
  const [a, setA] = React.useState({ low: 0.2, high: 1.0, rate: 6, years: 25 });
  const mk = (fee: number) => project({ initial, monthly_deposit: monthly, annual_deposit: 0, employee_monthly: 0, employer_monthly: 0, salary_growth_pct: 0, savings_growth_pct: 0, return_pct: a.rate, inflation_pct: 0, fee_pct: fee, tax_pct: 0, years: a.years, withdrawals: [], target_amount: null });
  const lo = mk(a.low), hi = mk(a.high);
  return (
    <div className="grid gap-5 lg:grid-cols-[300px_1fr]">
      <div className="grid grid-cols-2 gap-3 content-start">
        <Num label="דמי ניהול נמוכים" value={a.low} onChange={(v) => setA({ ...a, low: v })} suffix="%" step={0.05} />
        <Num label="דמי ניהול גבוהים" value={a.high} onChange={(v) => setA({ ...a, high: v })} suffix="%" step={0.05} />
        <Num label="תשואה" value={a.rate} onChange={(v) => setA({ ...a, rate: v })} suffix="%" />
        <Num label="שנים" value={a.years} onChange={(v) => setA({ ...a, years: Math.max(1, Math.min(60, v)) })} />
        <Stat className="col-span-2" label="עלות ההפרש" value={<span className="num text-loss">{fmtMoney(lo.final.balance - hi.final.balance)}</span>} sub={`על הון של ${fmtMoney(initial, { compact: true })} + ${fmtMoney(monthly)}/חודש`} />
      </div>
      <Chart height={280} ariaLabel="השפעת דמי ניהול" option={lineOption(t, lo.yearly.map((x) => String(x.year)), [{ name: `${a.low}%`, color: "#10B981", data: lo.yearly.map((x) => x.balance) }, { name: `${a.high}%`, color: "#F43F5E", data: hi.yearly.map((x) => x.balance) }], { legend: true, labelFmt: (d) => `שנה ${d}` })} />
    </div>
  );
}

function InflationSim({ cash }: { cash: number }) {
  const [a, setA] = React.useState({ amount: Math.round(cash), infl: 3, rate: 1.5, years: 10 });
  const realVal = a.amount * Math.pow((1 + a.rate / 100) / (1 + a.infl / 100), a.years);
  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
      <Num label="סכום (ברירת מחדל: המזומן שלכם)" value={a.amount} onChange={(v) => setA({ ...a, amount: v })} suffix="₪" />
      <Num label="אינפלציה שנתית" value={a.infl} onChange={(v) => setA({ ...a, infl: v })} suffix="%" />
      <Num label="ריבית על המזומן" value={a.rate} onChange={(v) => setA({ ...a, rate: v })} suffix="%" />
      <Num label="שנים" value={a.years} onChange={(v) => setA({ ...a, years: v })} />
      <Stat label="כוח קנייה בעוד התקופה" value={<span className="num">{fmtMoney(realVal)}</span>} sub={<span className={realVal < a.amount ? "text-loss" : "text-gain"}>{fmtMoney(realVal - a.amount, { sign: true })} ({fmtPct(((realVal / (a.amount || 1)) - 1) * 100, { sign: true })})</span>} />
    </div>
  );
}

function RentSim() {
  const [a, setA] = React.useState({ price: 2_500_000, down: 750_000, rate: 4.8, years: 25, rent: 6500, rentGrowth: 3, appreciation: 3, invest: 6, upkeep: 0.8 });
  const loan = a.price - a.down;
  const pmt = spitzerPayment(loan, a.rate, a.years * 12);
  // simplified horizon comparison at end of term
  const home = a.price * Math.pow(1 + a.appreciation / 100, a.years);
  let portfolio = a.down + a.price * 0.08; // down payment + purchase costs invested instead
  let rent = a.rent;
  for (let m = 1; m <= a.years * 12; m++) {
    const extra = pmt + (a.price * a.upkeep) / 100 / 12 - rent;
    portfolio = portfolio * (1 + a.invest / 100 / 12) + extra;
    if (m % 12 === 0) rent *= 1 + a.rentGrowth / 100;
  }
  const f = (k: keyof typeof a, label: string, suffix: string) => <Num label={label} value={a[k]} onChange={(v) => setA({ ...a, [k]: v })} suffix={suffix} />;
  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-5">
        {f("price", "מחיר דירה", "₪")}{f("down", "הון עצמי", "₪")}{f("rate", "ריבית משכנתא", "%")}{f("years", "שנים", "")}{f("rent", "שכירות חודשית", "₪")}
        {f("rentGrowth", "עליית שכירות/שנה", "%")}{f("appreciation", "עליית ערך דירה/שנה", "%")}{f("invest", "תשואה על השקעה חלופית", "%")}{f("upkeep", "תחזוקה/שנה (% ממחיר)", "%")}
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        <Stat label="החזר משכנתא חודשי" value={<span className="num">{fmtMoney(pmt)}</span>} />
        <Stat label="קנייה: שווי הדירה בסוף" value={<span className="num">{fmtMoney(home, { compact: true })}</span>} />
        <Stat label="שכירות: תיק השקעות בסוף" value={<span className="num">{fmtMoney(portfolio, { compact: true })}</span>} sub={<Badge tone={home > portfolio ? "primary" : "gain"}>{home > portfolio ? "קנייה עדיפה בהנחות אלו" : "שכירות + השקעה עדיפה בהנחות אלו"}</Badge>} />
      </div>
      <p className="text-[11px] text-fg-3">מודל פשטני: ללא מס רכישה מדויק, מס רווח הון והצמדה. עלויות רכישה הונחו 8%.</p>
    </div>
  );
}

function FxSim() {
  const w = useWealth();
  const t = useChartTheme();
  const [shock, setShock] = React.useState(-10);
  const exp = currencyExposure(w.live, w.kpis.nw);
  const map = Object.fromEntries(exp.map((r) => [r.currency, r.total]));
  const foreign = exp.filter((r) => r.currency !== "ILS").reduce((s, r) => s + r.total, 0);
  const foreignPct = exp.filter((r) => r.currency !== "ILS").reduce((s, r) => s + r.share, 0) * 100;
  const res = fxShock(map, shock);
  return (
    <div className="grid gap-5 lg:grid-cols-[320px_1fr]">
      <div className="space-y-4">
        <div><div className="mb-2 flex justify-between text-sm"><span>שינוי בשערי כל המטבעות מול השקל</span><span className="num font-semibold">{shock > 0 ? "+" : ""}{shock}%</span></div><input type="range" min={-30} max={30} value={shock} onChange={(e) => setShock(Number(e.target.value))} className="w-full accent-[var(--primary)]" aria-label="שינוי שער" /></div>
        <Stat label="השפעה על השווי הנקי" value={<span className={`num ${res.total >= 0 ? "text-gain" : "text-loss"}`}>{fmtMoney(res.total, { sign: true })}</span>} sub={`חשיפה למט״ח: ${fmtMoney(foreign)} (${fmtPct(foreignPct, { digits: 1 })})`} />
      </div>
      <Chart height={240} ariaLabel="השפעת שינוי שער" option={barOption(t, res.rows.map((r) => r.currency), [{ name: "השפעה", color: (v: number) => (v >= 0 ? "#10B981" : "#F43F5E"), data: res.rows.map((r) => r.delta) }])} />
    </div>
  );
}

function DropSim() {
  const w = useWealth();
  const nw = w.kpis.nw;
  const [drop, setDrop] = React.useState(-25);
  const [pensionToo, setPensionToo] = React.useState(true);
  const exposed = nw.invested + (pensionToo ? nw.pension * 0.6 : 0);
  const loss = (exposed * drop) / 100;
  const months = w.kpis.avgMonthlySavings ? Math.abs(loss) / w.kpis.avgMonthlySavings : null;
  return (
    <div className="grid gap-4 lg:grid-cols-4">
      <div className="lg:col-span-2"><div className="mb-2 flex justify-between text-sm"><span>ירידה בשוק המניות</span><span className="num font-semibold">{drop}%</span></div><input type="range" min={-60} max={0} value={drop} onChange={(e) => setDrop(Number(e.target.value))} className="w-full accent-[var(--loss)]" aria-label="ירידה בשוק" />
        <label className="mt-3 flex items-center gap-2 text-sm text-fg-2"><input type="checkbox" checked={pensionToo} onChange={(e) => setPensionToo(e.target.checked)} />כולל רכיב מנייתי בפנסיה (הנחה: 60%)</label></div>
      <Stat label="ירידה משוערת בשווי" value={<span className="num text-loss">{fmtMoney(loss)}</span>} sub={`${fmtPct((loss / (nw.netWorth || 1)) * 100, { digits: 1 })} מהשווי הנקי`} />
      <Stat label="חודשי חיסכון לכיסוי" value={<span className="num">{months === null ? "—" : months.toFixed(1)}</span>} sub="לפי ממוצע החיסכון החודשי" />
    </div>
  );
}

function FireSim({ invested, monthly }: { invested: number; monthly: number }) {
  const [a, setA] = React.useState({ expenses: 18000, swr: 3.5, rate: 5, monthly: Math.round(monthly) });
  const target = (a.expenses * 12) / (a.swr / 100);
  const m = monthsToTarget(invested, a.monthly, a.rate, target);
  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-6">
      <Num label="הוצאה חודשית בפרישה" value={a.expenses} onChange={(v) => setA({ ...a, expenses: v })} suffix="₪" />
      <Num label="שיעור משיכה בטוח" value={a.swr} onChange={(v) => setA({ ...a, swr: v })} suffix="%" step={0.1} />
      <Num label="תשואה ריאלית" value={a.rate} onChange={(v) => setA({ ...a, rate: v })} suffix="%" />
      <Num label="חיסכון חודשי" value={a.monthly} onChange={(v) => setA({ ...a, monthly: v })} suffix="₪" />
      <Stat label="הון נדרש" value={<span className="num">{fmtMoney(target, { compact: true })}</span>} sub={`כיום: ${fmtPct((invested / target) * 100, { digits: 0 })}`} />
      <Stat label="זמן משוער" value={<span className="num">{m === null ? "מעל 100 שנה" : `${(m / 12).toFixed(1)} שנים`}</span>} />
    </div>
  );
}
