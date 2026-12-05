"use client";
import * as React from "react";
import { CreditCard, Plus, Pencil, Calculator, Zap, TrendingDown, Landmark, Wallet } from "lucide-react";
import { useWealth } from "@/components/providers/store";
import { Card, CardHeader, PageHeader, Button, Table, Badge, Field, Input, Select, EmptyState, Segmented, Switch } from "@/components/ui/primitives";
import { Modal } from "@/components/ui/dialog";
import { Money, Delta, DataTag } from "@/components/ui/money";
import { Icon } from "@/components/ui/icon";
import { Chart, useChartTheme } from "@/components/charts/chart";
import { lineOption, barOption } from "@/components/charts/presets";
import { Stat } from "@/components/features/widgets";
import { LIABILITY_META } from "@/lib/domain/meta";
import { liabilityBalanceAt, shareOf } from "@/lib/finance/valuation";
import { effectiveRate, primeRate, amortizationSchedule, scheduleTotals, earlyRepayment, remainingMonths } from "@/lib/finance/loans";
import { seriesDates } from "@/lib/utils/dates";
import { fmtDate, fmtMoney, fmtPct, parseAmount, uid } from "@/lib/utils/format";
import type { Liability, LiabilityBalance, LiabilityType, RateType, AmortizationMethod } from "@/lib/domain/types";

