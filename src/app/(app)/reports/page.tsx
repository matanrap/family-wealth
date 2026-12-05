"use client";
import * as React from "react";
import { FileBarChart, Printer, Download, FileSpreadsheet, CalendarDays } from "lucide-react";
import { useWealth, viewLabel } from "@/components/providers/store";
import { Card, CardHeader, PageHeader, Button, Segmented, Select, Table, Badge } from "@/components/ui/primitives";
import { Delta } from "@/components/ui/money";
import { Chart, useChartTheme } from "@/components/charts/chart";
import { waterfallOption, barOption } from "@/components/charts/presets";
import { Stat } from "@/components/features/widgets";
import { netWorthAt } from "@/lib/finance/networth";
import { CATEGORY_META, CATEGORY_ORDER, TX_META } from "@/lib/domain/meta";
import { toCSV, download } from "@/lib/data/backup";
import { monthEnd, monthOpening, addDays } from "@/lib/utils/dates";
import { fmtDate, fmtMonth, fmtMoney, fmtPct } from "@/lib/utils/format";

export default function ReportsPage() {
  const w = useWealth();
  const t = useChartTheme();
  const { live, index, view, kpis, today } = w;
  const [kind, setKind] = React.useState<"month" | "year">("month");
  const months = kpis.months;
  const years = [...new Set(months.map((m) => m.month.slice(0, 4)))].reverse();
  const [month, setMonth] = React.useState(months[months.length - 1]?.month ?? "");
  const [year, setYear] = React.useState(years[0] ?? today.slice(0, 4));

  const sel = kind === "month" ? months.filter((m) => m.month === month) : months.filter((m) => m.month.startsWith(year));
  const from = kind === "month" ? monthOpening(month) : addDays(`${year}-01-01`, -1);
  const to = kind === "month" ? (monthEnd(month) > today ? today : monthEnd(month)) : (`${year}-12-31` > today ? today : `${year}-12-31`);
  const a = netWorthAt(live, index, from, view), b = netWorthAt(live, index, to, view);
  const agg = {
    savings: sel.reduce((s, m) => s + (m.savings ?? 0), 0), income: sel.reduce((s, m) => s + (m.income ?? 0), 0), expenses: sel.reduce((s, m) => s + (m.expenses ?? 0), 0),
    contrib: sel.reduce((s, m) => s + m.contributions.total, 0), gain: sel.reduce((s, m) => s + m.investmentGain, 0), reval: sel.reduce((s, m) => s + m.revaluation, 0),
    fx: sel.reduce((s, m) => s + m.fxEffect, 0), gifts: sel.reduce((s, m) => s + m.gifts + m.oneOff, 0), unexplained: sel.reduce((s, m) => s + (m.unexplained ?? 0), 0),
  };
  const label = kind === "month" ? fmtMonth(month) : `שנת ${year}`;
  const wf = waterfallOption(t, [
    { label: "פתיחה", value: a.netWorth, kind: "total" }, { label: "חיסכון", value: agg.savings, kind: "delta" }, { label: "הפרשות", value: agg.contrib, kind: "delta" },
    { label: "תשואה", value: agg.gain, kind: "delta" }, { label: "שערוך", value: agg.reval, kind: "delta" }, { label: "מט״ח", value: agg.fx, kind: "delta" },
    { label: "מתנות", value: agg.gifts, kind: "delta" }, { label: "לא מוסבר", value: agg.unexplained, kind: "delta" }, { label: "סגירה", value: b.netWorth, kind: "total" },
  ].filter((s) => s.kind === "total" || Math.abs(s.value) > 0.5) as never);
  const monthlyBars = kind === "year" ? barOption(t, sel.map((m) => m.month), [{ name: "שינוי בהון", color: (v: number) => (v >= 0 ? "#10B981" : "#F43F5E"), data: sel.map((m) => m.change) }], { labelFmt: (c) => fmtMonth(c, true) }) : null;

  const exp = {
    accounts: () => download(`accounts-${to}.csv`, toCSV(b.lines.map((l) => ({ name: l.account.name, category: CATEGORY_META[l.account.category].label, institution: l.account.institution, currency: l.account.currency, value_ils: l.attributed, as_of: l.as_of, status: l.status })), [
      { key: "name", label: "חשבון" }, { key: "category", label: "קטגוריה" }, { key: "institution", label: "גוף" }, { key: "currency", label: "מטבע" }, { key: "value_ils", label: "שווי ₪" }, { key: "as_of", label: "נכון ל" }, { key: "status", label: "סטטוס" }]), "text/csv"),
    monthly: () => download(`monthly-${today}.csv`, toCSV(months.map((m) => ({ month: m.month, start: m.startNW, end: m.endNW, change: m.change, income: m.income, expenses: m.expenses, savings: m.savings, contributions: m.contributions.total, gain: m.investmentGain, revaluation: m.revaluation, fx: m.fxEffect, gifts: m.gifts + m.oneOff, unexplained: m.unexplained })), [
      { key: "month", label: "חודש" }, { key: "start", label: "פתיחה" }, { key: "end", label: "סגירה" }, { key: "change", label: "שינוי" }, { key: "income", label: "הכנסה" }, { key: "expenses", label: "הוצאות" }, { key: "savings", label: "חיסכון" }, { key: "contributions", label: "הפרשות" }, { key: "gain", label: "רווח השקעות" }, { key: "revaluation", label: "שערוך" }, { key: "fx", label: "מט״ח" }, { key: "gifts", label: "מתנות/חד״פ" }, { key: "unexplained", label: "לא מוסבר" }]), "text/csv"),
    snapshots: () => download(`snapshots-${today}.csv`, toCSV(live.snapshots.filter((s) => s.source !== "computed").map((s) => ({ date: s.valuation_date, account: live.accounts.find((x) => x.id === s.account_id)?.name, currency: s.currency, value: s.value_original, fx: s.fx_rate, value_ils: s.value_ils, type: s.update_type, source: s.source, entered_at: s.entered_at })), [
      { key: "date", label: "תאריך" }, { key: "account", label: "חשבון" }, { key: "currency", label: "מטבע" }, { key: "value", label: "שווי" }, { key: "fx", label: "שער" }, { key: "value_ils", label: "שווי ₪" }, { key: "type", label: "סוג" }, { key: "source", label: "מקור" }, { key: "entered_at", label: "הוזן" }]), "text/csv"),
    transactions: () => download(`transactions-${today}.csv`, toCSV(live.transactions.map((x) => ({ date: x.date, type: TX_META[x.type]?.label ?? x.type, account: live.accounts.find((a2) => a2.id === x.account_id)?.name, amount: x.amount, currency: x.currency, amount_ils: x.amount_ils, notes: x.notes })), [
      { key: "date", label: "תאריך" }, { key: "type", label: "סוג" }, { key: "account", label: "חשבון" }, { key: "amount", label: "סכום" }, { key: "currency", label: "מטבע" }, { key: "amount_ils", label: "סכום ₪" }, { key: "notes", label: "הערה" }]), "text/csv"),
  };

  return (
    <div className="space-y-5">
      <PageHeader title="דוחות ואנליטיקה" subtitle={`${viewLabel(live, view)} · ${label}`} icon={<FileBarChart className="h-5 w-5" />}
        actions={<Button variant="secondary" onClick={() => window.print()}><Printer className="h-4 w-4" />הדפסה / PDF</Button>} />

      <Card className="no-print flex flex-wrap items-center gap-3 p-3">
        <Segmented value={kind} onChange={setKind} options={[{ value: "month", label: "חודשי" }, { value: "year", label: "שנתי" }]} />
        {kind === "month" ? <Select aria-label="חודש" className="w-auto" value={month} onChange={(e) => setMonth(e.target.value)}>{[...months].reverse().map((m) => <option key={m.month} value={m.month}>{fmtMonth(m.month)}</option>)}</Select>
          : <Select aria-label="שנה" className="w-auto" value={year} onChange={(e) => setYear(e.target.value)}>{years.map((y) => <option key={y}>{y}</option>)}</Select>}
        <span className="flex items-center gap-1 text-xs text-fg-3"><CalendarDays className="h-3.5 w-3.5" /><span className="num">{fmtDate(from)} – {fmtDate(to)}</span></span>
      </Card>

      <div className="print-only mb-4"><h1 className="text-2xl font-bold">FAMILY WEALTH · דוח {label}</h1><p className="text-sm">{viewLabel(live, view)} · הופק ב-{fmtDate(today)}{w.mode === "demo" ? " · נתוני הדגמה" : ""}</p></div>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-6">
        <Stat label="הון פתיחה" value={<span className="num">{fmtMoney(a.netWorth)}</span>} />
        <Stat label="הון סגירה" value={<span className="num">{fmtMoney(b.netWorth)}</span>} />
        <Stat label="שינוי" value={<Delta value={b.netWorth - a.netWorth} pct={a.netWorth ? ((b.netWorth - a.netWorth) / Math.abs(a.netWorth)) * 100 : null} size="sm" />} />
        <Stat label="חיסכון" value={<span className="num">{fmtMoney(agg.savings)}</span>} sub={agg.income ? `${fmtPct((agg.savings / agg.income) * 100, { digits: 0 })} מההכנסה` : undefined} />
        <Stat label="רווח השקעות" value={<Delta value={agg.gain} size="sm" />} />
        <Stat label="הפרשות" value={<span className="num">{fmtMoney(agg.contrib)}</span>} />
      </div>

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
        <Card>
          <CardHeader title={`גשר ההון · ${label}`} icon={<FileBarChart className="h-4 w-4" />} />
          <div className="p-4 pt-2"><Chart option={wf} height={320} ariaLabel="גשר ההון" /></div>
        </Card>
        <Card>
          <CardHeader title="פירוט לפי קטגוריה" icon={<FileBarChart className="h-4 w-4" />} />
          <Table className="mt-2">
            <thead><tr><th>קטגוריה</th><th>פתיחה</th><th>סגירה</th><th>שינוי</th></tr></thead>
            <tbody>
              {CATEGORY_ORDER.filter((c) => a.byCategory[c] || b.byCategory[c]).map((c) => (
                <tr key={c}><td>{CATEGORY_META[c].label}</td><td className="num text-fg-3">{fmtMoney(a.byCategory[c], { compact: true })}</td><td className="num">{fmtMoney(b.byCategory[c], { compact: true })}</td><td><Delta value={b.byCategory[c] - a.byCategory[c]} size="xs" compact /></td></tr>
              ))}
              <tr><td>התחייבויות</td><td className="num text-fg-3">{fmtMoney(-a.liabilities, { compact: true })}</td><td className="num">{fmtMoney(-b.liabilities, { compact: true })}</td><td><Delta value={a.liabilities - b.liabilities} size="xs" compact /></td></tr>
            </tbody>
          </Table>
        </Card>
      </div>

      {monthlyBars && <Card><CardHeader title="שינוי חודשי בשנה" icon={<FileBarChart className="h-4 w-4" />} /><div className="p-4 pt-2"><Chart option={monthlyBars} height={240} ariaLabel="שינוי חודשי" /></div></Card>}

      <Card className="no-print">
        <CardHeader title="ייצוא נתונים" subtitle="קבצי CSV בקידוד UTF-8 — נפתחים ישירות ב-Excel ו-Google Sheets" icon={<FileSpreadsheet className="h-4 w-4" />} />
        <div className="grid gap-3 p-5 sm:grid-cols-2 lg:grid-cols-4">
          {[{ k: "accounts", l: "יתרות חשבונות", d: `נכון ל-${fmtDate(to)}` }, { k: "monthly", l: "התאמה חודשית", d: `${months.length} חודשים` }, { k: "snapshots", l: "היסטוריית עדכונים", d: `${live.snapshots.filter((s) => s.source !== "computed").length} רשומות` }, { k: "transactions", l: "תנועות", d: `${live.transactions.length} תנועות` }].map((x) => (
            <button key={x.k} onClick={exp[x.k as keyof typeof exp]} className="flex items-center gap-3 rounded-2xl border border-line p-4 text-right transition hover:border-primary/50 hover:bg-surface-2">
              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-gain/12 text-gain"><Download className="h-5 w-5" /></span>
              <span><span className="block text-sm font-medium">{x.l}</span><span className="text-[11px] text-fg-3">{x.d}</span></span>
            </button>
          ))}
        </div>
        {w.mode === "demo" && <div className="px-5 pb-4"><Badge tone="gold">במצב הדגמה הקבצים מכילים נתונים פיקטיביים</Badge></div>}
      </Card>
    </div>
  );
}
