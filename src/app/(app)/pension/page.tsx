"use client";
import * as React from "react";
import Link from "next/link";
import { ShieldCheck, Plus, Settings2, CalendarCheck, Telescope, Percent, GraduationCap, Trash2, Bot } from "lucide-react";
import { useWealth } from "@/components/providers/store";
import { Card, CardHeader, PageHeader, Button, Table, Badge, Field, Input, Select, EmptyState, Switch } from "@/components/ui/primitives";
import { Modal } from "@/components/ui/dialog";
import { Money, Delta } from "@/components/ui/money";
import { AccountIcon } from "@/components/ui/icon";
import { Chart, useChartTheme } from "@/components/charts/chart";
import { barOption, lineOption } from "@/components/charts/presets";
import { Stat } from "@/components/features/widgets";
import { accountValueAt } from "@/lib/finance/valuation";
import { periodPerformance } from "@/lib/finance/returns";
import { allFlows, bookedContributions } from "@/lib/finance/flows";
import { project } from "@/lib/finance/forecast";
import { addMonthToMonth, monthOf } from "@/lib/utils/dates";
import { cn, fmtMonth, fmtMoney, fmtPct, parseAmount, uid } from "@/lib/utils/format";
import type { Account, PensionContribution, PensionDetails, PensionTrack } from "@/lib/domain/types";
import { contributionFor, currentSalary } from "@/lib/finance/automation";

const TRACK_SUGGESTIONS = ["מסלול כללי", "מסלול מניות", "מסלול S&P 500", "מסלול מחקה מדד", "מסלול אג״ח", "מסלול שקלי טהור", "מסלול הלכה", "מסלול לבני 50 ומטה", "מסלול לבני 50–60", "מסלול לבני 60 ומעלה", "מסלול כספי"];
const TRACK_COLORS = ["#A78BFA", "#6366F1", "#06B6D4", "#F59E0B", "#10B981", "#F472B6"];

/** Split bar for investment tracks (e.g. 40% / 60%). */
function TrackBar({ tracks, className }: { tracks: PensionTrack[]; className?: string }) {
  return (
    <div className={cn("space-y-1.5", className)}>
      <div className="flex h-2 overflow-hidden rounded-full bg-surface-2">{tracks.map((t, i) => <div key={i} style={{ width: `${Math.max(0, t.pct)}%`, background: TRACK_COLORS[i % TRACK_COLORS.length] }} />)}</div>
      <div className="flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-fg-2">{tracks.map((t, i) => <span key={i} className="flex items-center gap-1"><span className="h-2 w-2 rounded-full" style={{ background: TRACK_COLORS[i % TRACK_COLORS.length] }} />{t.name || "—"} <b className="num">{t.pct}%</b></span>)}</div>
    </div>
  );
}

const PRODUCT: Record<PensionDetails["product_type"], string> = { pension: "קרן פנסיה", managers_insurance: "ביטוח מנהלים", provident: "קופת גמל", study_fund: "קרן השתלמות", investment_provident: "גמל להשקעה" };