export default function LiabilitiesPage() {
  const w = useWealth();
  const t = useChartTheme();
  const { live, index, today, view, boiRate, range } = w;
  const spread = live.settings.prime_spread;
  const [edit, setEdit] = React.useState<Liability | "new" | null>(null);
  const [balance, setBalance] = React.useState<Liability | null>(null);
  const [selId, setSelId] = React.useState<string | null>(null);
  const [shock, setShock] = React.useState(1);
  const [lump, setLump] = React.useState("50000");
  const [keep, setKeep] = React.useState<"term" | "payment">("payment");

  const liabs = live.liabilities.filter((l) => l.status === "active" && shareOf(l.ownership, view) > 0);
  const rows = liabs.map((l) => {
    const b = liabilityBalanceAt(l, today, index);
    const rate = effectiveRate(l, boiRate, spread);
    const months = remainingMonths(l.end_date, today);
    const sched = b.balance_ils !== null && rate !== null && months ? amortizationSchedule(b.balance_ils, rate, months, l.amortization) : [];
    return { l, b, rate, months, sched, tot: scheduleTotals(sched), share: shareOf(l.ownership, view) };
  });
  const sel = rows.find((r) => r.l.id === selId) ?? rows[0];
  const total = rows.reduce((s, r) => s + (r.b.balance_ils ?? 0) * r.share, 0);
  const monthly = rows.reduce((s, r) => s + (r.l.monthly_payment ?? r.tot.firstPayment) * r.share, 0);
  const totalInterest = rows.reduce((s, r) => s + r.tot.totalInterest * r.share, 0);
  const prime = boiRate !== null ? primeRate(boiRate, spread) : null;
  const primeLoans = rows.filter((r) => r.l.rate_type === "prime" && r.b.balance_ils);
  const shockCost = primeLoans.reduce((s, r) => {
    const r2 = effectiveRate(r.l, boiRate, spread, shock);
    if (r2 === null || !r.months) return s;
    const a = scheduleTotals(amortizationSchedule(r.b.balance_ils!, r2, r.months, r.l.amortization));
    return s + (a.firstPayment - r.tot.firstPayment) * r.share;
  }, 0);

  const dates = seriesDates(range.from, today);
  const histOpt = lineOption(t, dates, liabs.map((l, i) => ({ name: l.name, color: ["#DC2626", "#F43F5E", "#FB923C", "#F59E0B", "#A78BFA"][i % 5], data: dates.map((d) => liabilityBalanceAt(l, d, index).balance_ils), area: true, stack: "l" })), { legend: true });
  const er = sel && sel.b.balance_ils && sel.rate !== null && sel.months ? earlyRepayment(sel.b.balance_ils, sel.rate, sel.months, parseAmount(lump) ?? 0, keep) : null;
  const schedOpt = sel?.sched.length ? barOption(t, sel.sched.filter((_, i) => i % Math.max(1, Math.ceil(sel.sched.length / 60)) === 0).map((r) => String(r.n)), [
    { name: "קרן", color: "#3B82F6", data: sel.sched.filter((_, i) => i % Math.max(1, Math.ceil(sel.sched.length / 60)) === 0).map((r) => r.principal), stack: "p" },
    { name: "ריבית", color: "#F43F5E", data: sel.sched.filter((_, i) => i % Math.max(1, Math.ceil(sel.sched.length / 60)) === 0).map((r) => r.interest), stack: "p" },
  ], { legend: true, labelFmt: (c) => `חודש ${c}` }) : null;

  return (
    <div className="space-y-5">
      <PageHeader title="התחייבויות והלוואות" subtitle="יתרות, לוחות סילוקין וסימולציות" icon={<CreditCard className="h-5 w-5" />} actions={<Button onClick={() => setEdit("new")}><Plus className="h-4 w-4" />התחייבות חדשה</Button>} />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <Stat label="סך התחייבויות" value={<Money value={total} className="text-loss" />} />
        <Stat label="תשלום חודשי" value={<Money value={monthly} />} />
        <Stat label="ריבית צפויה ליתרת התקופה" value={<Money value={totalInterest} />} sub="לפי הריבית הנוכחית" />
        <Stat label="ריבית בנק ישראל" value={<span className="num">{fmtPct(boiRate, { digits: 2 })}</span>} sub={<>פריים: <span className="num">{fmtPct(prime, { digits: 2 })}</span> (+{spread})</>} />
        <Stat label="יחס חוב לנכסים" value={<span className="num">{fmtPct(w.kpis.debtToAssets === null ? null : w.kpis.debtToAssets * 100, { digits: 1 })}</span>} />
      </div>

      {!rows.length ? <Card><EmptyState icon={<CreditCard className="h-6 w-6" />} title="אין התחייבויות פעילות" body="מינוס בעו״ש מוזן כיתרה שלילית בחשבון הבנק — לא כאן." /></Card> : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {rows.map((r) => {
            const paid = r.l.original_amount && r.b.balance_ils !== null ? 1 - r.b.balance_ils / r.l.original_amount : null;
            return (
              <button key={r.l.id} onClick={() => setSelId(r.l.id)} className={`card card-hover p-5 text-right ${sel?.l.id === r.l.id ? "ring-2 ring-primary/60" : ""}`}>
                <div className="flex items-center gap-3">
                  <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-loss/12 text-loss"><Icon name={LIABILITY_META[r.l.type].icon} className="h-5 w-5" /></span>
                  <div className="min-w-0 flex-1"><div className="truncate font-semibold">{r.l.name}</div><div className="text-xs text-fg-3">{LIABILITY_META[r.l.type].label}{r.l.lender ? ` · ${r.l.lender}` : ""}</div></div>
                  <Badge tone={r.l.rate_type === "prime" ? "primary" : "neutral"}>{r.l.rate_type === "prime" ? `פריים ${r.l.prime_spread! >= 0 ? "+" : ""}${r.l.prime_spread}` : r.l.rate_type === "fixed" ? "קבועה" : r.l.rate_type === "none" ? "ללא ריבית" : "מותאמת"}</Badge>
                </div>
                <div className="mt-4 flex items-end justify-between"><div className="text-xl font-bold text-loss"><Money value={r.b.balance_ils === null ? null : r.b.balance_ils * r.share} animate={false} /></div><span className="num text-sm text-fg-2">{fmtPct(r.rate, { digits: 2 })}</span></div>
                {paid !== null && <div className="mt-3"><div className="h-2 overflow-hidden rounded-full bg-surface-3"><div className="h-full rounded-full bg-gradient-to-l from-gain to-emerald-300 transition-all duration-1000" style={{ width: `${Math.max(0, Math.min(100, paid * 100))}%` }} /></div><div className="mt-1 text-[11px] text-fg-3">נפרע <span className="num">{fmtPct(paid * 100, { digits: 0 })}</span> מהקרן המקורית</div></div>}
                <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-[11px] text-fg-3">
                  <span>תשלום: <span className="num">{fmtMoney(r.l.monthly_payment ?? r.tot.firstPayment)}</span></span>
                  <span>{r.months !== null ? `${r.months} חודשים נותרו` : "ללא מועד סיום"}</span>
                  {r.b.status === "stale" ? <DataTag kind="stale" date={r.b.as_of} compact /> : <span className="num">{fmtDate(r.b.as_of)}</span>}
                </div>
                <div className="mt-3 flex gap-2">
                  <span role="button" tabIndex={0} onClick={(e) => { e.stopPropagation(); setBalance(r.l); }} onKeyDown={(e) => e.key === "Enter" && setBalance(r.l)} className="rounded-lg bg-surface-2 px-2.5 py-1 text-xs hover:bg-surface-3">עדכון יתרה</span>
                  <span role="button" tabIndex={0} onClick={(e) => { e.stopPropagation(); setEdit(r.l); }} onKeyDown={(e) => e.key === "Enter" && setEdit(r.l)} className="rounded-lg px-2.5 py-1 text-xs text-fg-3 hover:bg-surface-2"><Pencil className="inline h-3 w-3" /> עריכה</span>
                </div>
              </button>
            );
          })}
        </div>
      )}

      {rows.length > 0 && (
        <div className="grid gap-5 xl:grid-cols-2">
          <Card>
            <CardHeader title="יתרות לאורך זמן" icon={<TrendingDown className="h-4 w-4" />} />
            <div className="p-4 pt-2"><Chart option={histOpt} height={280} ariaLabel="יתרות התחייבויות לאורך זמן" /></div>
          </Card>
          <Card>
            <CardHeader title={`לוח סילוקין · ${sel?.l.name ?? ""}`} subtitle={sel?.sched.length ? `${sel.tot.months} תשלומים · ריבית כוללת ${fmtMoney(sel.tot.totalInterest)}` : "חסרים ריבית או מועד סיום לחישוב"} icon={<Calculator className="h-4 w-4" />} />
            <div className="p-4 pt-2">{schedOpt ? <Chart option={schedOpt} height={280} ariaLabel="לוח סילוקין" /> : <EmptyState icon={<Calculator className="h-6 w-6" />} title="אין מספיק נתונים" className="py-10" />}</div>
          </Card>
          <Card>
            <CardHeader title="סימולטור פירעון מוקדם" subtitle={sel?.l.name} icon={<Wallet className="h-4 w-4" />} />
            <div className="space-y-4 p-5">
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="סכום לפירעון ₪"><Input inputMode="decimal" dir="ltr" className="num" value={lump} onChange={(e) => setLump(e.target.value)} /></Field>
                <Field label="לאחר הפירעון"><Segmented value={keep} onChange={setKeep} options={[{ value: "payment", label: "קיצור תקופה" }, { value: "term", label: "הקטנת תשלום" }]} /></Field>
              </div>
              {er ? (
                <div className="grid grid-cols-3 gap-3">
                  <Stat label="חיסכון בריבית" value={<span className="num text-gain">{fmtMoney(er.interestSaved)}</span>} />
                  <Stat label={keep === "payment" ? "קיצור בחודשים" : "תשלום חדש"} value={<span className="num">{keep === "payment" ? er.monthsSaved : fmtMoney(er.after.firstPayment)}</span>} />
                  <Stat label="תשלום נוכחי" value={<span className="num">{fmtMoney(er.base.firstPayment)}</span>} />
                </div>
              ) : <p className="text-sm text-fg-3">בחרו הלוואה עם ריבית ומועד סיום.</p>}
              <p className="text-[11px] text-fg-3">החישוב אינו כולל עמלת פירעון מוקדם והצמדה. הערכה בלבד.</p>
            </div>
          </Card>
          <Card>
            <CardHeader title="תרחיש שינוי ריבית" subtitle="השפעה על הלוואות צמודות פריים" icon={<Zap className="h-4 w-4" />} />
            <div className="space-y-4 p-5">
              <div>
                <div className="mb-2 flex justify-between text-sm"><span>שינוי בריבית בנק ישראל</span><span className="num font-semibold">{shock >= 0 ? "+" : ""}{shock.toFixed(2)}%</span></div>
                <input type="range" min={-2} max={3} step={0.25} value={shock} onChange={(e) => setShock(Number(e.target.value))} className="w-full accent-[var(--primary)]" aria-label="שינוי בריבית" />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <Stat label="פריים חדש" value={<span className="num">{fmtPct(prime === null ? null : prime + shock, { digits: 2 })}</span>} />
                <Stat label="שינוי בתשלום החודשי" value={<Delta value={shockCost} invert size="md" />} sub={`${primeLoans.length} הלוואות פריים`} />
              </div>
              {!primeLoans.length && <p className="text-xs text-fg-3">אין הלוואות צמודות פריים.</p>}
            </div>
          </Card>
        </div>
      )}

      {edit && <LiabilityDialog liability={edit === "new" ? undefined : edit} onClose={() => setEdit(null)} />}
      {balance && <BalanceDialog liability={balance} onClose={() => setBalance(null)} />}
    </div>
  );
}

