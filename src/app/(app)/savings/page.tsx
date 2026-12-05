"use client";
import * as React from "react";
import { PiggyBank, Lock, Unlock, PenLine, BarChart3, Scale, ChevronRight, ChevronLeft, AlertTriangle } from "lucide-react";
import { useWealth } from "@/components/providers/store";
import { Card, CardHeader, PageHeader, Button, Table, Badge, Field, Input, Textarea, EmptyState } from "@/components/ui/primitives";
import { Modal } from "@/components/ui/dialog";
import { Money, Delta } from "@/components/ui/money";
import { Chart, useChartTheme } from "@/components/charts/chart";
import { waterfallOption, barOption, lineOption } from "@/components/charts/presets";
import { Stat } from "@/components/features/widgets";
import { waterfallSteps, type MonthReconciliation } from "@/lib/finance/monthly";
import { fmtMonth, fmtMoney, fmtPct, parseAmount, uid } from "@/lib/utils/format";
import type { MonthlyRecord } from "@/lib/domain/types";

export default function SavingsPage() {
  const w = useWealth();
  const t = useChartTheme();
  const months = w.kpis.months;
  const [sel, setSel] = React.useState<string | null>(null);
  const [editing, setEditing] = React.useState<string | null>(null);
  const lastWithRecord = (() => { for (let k = months.length - 1; k >= 0; k--) if (months[k].hasRecord) return k; return months.length - 1; })();
  const i = sel ? months.findIndex((m) => m.month === sel) : lastWithRecord;
  const r: MonthReconciliation | undefined = months[i];
  const last12 = months.slice(-12);
  const withRate = last12.filter((m) => m.savingsRate !== null);

  const toggleClose = async (m: MonthReconciliation) => {
    const recs = w.live.monthly_records.filter((x) => x.month === m.month);
    if (!recs.length) return;
    const closing = m.status !== "closed";
    await w.actions.upsert("monthly_records", recs.map((x) => ({ ...x, status: closing ? "closed" : "open", closed_at: closing ? new Date().toISOString() : null })), closing ? `חודש ${fmtMonth(m.month)} נסגר` : "החודש נפתח מחדש");
  };

  if (!months.length || !r) return (<><PageHeader title="חיסכון וצמיחה חודשית" icon={<PiggyBank className="h-5 w-5" />} /><Card><EmptyState icon={<PiggyBank className="h-6 w-6" />} title="אין עדיין חודשים עם נתונים" /></Card></>);

  const wf = waterfallOption(t, waterfallSteps(r).filter((s) => s.kind === "total" || Math.abs(s.value) > 0.5));
  const savOpt = barOption(t, last12.map((m) => m.month), [
    { name: "הכנסה נטו", color: "#10B981", data: last12.map((m) => m.income) },
    { name: "הוצאות", color: "#F43F5E", data: last12.map((m) => m.expenses) },
    { name: "חיסכון", color: "#06B6D4", data: last12.map((m) => m.savings) },
  ], { legend: true, labelFmt: (c) => fmtMonth(c, true) });
  const rateOpt = lineOption(t, last12.map((m) => m.month), [{ name: "שיעור חיסכון", color: "#84CC16", data: last12.map((m) => m.savingsRate === null ? null : m.savingsRate * 100), area: true }], { percent: true, labelFmt: (c) => fmtMonth(c, true) });

  return (
    <div className="space-y-5">
      <PageHeader title="חיסכון וצמיחה חודשית" subtitle="מאיפה הגיע השינוי בהון — חיסכון, הפרשות, תשואה ופער לא מוסבר" icon={<PiggyBank className="h-5 w-5" />}
        actions={<Button onClick={() => setEditing(r.month)}><PenLine className="h-4 w-4" />הזנת נתוני חודש</Button>} />

      <Card className="p-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-2">
            <Button variant="ghost" size="icon" aria-label="החודש הקודם" disabled={i <= 0} onClick={() => setSel(months[i - 1].month)}><ChevronRight className="h-5 w-5" /></Button>
            <div className="min-w-[150px] text-center"><div className="text-lg font-bold">{fmtMonth(r.month)}</div><div className="text-xs text-fg-3">{r.status === "closed" ? "חודש סגור" : r.hasRecord ? "חודש פתוח" : "אין רשומה חודשית"}</div></div>
            <Button variant="ghost" size="icon" aria-label="החודש הבא" disabled={i >= months.length - 1} onClick={() => setSel(months[i + 1].month)}><ChevronLeft className="h-5 w-5" /></Button>
          </div>
          <div className="flex gap-2">
            <Button variant="secondary" size="sm" onClick={() => setEditing(r.month)}><PenLine className="h-3.5 w-3.5" />עריכה</Button>
            {r.hasRecord && <Button variant="outline" size="sm" onClick={() => toggleClose(r)}>{r.status === "closed" ? <><Unlock className="h-3.5 w-3.5" />פתיחה מחדש</> : <><Lock className="h-3.5 w-3.5" />סגירת חודש</>}</Button>}
          </div>
        </div>
        <div className="mt-5 grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-7">
          <Stat label="שינוי בשווי הנקי" value={<Delta value={r.change} size="md" />} />
          <Stat label="חיסכון מההכנסה" value={r.savings === null ? <span className="text-sm text-fg-3">לא הוזן</span> : <span className="num">{fmtMoney(r.savings)}</span>} sub={r.savingsRate !== null ? `${fmtPct(r.savingsRate * 100, { digits: 0 })} מההכנסה` : undefined} />
          <Stat label="הפרשות סוציאליות" value={<span className="num">{fmtMoney(r.contributions.total)}</span>} sub={`מעסיק ${fmtMoney(r.contributions.employer + r.contributions.severance, { compact: true })}`} />
          <Stat label="רווח מהשקעות" value={<Delta value={r.investmentGain} size="sm" />} />
          <Stat label="שערוך נכסים" value={<Delta value={r.revaluation} size="sm" />} />
          <Stat label="השפעת מט״ח" value={<Delta value={r.fxEffect} size="sm" />} />
          <Stat label="פער לא מוסבר" value={r.unexplained === null ? <span className="text-sm text-fg-3">חסרה רשומה</span> : <span className={`num ${Math.abs(r.unexplained) > 2000 ? "text-gold" : ""}`}>{fmtMoney(r.unexplained, { sign: true })}</span>} />
        </div>
        {r.missingAccounts.length > 0 && <div className="mt-3 flex items-center gap-2 rounded-xl bg-gold/10 px-3 py-2 text-xs text-fg-2"><AlertTriangle className="h-4 w-4 text-gold" />חסרים ערכים לחשבונות: {r.missingAccounts.join(", ")}</div>}
      </Card>

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
        <Card>
          <CardHeader title={`גשר ההון · ${fmtMonth(r.month)}`} subtitle={<span className="num">{fmtMoney(r.startNW)} → {fmtMoney(r.endNW)}</span>} icon={<Scale className="h-4 w-4" />} />
          <div className="p-4 pt-2"><Chart option={wf} height={340} ariaLabel="גשר ההון החודשי" /></div>
        </Card>
        <Card>
          <CardHeader title="פירוט לפי חשבון" icon={<BarChart3 className="h-4 w-4" />} />
          <div className="max-h-[360px] overflow-y-auto scrollbar-thin">
            <Table>
              <thead><tr><th>חשבון</th><th>שינוי</th><th>תזרים</th><th>רווח/שערוך</th></tr></thead>
              <tbody>
                {r.lines.filter((l) => (l.change ?? 0) !== 0 || l.netFlow !== 0 || l.missing).map((l) => (
                  <tr key={l.account.id}>
                    <td className="max-w-[160px] truncate">{l.account.name}{l.missing && <Badge tone="gold" className="mr-1">חסר</Badge>}</td>
                    <td className="num">{fmtMoney(l.change, { sign: true })}</td>
                    <td className="num text-fg-3">{l.netFlow ? fmtMoney(l.netFlow, { sign: true }) : "—"}</td>
                    <td className="num">{l.gain === null ? "—" : fmtMoney(l.gain, { sign: true })}</td>
                  </tr>
                ))}
              </tbody>
            </Table>
          </div>
        </Card>
      </div>

      <div className="grid gap-5 xl:grid-cols-2">
        <Card>
          <CardHeader title="הכנסות, הוצאות וחיסכון" subtitle="12 חודשים" icon={<BarChart3 className="h-4 w-4" />} />
          <div className="p-4 pt-2"><Chart option={savOpt} height={280} ariaLabel="הכנסות הוצאות וחיסכון" /></div>
        </Card>
        <Card>
          <CardHeader title="שיעור חיסכון" subtitle={withRate.length ? `ממוצע: ${fmtPct((withRate.reduce((s, m) => s + m.savingsRate!, 0) / withRate.length) * 100, { digits: 1 })}` : undefined} icon={<PiggyBank className="h-4 w-4" />} />
          <div className="p-4 pt-2"><Chart option={rateOpt} height={280} ariaLabel="שיעור חיסכון" /></div>
        </Card>
      </div>

      <Card>
        <CardHeader title="התאמה חודשית" subtitle="שינוי בשווי = חיסכון + הפרשות + רווח + שערוך + מט״ח + מתנות + פער לא מוסבר" icon={<Scale className="h-4 w-4" />} />
        <Table className="mt-2">
          <thead><tr><th>חודש</th><th>הון פתיחה</th><th>הון סגירה</th><th>שינוי</th><th>חיסכון</th><th>הפרשות</th><th>רווח השקעות</th><th>שערוך</th><th>מט״ח</th><th>מתנות/חד״פ</th><th>לא מוסבר</th><th>סטטוס</th></tr></thead>
          <tbody>
            {[...months].reverse().map((m) => (
              <tr key={m.month} className="cursor-pointer" onClick={() => { setSel(m.month); window.scrollTo({ top: 0, behavior: "smooth" }); }}>
                <td className="whitespace-nowrap font-medium">{fmtMonth(m.month, true)}</td>
                <td className="num text-fg-3">{fmtMoney(m.startNW, { compact: true })}</td>
                <td className="num text-fg-3">{fmtMoney(m.endNW, { compact: true })}</td>
                <td><Delta value={m.change} size="xs" compact /></td>
                <td className="num">{m.savings === null ? "—" : fmtMoney(m.savings, { compact: true })}</td>
                <td className="num">{fmtMoney(m.contributions.total, { compact: true })}</td>
                <td className={`num ${m.investmentGain >= 0 ? "text-gain" : "text-loss"}`}>{fmtMoney(m.investmentGain, { sign: true, compact: true })}</td>
                <td className="num">{m.revaluation ? fmtMoney(m.revaluation, { sign: true, compact: true }) : "—"}</td>
                <td className="num">{m.fxEffect ? fmtMoney(m.fxEffect, { sign: true, compact: true }) : "—"}</td>
                <td className="num">{m.gifts + m.oneOff ? fmtMoney(m.gifts + m.oneOff, { sign: true, compact: true }) : "—"}</td>
                <td className={`num ${m.unexplained !== null && Math.abs(m.unexplained) > 2000 ? "text-gold" : "text-fg-3"}`}>{m.unexplained === null ? "—" : fmtMoney(m.unexplained, { sign: true, compact: true })}</td>
                <td><Badge tone={m.status === "closed" ? "gain" : m.status === "open" ? "neutral" : "gold"}>{m.status === "closed" ? "סגור" : m.status === "open" ? "פתוח" : "חסר"}</Badge></td>
              </tr>
            ))}
          </tbody>
        </Table>
      </Card>

      {editing && <MonthDialog month={editing} onClose={() => setEditing(null)} />}
    </div>
  );
}