export default function PensionPage() {
  const w = useWealth();
  const t = useChartTheme();
  const { live, index, today, kpis, range } = w;
  const accts = live.accounts.filter((a) => (a.category === "pension" || a.category === "study_fund") && a.status === "active");
  const flows = React.useMemo(() => allFlows(live), [live]);
  const [contrib, setContrib] = React.useState<Account | null>(null);
  const [details, setDetails] = React.useState<Account | null>(null);
  const year = today.slice(0, 4);
  const months12 = Array.from({ length: 12 }, (_, i) => addMonthToMonth(monthOf(today), i - 11));

  const contribs = live.pension_contributions.filter((c) => accts.some((a) => a.id === c.account_id));
  const actual = bookedContributions(contribs);
  const ytd = actual.filter((c) => c.month.startsWith(year));
  const sumBy = (k: "employee" | "employer" | "severance") => ytd.reduce((s, c) => s + c[k], 0);
  const total = accts.reduce((s, a) => s + (accountValueAt(a, today, index).value_ils ?? 0), 0);
  const pensionTotal = accts.filter((a) => a.category === "pension").reduce((s, a) => s + (accountValueAt(a, today, index).value_ils ?? 0), 0);

  const barOpt = barOption(t, months12, [
    { name: "עובד", color: "#3B82F6", data: months12.map((m) => actual.filter((c) => c.month === m).reduce((s, c) => s + c.employee, 0)), stack: "c" },
    { name: "מעסיק", color: "#A78BFA", data: months12.map((m) => actual.filter((c) => c.month === m).reduce((s, c) => s + c.employer, 0)), stack: "c" },
    { name: "פיצויים", color: "#84CC16", data: months12.map((m) => actual.filter((c) => c.month === m).reduce((s, c) => s + c.severance, 0)), stack: "c" },
  ], { legend: true, labelFmt: (c) => fmtMonth(c, true) });

  // projection to retirement for the first owner with a birth year (estimate)
  const owner = live.owners.find((o) => o.birth_year);
  const yearsLeft = owner ? Math.max(1, (owner.retirement_age ?? 67) - (Number(year) - owner.birth_year!)) : 30;
  const monthlyIn = accts.filter((a) => a.category === "pension").reduce((s, a) => { const last = actual.filter((c) => c.account_id === a.id).sort((x, y) => y.month.localeCompare(x.month))[0]; return s + (last ? last.employee + last.employer + last.severance : 0); }, 0);
  const avgFee = (() => { const d = live.pension_details.filter((p) => accts.some((a) => a.id === p.account_id && a.category === "pension")); return d.length ? d.reduce((s, p) => s + (p.fee_balance_pct ?? 0), 0) / d.length : 0.2; })();
  const proj = project({ initial: pensionTotal, monthly_deposit: 0, annual_deposit: 0, employee_monthly: monthlyIn, employer_monthly: 0, salary_growth_pct: 2, savings_growth_pct: 0, return_pct: 4.5, inflation_pct: live.settings.inflation_pct, fee_pct: avgFee, tax_pct: 0, years: yearsLeft, withdrawals: [], target_amount: null });
  const projOpt = lineOption(t, proj.yearly.map((p) => String(Number(year) + p.year)), [
    { name: "יתרה צפויה (נומינלי)", color: "#A78BFA", data: proj.yearly.map((p) => p.balance), area: true },
    { name: "בכסף של היום", color: "#3B82F6", data: proj.yearly.map((p) => p.real), dashed: true },
  ], { legend: true, labelFmt: (d) => d });

  if (!accts.length) return (<><PageHeader title="פנסיה והשתלמות" icon={<ShieldCheck className="h-5 w-5" />} /><Card><EmptyState icon={<ShieldCheck className="h-6 w-6" />} title="אין מוצרים פנסיוניים" action={<Button onClick={() => w.ui.openAddAsset("pension")}><Plus className="h-4 w-4" />הוספת קרן</Button>} /></Card></>);

  return (
    <div className="space-y-5">
      <PageHeader title="פנסיה והשתלמות" subtitle="יתרות, הפרשות, דמי ניהול ותחזית" icon={<ShieldCheck className="h-5 w-5" />} actions={<Button onClick={() => w.ui.openAddAsset("pension")}><Plus className="h-4 w-4" />מוצר חדש</Button>} />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <Stat label="סך חיסכון פנסיוני" value={<Money value={total} />} />
        <Stat label={`הפרשות עובד ${year}`} value={<Money value={sumBy("employee")} />} />
        <Stat label={`הפרשות מעסיק ${year}`} value={<Money value={sumBy("employer")} />} />
        <Stat label={`פיצויים ${year}`} value={<Money value={sumBy("severance")} />} sub="כלול ביתרת הקרן — לא נספר פעמיים" />
        <Stat label="רווח השקעות מתחילת השנה" value={<Delta value={kpis.months.filter((m) => m.month.startsWith(year)).reduce((s, m) => s + m.lines.filter((l) => accts.some((a) => a.id === l.account.id)).reduce((x, l) => x + (l.gain ?? 0), 0), 0)} size="md" />} />
      </div>

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {accts.map((a) => {
          const v = accountValueAt(a, today, index);
          const d = live.pension_details.find((p) => p.account_id === a.id);
          const p = periodPerformance(a, range.from, today, index, flows);
          const last = actual.filter((c) => c.account_id === a.id).sort((x, y) => y.month.localeCompare(x.month))[0];
          const exp = d && last?.salary ? { employee: last.salary * (d.employee_pct ?? 0) / 100, employer: last.salary * (d.employer_pct ?? 0) / 100, severance: last.salary * (d.severance_pct ?? 0) / 100 } : null;
          const gap = exp && last ? last.employee + last.employer + last.severance - (exp.employee + exp.employer + exp.severance) : null;
          return (
            <Card key={a.id} className="p-5" hover>
              <div className="flex items-center gap-3">
                <AccountIcon account={a} size={42} />
                <div className="min-w-0 flex-1"><Link href={`/accounts/${a.id}`} className="block truncate font-semibold hover:text-primary">{a.name}</Link><div className="text-xs text-fg-3">{d ? PRODUCT[d.product_type] : a.category === "study_fund" ? "קרן השתלמות" : "פנסיה"}{a.institution ? ` · ${a.institution}` : ""}{d?.auto_contributions ? " · הפקדה אוטומטית" : ""}</div></div>
                {a.category === "study_fund" && a.liquidity_date && <Badge tone={a.liquidity_date <= today ? "gain" : "neutral"}><GraduationCap className="h-3 w-3" />{a.liquidity_date <= today ? "נזילה" : `נזילה ב-${a.liquidity_date.slice(0, 4)}`}</Badge>}
              </div>
              <div className="mt-4 flex items-end justify-between"><div className="text-xl font-bold"><Money value={v.value_ils} animate={false} /></div>{p.gain !== null && <Delta value={p.gain} size="xs" compact />}</div>
              {d && (d.tracks?.length ? <TrackBar tracks={d.tracks} className="mt-3" /> : d.track ? <div className="mt-3 text-[11px] text-fg-2">{d.track}</div> : null)}
              <div className="mt-4 grid grid-cols-3 gap-2 text-center text-[11px]">
                <div className="rounded-xl bg-surface-2/60 p-2"><div className="text-fg-3">עובד</div><div className="num mt-0.5 font-semibold">{d?.employee_pct ?? "—"}%</div></div>
                <div className="rounded-xl bg-surface-2/60 p-2"><div className="text-fg-3">מעסיק</div><div className="num mt-0.5 font-semibold">{d?.employer_pct ?? "—"}%</div></div>
                <div className="rounded-xl bg-surface-2/60 p-2"><div className="text-fg-3">פיצויים</div><div className="num mt-0.5 font-semibold">{d?.severance_pct ?? "—"}%</div></div>
              </div>
              <div className="mt-3 flex items-center justify-between text-xs text-fg-3">
                <span className="flex items-center gap-1"><Percent className="h-3 w-3" />ד״נ: <span className="num">{d?.fee_deposit_pct ?? "—"}%</span> מהפקדה · <span className="num">{d?.fee_balance_pct ?? "—"}%</span> מצבירה</span>
              </div>
              {gap !== null && Math.abs(gap) > 1 && <div className="mt-2"><Badge tone="gold">פער מול צפוי בחודש {fmtMonth(last!.month, true)}: {fmtMoney(gap, { sign: true })}</Badge></div>}
              {last && <div className="mt-2 text-[11px] text-fg-3">הפקדה אחרונה ({fmtMonth(last.month, true)}): <span className="num">{fmtMoney(last.employee + last.employer + last.severance)}</span></div>}
              <div className="mt-4 flex gap-2">
                <Button size="sm" variant="secondary" onClick={() => setContrib(a)}><CalendarCheck className="h-3.5 w-3.5" />הזנת הפקדה</Button>
                <Button size="sm" variant="ghost" onClick={() => setDetails(a)}><Settings2 className="h-3.5 w-3.5" />פרטי מוצר</Button>
              </div>
            </Card>
          );
        })}
      </div>

      <div className="grid gap-5 xl:grid-cols-2">
        <Card>
          <CardHeader title="הפרשות חודשיות בפועל" subtitle="12 חודשים אחרונים" icon={<CalendarCheck className="h-4 w-4" />} />
          <div className="p-4 pt-2"><Chart option={barOpt} height={280} ariaLabel="הפרשות חודשיות" /></div>
        </Card>
        <Card>
          <CardHeader title="תחזית צבירה לפרישה (קרנות פנסיה)" subtitle={`הערכה בלבד · ${yearsLeft} שנים · תשואה 4.5% · ד״נ ${avgFee.toFixed(2)}% · הפקדה ${fmtMoney(monthlyIn)}/חודש`} icon={<Telescope className="h-4 w-4" />} />
          <div className="p-4 pt-2"><Chart option={projOpt} height={280} ariaLabel="תחזית צבירה לפרישה" /></div>
          <div className="grid grid-cols-2 gap-3 px-5 pb-5">
            <Stat label="צבירה צפויה (נומינלי)" value={<span className="num">{fmtMoney(proj.final.balance, { compact: true })}</span>} />
            <Stat label="בכסף של היום" value={<span className="num">{fmtMoney(proj.final.real, { compact: true })}</span>} sub={`אינפלציה ${live.settings.inflation_pct}%`} />
          </div>
        </Card>
      </div>

      <Card>
        <CardHeader title="יומן הפקדות" subtitle="הפרשות מוזנות כאן כתזרים חיצוני — אין להזין אותן שוב כהפקדה" icon={<CalendarCheck className="h-4 w-4" />} />
        <Table className="mt-2">
          <thead><tr><th>חודש</th><th>מוצר</th><th>שכר</th><th>עובד</th><th>מעסיק</th><th>פיצויים</th><th>סה״כ</th><th>סוג</th></tr></thead>
          <tbody>
            {[...contribs].sort((a, b) => b.month.localeCompare(a.month)).slice(0, 36).map((c) => (
              <tr key={c.id}>
                <td>{fmtMonth(c.month)}</td><td>{live.accounts.find((a) => a.id === c.account_id)?.name}</td>
                <td className="num text-fg-3">{fmtMoney(c.salary)}</td><td className="num">{fmtMoney(c.employee)}</td><td className="num">{fmtMoney(c.employer)}</td><td className="num">{fmtMoney(c.severance)}</td>
                <td className="num font-semibold">{fmtMoney(c.employee + c.employer + c.severance)}</td>
                <td><Badge tone={c.kind === "actual" ? "gain" : c.kind === "auto" ? "primary" : "neutral"}>{c.kind === "actual" ? "בפועל" : c.kind === "auto" ? "אוטומטי" : "צפוי"}</Badge></td>
              </tr>
            ))}
          </tbody>
        </Table>
      </Card>

      {contrib && <ContributionDialog account={contrib} onClose={() => setContrib(null)} />}
      {details && <DetailsDialog account={details} onClose={() => setDetails(null)} />}
    </div>
  );
}