function LiabilityDialog({ liability, onClose }: { liability?: Liability; onClose: () => void }) {
  const w = useWealth();
  const owners = w.live.owners;
  const [l, setL] = React.useState<Liability>(liability ?? { id: uid(), household_id: w.live.household.id, name: "", type: "bank_loan", lender: null, ownership: owners.map((o) => ({ owner_id: o.id, pct: Math.round(10000 / owners.length) / 100 })), currency: "ILS", original_amount: 0, start_date: w.today, end_date: null, rate_type: "prime", fixed_rate: null, prime_spread: 0, indexation: "none", amortization: "spitzer", monthly_payment: null, status: "active", include_in_net_worth: true, notes: null, created_at: new Date().toISOString() });
  const [initial, setInitial] = React.useState("");
  const set = (p: Partial<Liability>) => setL({ ...l, ...p });
  const save = async () => {
    if (!l.name.trim()) return;
    const ok = await w.actions.upsert("liabilities", [l], liability ? "ההתחייבות עודכנה" : "ההתחייבות נוספה");
    const b = parseAmount(initial);
    if (ok && !liability && b !== null) {
      const row: LiabilityBalance = { id: uid(), household_id: l.household_id, liability_id: l.id, balance_date: w.today, entered_at: new Date().toISOString(), balance: b, fx_rate: 1, balance_ils: b, source: "manual", supersedes_id: null, notes: "יתרה התחלתית" };
      await w.actions.saveBatch([], [], [row]);
    }
    if (ok) onClose();
  };
  const owner = l.ownership.length === 1 ? l.ownership[0].owner_id : "shared";
  return (
    <Modal open onOpenChange={(o) => !o && onClose()} title={liability ? "עריכת התחייבות" : "התחייבות חדשה"} size="lg" icon={<Landmark className="h-5 w-5" />}
      footer={<><Button variant="ghost" onClick={onClose}>ביטול</Button><Button onClick={save} disabled={!l.name.trim()}>שמירה</Button></>}>
      <div className="grid gap-4 sm:grid-cols-3">
        <Field label="שם" className="sm:col-span-2"><Input value={l.name} onChange={(e) => set({ name: e.target.value })} /></Field>
        <Field label="סוג"><Select value={l.type} onChange={(e) => set({ type: e.target.value as LiabilityType })}>{Object.entries(LIABILITY_META).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</Select></Field>
        <Field label="מלווה"><Input value={l.lender ?? ""} onChange={(e) => set({ lender: e.target.value || null })} /></Field>
        <Field label="בעלות"><Select value={owner} onChange={(e) => set({ ownership: e.target.value === "shared" ? owners.map((o) => ({ owner_id: o.id, pct: Math.round(10000 / owners.length) / 100 })) : [{ owner_id: e.target.value, pct: 100 }] })}>{owners.map((o) => <option key={o.id} value={o.id}>{o.display_name}</option>)}<option value="shared">משותף</option></Select></Field>
        <Field label="סכום מקורי"><Input inputMode="decimal" dir="ltr" className="num" value={l.original_amount || ""} onChange={(e) => set({ original_amount: parseAmount(e.target.value) ?? 0 })} /></Field>
        <Field label="תאריך התחלה"><Input type="date" dir="ltr" value={l.start_date ?? ""} onChange={(e) => set({ start_date: e.target.value || null })} /></Field>
        <Field label="תאריך סיום"><Input type="date" dir="ltr" value={l.end_date ?? ""} onChange={(e) => set({ end_date: e.target.value || null })} /></Field>
        <Field label="שיטת החזר"><Select value={l.amortization} onChange={(e) => set({ amortization: e.target.value as AmortizationMethod })}><option value="spitzer">שפיצר</option><option value="equal_principal">קרן שווה</option><option value="bullet">בלון</option></Select></Field>
        <Field label="סוג ריבית"><Select value={l.rate_type} onChange={(e) => set({ rate_type: e.target.value as RateType })}><option value="prime">פריים ± מרווח</option><option value="fixed">קבועה</option><option value="custom">מותאמת</option><option value="none">ללא ריבית</option></Select></Field>
        {l.rate_type === "prime" ? <Field label="מרווח מהפריים (נק׳ אחוז)" hint="למשל 0.5 או −0.3"><Input inputMode="decimal" dir="ltr" className="num" value={l.prime_spread ?? ""} onChange={(e) => set({ prime_spread: parseAmount(e.target.value) })} /></Field>
          : l.rate_type !== "none" ? <Field label="ריבית שנתית %"><Input inputMode="decimal" dir="ltr" className="num" value={l.fixed_rate ?? ""} onChange={(e) => set({ fixed_rate: parseAmount(e.target.value) })} /></Field> : <div />}
        <Field label="תשלום חודשי (אופציונלי)"><Input inputMode="decimal" dir="ltr" className="num" value={l.monthly_payment ?? ""} onChange={(e) => set({ monthly_payment: parseAmount(e.target.value) })} /></Field>
        {!liability && <Field label="יתרה נוכחית"><Input inputMode="decimal" dir="ltr" className="num" value={initial} onChange={(e) => setInitial(e.target.value)} /></Field>}
        <div className="flex items-end sm:col-span-3"><Switch checked={l.include_in_net_worth} onChange={(v) => set({ include_in_net_worth: v })} label="כלול בשווי הנקי" /></div>
      </div>
      {l.rate_type === "prime" && w.boiRate !== null && <p className="mt-4 text-xs text-fg-3">ריבית אפקטיבית כיום: <span className="num">{fmtPct(primeRate(w.boiRate, w.live.settings.prime_spread) + (l.prime_spread ?? 0), { digits: 2 })}</span> (ריבית בנק ישראל {w.boiRate}% + {w.live.settings.prime_spread} + מרווח). מתעדכנת אוטומטית עם החלטות הריבית.</p>}
    </Modal>
  );
}

function BalanceDialog({ liability, onClose }: { liability: Liability; onClose: () => void }) {
  const w = useWealth();
  const [date, setDate] = React.useState(w.today);
  const [v, setV] = React.useState("");
  const save = async () => {
    const b = parseAmount(v);
    if (b === null) return;
    const row: LiabilityBalance = { id: uid(), household_id: liability.household_id, liability_id: liability.id, balance_date: date, entered_at: new Date().toISOString(), balance: b, fx_rate: 1, balance_ils: b, source: "manual", supersedes_id: null, notes: null };
    if (await w.actions.saveBatch([], [], [row])) onClose();
  };
  return (
    <Modal open onOpenChange={(o) => !o && onClose()} title="עדכון יתרת הלוואה" description={liability.name} size="sm" footer={<><Button variant="ghost" onClick={onClose}>ביטול</Button><Button onClick={save}>שמירה</Button></>}>
      <div className="space-y-4">
        <Field label="תאריך"><Input type="date" dir="ltr" value={date} max={w.today} onChange={(e) => setDate(e.target.value)} /></Field>
        <Field label="יתרת קרן ₪"><Input autoFocus inputMode="decimal" dir="ltr" className="num text-lg" value={v} onChange={(e) => setV(e.target.value)} /></Field>
      </div>
    </Modal>
  );
}