function MonthDialog({ month, onClose }: { month: string; onClose: () => void }) {
  const w = useWealth();
  const ex = w.live.monthly_records.find((r) => r.month === month && r.owner_id === null);
  const [r, setR] = React.useState<MonthlyRecord>(ex ?? { id: uid(), household_id: w.live.household.id, month, owner_id: null, net_income: null, other_income: null, expenses: null, savings_override: null, passive_income: null, gifts: null, other_external: null, one_off: null, notes: null, status: "open", closed_at: null });
  const f = (k: keyof MonthlyRecord, label: string, hint?: string) => (
    <Field label={label} hint={hint}><Input inputMode="decimal" dir="ltr" className="num" value={r[k] === null ? "" : String(r[k])} onChange={(e) => setR({ ...r, [k]: parseAmount(e.target.value) })} disabled={r.status === "closed"} /></Field>
  );
  const savings = r.savings_override ?? ((r.net_income ?? 0) + (r.other_income ?? 0) + (r.passive_income ?? 0) - (r.expenses ?? 0));
  const save = async () => { if (await w.actions.upsert("monthly_records", [r], "נתוני החודש נשמרו")) onClose(); };
  return (
    <Modal open onOpenChange={(o) => !o && onClose()} title={`נתוני ${fmtMonth(month)}`} description="ברמת משק הבית" size="md" icon={<PenLine className="h-5 w-5" />}
      footer={<><Button variant="ghost" onClick={onClose}>ביטול</Button><Button onClick={save} disabled={r.status === "closed"}>שמירה</Button></>}>
      {r.status === "closed" && <p className="mb-4 rounded-xl bg-gold/10 p-3 text-xs">החודש סגור. פתחו אותו מחדש כדי לערוך.</p>}
      <div className="grid gap-4 sm:grid-cols-2">
        {f("net_income", "הכנסה נטו (משכורות)")}
        {f("other_income", "הכנסות נוספות")}
        {f("passive_income", "הכנסה פסיבית", "שכירות, ריבית שלא נצברה בחשבון")}
        {f("expenses", "הוצאות")}
        {f("gifts", "מתנות / ירושות שהתקבלו")}
        {f("one_off", "אירועים חד-פעמיים", "למשל מענק או הוצאה חריגה")}
        {f("savings_override", "חיסכון ידני (עוקף)", "אם ידוע ישירות")}
      </div>
      <Field label="הערות" className="mt-4"><Textarea rows={2} value={r.notes ?? ""} onChange={(e) => setR({ ...r, notes: e.target.value || null })} /></Field>
      <div className="mt-4 flex items-center justify-between rounded-2xl bg-surface-2/60 p-4"><span className="text-sm text-fg-2">חיסכון מחושב</span><Money value={savings} className="text-lg font-bold" animate={false} /></div>
    </Modal>
  );
}