function ContributionDialog({ account, onClose }: { account: Account; onClose: () => void }) {
  const w = useWealth();
  const d = w.live.pension_details.find((p) => p.account_id === account.id);
  const [month, setMonth] = React.useState(addMonthToMonth(monthOf(w.today), -1));
  const [salary, setSalary] = React.useState(d?.base_salary ? String(d.base_salary) : "");
  const s = parseAmount(salary);
  const calc = (pct: number | null | undefined) => (s !== null && pct ? String(Math.round(s * pct) / 100) : "");
  const [emp, setEmp] = React.useState(calc(d?.employee_pct));
  const [er, setEr] = React.useState(calc(d?.employer_pct));
  const [sev, setSev] = React.useState(calc(d?.severance_pct));
  // An actual entry replaces an automatic one for the same month (same row, kind → actual).
  const exists = w.live.pension_contributions.find((c) => c.account_id === account.id && c.month === month && c.kind === "actual") ?? w.live.pension_contributions.find((c) => c.account_id === account.id && c.month === month && c.kind === "auto");
  const save = async () => {
    const row: PensionContribution = { id: exists?.id ?? uid(), household_id: w.live.household.id, account_id: account.id, month, salary: s, employee: parseAmount(emp) ?? 0, employer: parseAmount(er) ?? 0, severance: parseAmount(sev) ?? 0, kind: "actual", notes: null };
    if (await w.actions.upsert("pension_contributions", [row], "ההפקדה נשמרה")) onClose();
  };
  return (
    <Modal open onOpenChange={(o) => !o && onClose()} title="הזנת הפקדה חודשית" description={account.name} size="sm" icon={<CalendarCheck className="h-5 w-5" />}
      footer={<><Button variant="ghost" onClick={onClose}>ביטול</Button><Button onClick={save}>שמירה</Button></>}>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="חודש"><Input type="month" dir="ltr" value={month} max={monthOf(w.today)} onChange={(e) => setMonth(e.target.value)} /></Field>
        <Field label="שכר מבוטח"><Input inputMode="decimal" dir="ltr" className="num" value={salary} onChange={(e) => setSalary(e.target.value)} onBlur={() => { if (!emp) setEmp(calc(d?.employee_pct)); if (!er) setEr(calc(d?.employer_pct)); if (!sev) setSev(calc(d?.severance_pct)); }} /></Field>
        <Field label="תגמולי עובד"><Input inputMode="decimal" dir="ltr" className="num" value={emp} onChange={(e) => setEmp(e.target.value)} /></Field>
        <Field label="תגמולי מעסיק"><Input inputMode="decimal" dir="ltr" className="num" value={er} onChange={(e) => setEr(e.target.value)} /></Field>
        <Field label="פיצויים"><Input inputMode="decimal" dir="ltr" className="num" value={sev} onChange={(e) => setSev(e.target.value)} /></Field>
      </div>
      {exists && <p className="mt-4 rounded-xl bg-gold/10 p-3 text-xs text-fg-2">כבר קיימת הפקדה לחודש זה — השמירה תעדכן אותה.</p>}
    </Modal>
  );
}

function DetailsDialog({ account, onClose }: { account: Account; onClose: () => void }) {
  const w = useWealth();
  const cur = w.live.pension_details.find((p) => p.account_id === account.id);
  const [d, setD] = React.useState<PensionDetails>(cur ?? { account_id: account.id, household_id: w.live.household.id, product_type: account.category === "study_fund" ? "study_fund" : "pension", track: null, tracks: [], owner_id: null, auto_contributions: false, auto_start_month: null, auto_deposit_day: 10, base_salary: null, insured_salary: null, employee_pct: null, employer_pct: null, severance_pct: null, fee_deposit_pct: null, fee_balance_pct: null, insurance_cost: null, expected_return_pct: null });
  const num = (k: keyof PensionDetails) => ({ value: d[k] === null || d[k] === undefined ? "" : String(d[k]), onChange: (e: React.ChangeEvent<HTMLInputElement>) => setD({ ...d, [k]: parseAmount(e.target.value) }), inputMode: "decimal" as const, dir: "ltr", className: "num" });
  const tracks = d.tracks?.length ? d.tracks : d.track ? [{ name: d.track, pct: 100 }] : [];
  const setTracks = (t: PensionTrack[]) => setD({ ...d, tracks: t, track: t.length ? t.map((x) => (t.length > 1 ? `${x.name} ${x.pct}%` : x.name)).join(" / ") : null });
  const total = Math.round(tracks.reduce((a, t) => a + (Number(t.pct) || 0), 0) * 1000) / 1000;
  const trackErr = tracks.length && Math.abs(total - 100) > 0.01 ? `סך החלוקה ${total}% — צריך להיות 100%` : tracks.some((t) => !t.name.trim()) ? "לכל מסלול צריך שם" : null;
  const autoErr = d.auto_contributions && !d.owner_id ? "בחרו של מי השכר" : d.auto_contributions && !d.auto_start_month ? "בחרו חודש התחלה" : null;
  const save = async () => { if (trackErr || autoErr) return; if (await w.actions.upsert("pension_details", [{ ...d, tracks }], "פרטי המוצר נשמרו")) onClose(); };
  const salaryOf = d.owner_id ? currentSalary(w.live.salary_profiles, d.owner_id, monthOf(w.today)) : null;
  const preview = salaryOf !== null ? contributionFor(d, salaryOf) : null;
  return (
    <Modal open onOpenChange={(o) => !o && onClose()} title="פרטי מוצר" description={account.name} size="lg" icon={<Settings2 className="h-5 w-5" />}
      footer={<><Button variant="ghost" onClick={onClose}>ביטול</Button><Button onClick={save} disabled={!!trackErr || !!autoErr}>שמירה</Button></>}>
      <div className="space-y-6">
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="סוג מוצר"><Select value={d.product_type} onChange={(e) => setD({ ...d, product_type: e.target.value as PensionDetails["product_type"] })}>{Object.entries(PRODUCT).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
          <Field label="עלות ביטוח חודשית"><Input {...num("insurance_cost")} /></Field>
          <Field label="תשואה צפויה %"><Input {...num("expected_return_pct")} /></Field>
        </div>

        <div className="rounded-2xl border border-line p-4">
          <div className="mb-3 flex items-center justify-between"><div className="text-sm font-medium">מסלולי השקעה</div><span className={`num text-xs ${trackErr ? "text-loss" : "text-fg-3"}`}>{tracks.length ? `סה״כ ${total}%` : ""}</span></div>
          <datalist id="pension-tracks">{TRACK_SUGGESTIONS.map((t) => <option key={t} value={t} />)}</datalist>
          <div className="space-y-2">
            {tracks.map((t, i) => (
              <div key={i} className="flex items-center gap-2">
                <Input list="pension-tracks" aria-label={`שם מסלול ${i + 1}`} placeholder="למשל: מסלול מניות" value={t.name} onChange={(e) => setTracks(tracks.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))} />
                <div className="relative w-28 shrink-0"><Input inputMode="decimal" dir="ltr" aria-label={`אחוז מסלול ${i + 1}`} className="num pl-7" value={t.pct} onChange={(e) => setTracks(tracks.map((x, j) => (j === i ? { ...x, pct: parseAmount(e.target.value) ?? 0 } : x)))} /><span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-xs text-fg-3">%</span></div>
                <button type="button" onClick={() => setTracks(tracks.filter((_, j) => j !== i))} className="text-fg-3 hover:text-loss" aria-label="הסרת מסלול"><Trash2 className="h-4 w-4" /></button>
              </div>
            ))}
          </div>
          {tracks.length > 0 && <TrackBar tracks={tracks} className="mt-3" />}
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <Button size="sm" variant="secondary" onClick={() => setTracks([...tracks, { name: "", pct: Math.max(0, Math.round((100 - total) * 1000) / 1000) }])}><Plus className="h-4 w-4" />הוספת מסלול</Button>
            {tracks.length >= 2 && <Button size="sm" variant="ghost" onClick={() => setTracks(tracks.map((t, i) => ({ ...t, pct: i === tracks.length - 1 ? Math.round((100 - Math.floor(100 / tracks.length * 100) / 100 * (tracks.length - 1)) * 100) / 100 : Math.floor(100 / tracks.length * 100) / 100 })))}>חלוקה שווה</Button>}
            {trackErr && <span className="text-xs text-loss">{trackErr}</span>}
          </div>
        </div>

        <div className="rounded-2xl border border-line p-4">
          <div className="mb-3 text-sm font-medium">הפקדות ודמי ניהול</div>
          <div className="grid gap-4 sm:grid-cols-3">
            <Field label="% עובד"><Input {...num("employee_pct")} /></Field>
            <Field label="% מעסיק (תגמולים)"><Input {...num("employer_pct")} /></Field>
            <Field label="% פיצויים"><Input {...num("severance_pct")} /></Field>
            <Field label="תקרת שכר להפקדה" hint="אופציונלי, למשל תקרת קרן השתלמות"><Input {...num("insured_salary")} /></Field>
            <Field label="ד״נ מהפקדה %"><Input {...num("fee_deposit_pct")} /></Field>
            <Field label="ד״נ מצבירה %"><Input {...num("fee_balance_pct")} /></Field>
          </div>
        </div>

        <div className="rounded-2xl border border-primary/25 bg-primary-soft/40 p-4">
          <div className="flex items-start justify-between gap-3">
            <div><div className="flex items-center gap-2 text-sm font-medium"><Bot className="h-4 w-4 text-primary" />הפקדות אוטומטיות לפי שכר</div><div className="mt-1 text-xs text-fg-3">משכורת כל חודש מופקדת ביום שנבחר בחודש שאחריו (ברירת מחדל: ה-10). ההפקדה (עובד, מעסיק ופיצויים) מחושבת מהשכר והאחוזים, והיתרה מתעדכנת בהערכה עד הדוח הבא מהקרן.</div></div>
            <Switch checked={d.auto_contributions} onChange={(v) => setD({ ...d, auto_contributions: v, auto_start_month: d.auto_start_month ?? monthOf(w.today) })} label="" />
          </div>
          {d.auto_contributions && (
            <div className="mt-4 grid gap-4 sm:grid-cols-3">
              <Field label="השכר של"><Select value={d.owner_id ?? ""} onChange={(e) => setD({ ...d, owner_id: e.target.value || null })}><option value="">בחירה…</option>{w.live.owners.map((o) => <option key={o.id} value={o.id}>{o.display_name}</option>)}</Select></Field>
              <Field label="החל ממשכורת חודש"><Input type="month" dir="ltr" value={d.auto_start_month ?? ""} onChange={(e) => setD({ ...d, auto_start_month: e.target.value || null })} /></Field>
              <Field label="יום ההפקדה בחודש שאחרי" hint="בדרך כלל עד ה-15; ברירת מחדל 10"><Input inputMode="numeric" dir="ltr" className="num" value={d.auto_deposit_day ?? 10} onChange={(e) => setD({ ...d, auto_deposit_day: Math.min(28, Math.max(1, parseInt(e.target.value) || 10)) })} /></Field>
              <div className="rounded-xl bg-surface-2/70 p-3 text-xs">
                {salaryOf === null ? <span className="text-gold">לא הוגדר שכר. מגדירים אותו ב<a href="/settings?tab=salary" className="underline">הגדרות ← שכר והפקדות קבועות</a></span> : preview && (
                  <><div className="text-fg-3">שכר <span className="num">{fmtMoney(salaryOf)}</span> → הפקדה חודשית</div><div className="num mt-1 text-base font-semibold">{fmtMoney(preview.employee + preview.employer + preview.severance)}</div><div className="num text-fg-3">עובד {fmtMoney(preview.employee)} · מעסיק {fmtMoney(preview.employer)} · פיצויים {fmtMoney(preview.severance)}</div></>
                )}
              </div>
              {autoErr && <span className="text-xs text-loss sm:col-span-3">{autoErr}</span>}
            </div>
          )}
        </div>
      </div>
    </Modal>
  );
}
