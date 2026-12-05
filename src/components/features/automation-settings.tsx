"use client";
import * as React from "react";
import Link from "next/link";
import { Wallet, Repeat, Plus, Pencil, Trash2, Sparkles } from "lucide-react";
import { useWealth } from "@/components/providers/store";
import { Card, CardHeader, Button, Field, Input, Select, Switch, Badge, Table, EmptyState, Segmented } from "@/components/ui/primitives";
import { toast } from "sonner";
import { IL_DEFAULT_DEPOSIT_DAY, IL_PENSION_PRESETS, IL_RULES_YEAR, IL_STUDY_FUND } from "@/lib/domain/israel-payroll";
import { Modal, Confirm } from "@/components/ui/dialog";
import { currentSalary, contributionFor, depositDate } from "@/lib/finance/automation";
import { addMonthToMonth, monthOf } from "@/lib/utils/dates";
import { fmtDate, fmtMoney, fmtMonth, parseAmount, uid } from "@/lib/utils/format";
import type { Account, PensionDetails, RecurringRule, SalaryProfile } from "@/lib/domain/types";

const nowIso = () => new Date().toISOString();

/** Per-owner gross salary history. Pension / study-fund auto contributions read it. */
export function SalaryCard() {
  const w = useWealth();
  const month = monthOf(w.today);
  const [edit, setEdit] = React.useState<Partial<SalaryProfile> | null>(null);
  const [del, setDel] = React.useState<SalaryProfile | null>(null);
  const autoFunds = w.data.pension_details.filter((d) => d.auto_contributions);

  return (
    <Card>
      <CardHeader title="שכר והפקדות פנסיוניות" subtitle="שכר ברוטו לכל אחד מבני הזוג. ההפקדות לפנסיה ולקרן ההשתלמות מחושבות ממנו לבד ונרשמות ב-10 לכל חודש" icon={<Wallet className="h-4 w-4" />} />
      <div className="grid gap-4 p-5 md:grid-cols-2">
        {w.data.owners.map((o) => {
          const cur = currentSalary(w.data.salary_profiles, o.id, month);
          const hist = w.data.salary_profiles.filter((p) => p.owner_id === o.id).sort((a, b) => b.effective_from.localeCompare(a.effective_from));
          const funds = autoFunds.filter((d) => d.owner_id === o.id);
          return (
            <div key={o.id} className="rounded-2xl border border-line bg-surface-2/40 p-4" data-testid={`salary-${o.id}`}>
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2"><span className="h-2.5 w-2.5 rounded-full" style={{ background: o.color }} /><span className="font-medium">{o.display_name}</span></div>
                <Button size="sm" variant="secondary" onClick={() => setEdit({ owner_id: o.id, effective_from: month, gross_monthly: cur ?? undefined })}><Plus className="h-3.5 w-3.5" />עדכון שכר והפקדות</Button>
              </div>
              <div className="mt-3 text-2xl font-semibold num">{cur === null ? <span className="text-base font-normal text-fg-3">לא הוגדר</span> : fmtMoney(cur)}</div>
              <div className="text-xs text-fg-3">ברוטו לחודש{cur !== null ? " · בתוקף החודש" : ""}</div>
              {funds.length > 0 && cur !== null && (
                <ul className="mt-3 space-y-1 text-xs text-fg-2">
                  {funds.map((d) => {
                    const a = w.data.accounts.find((x) => x.id === d.account_id);
                    const c = contributionFor(d, cur);
                    return <li key={d.account_id} className="flex justify-between gap-2"><span>{a?.name}</span><span className="num">{fmtMoney(c.employee + c.employer + c.severance)} לחודש</span></li>;
                  })}
                </ul>
              )}
              {hist.length > 0 && (
                <details className="mt-3 text-xs">
                  <summary className="cursor-pointer text-fg-3">היסטוריית שכר ({hist.length})</summary>
                  <ul className="mt-2 space-y-1">
                    {hist.map((p) => (
                      <li key={p.id} className="flex items-center justify-between gap-2">
                        <span>מ־{fmtMonth(p.effective_from)}</span>
                        <span className="flex items-center gap-1"><span className="num">{fmtMoney(p.gross_monthly)}</span>
                          <button className="rounded p-1 text-fg-3 hover:bg-surface-2" aria-label="עריכה" onClick={() => setEdit(p)}><Pencil className="h-3 w-3" /></button>
                          <button className="rounded p-1 text-fg-3 hover:bg-surface-2" aria-label="מחיקה" onClick={() => setDel(p)}><Trash2 className="h-3 w-3" /></button>
                        </span>
                      </li>
                    ))}
                  </ul>
                </details>
              )}
            </div>
          );
        })}
      </div>
      <div className="flex items-start gap-2 border-t border-line px-5 py-3 text-xs text-fg-3">
        <Sparkles className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary" />
        <span>ב&quot;עדכון שכר והפקדות&quot; בוחרים את קרן הפנסיה ואת קרן ההשתלמות ואת האחוזים (ברירת המחדל לפי החוק בישראל). משכורת כל חודש מופקדת לבד ב-10 בחודש שאחריו: עובד, מעסיק ופיצויים. דיווח אמיתי מהקרן מחליף את ההפקדה האוטומטית. אפשר לכוונן כל קרן גם במסך <Link href="/pension" className="text-primary underline">פנסיה וחיסכון</Link>.</span>
      </div>
      {edit && <SalaryDialog init={edit} onClose={() => setEdit(null)} />}
      <Confirm open={!!del} onOpenChange={(o) => !o && setDel(null)} title="מחיקת רשומת שכר" danger confirmLabel="מחיקה"
        body="ההפקדות האוטומטיות שכבר נרשמו לא יימחקו." onConfirm={() => del && w.actions.remove("salary_profiles", [del.id], "רשומת השכר נמחקה")} />
    </Card>
  );
}

type FundPlan = { enabled: boolean; accountId: string; employee: string; employer: string; severance: string; ceiling: string };
const NEW = "__new__";

function SalaryDialog({ init, onClose }: { init: Partial<SalaryProfile>; onClose: () => void }) {
  const w = useWealth();
  const ownerId = init.owner_id!;
  const owner = w.data.owners.find((o) => o.id === ownerId);
  const [amount, setAmount] = React.useState(init.gross_monthly != null ? String(init.gross_monthly) : "");
  const [from, setFrom] = React.useState(init.effective_from ?? monthOf(w.today));
  const [notes, setNotes] = React.useState(init.notes ?? "");
  const [saving, setSaving] = React.useState(false);

  // the owner's existing pension / study funds (owned only by them, or already linked to their salary)
  const mine = (cat: "pension" | "study_fund") => w.data.accounts.filter((a) => a.status === "active" && a.category === cat && (a.ownership.some((o) => o.owner_id === ownerId && o.pct === 100) || w.data.pension_details.some((d) => d.account_id === a.id && d.owner_id === ownerId)));
  const pensions = mine("pension"), studies = mine("study_fund");
  const detailsOf = (id: string) => w.data.pension_details.find((d) => d.account_id === id);
  const startPlan = (list: typeof pensions, kind: "pension" | "study"): FundPlan => {
    const acc = list.find((a) => detailsOf(a.id)?.auto_contributions) ?? list[0];
    const d = acc ? detailsOf(acc.id) : undefined;
    const def = kind === "pension" ? { e: IL_PENSION_PRESETS.mandatory.employee, r: IL_PENSION_PRESETS.mandatory.employer, s: IL_PENSION_PRESETS.mandatory.severance, c: null } : { e: IL_STUDY_FUND.employee, r: IL_STUDY_FUND.employer, s: 0, c: IL_STUDY_FUND.ceiling };
    return {
      enabled: kind === "pension" ? true : !!acc,
      accountId: acc?.id ?? NEW,
      employee: String(d?.employee_pct ?? def.e), employer: String(d?.employer_pct ?? def.r), severance: String(d?.severance_pct ?? def.s),
      ceiling: d?.insured_salary != null ? String(d.insured_salary) : def.c != null ? String(def.c) : "",
    };
  };
  const [pen, setPen] = React.useState<FundPlan>(() => startPlan(pensions, "pension"));
  const [stu, setStu] = React.useState<FundPlan>(() => startPlan(studies, "study"));
  const firstLinked = [...pensions, ...studies].map((a) => detailsOf(a.id)).find((d) => d?.auto_contributions);
  const [day, setDay] = React.useState(String(firstLinked?.auto_deposit_day ?? IL_DEFAULT_DEPOSIT_DAY));

  const val = parseAmount(amount);
  const ok = val !== null && val > 0 && /^\d{4}-\d{2}$/.test(from);
  const pct = (s: string) => parseAmount(s) ?? 0;
  const prevMonth = addMonthToMonth(monthOf(w.today), -1);
  const dd = Math.min(28, Math.max(1, parseInt(day) || IL_DEFAULT_DEPOSIT_DAY));
  const preview = (p: FundPlan, cap: boolean) => val === null ? null : contributionFor({ employee_pct: pct(p.employee), employer_pct: pct(p.employer), severance_pct: pct(p.severance), insured_salary: cap ? parseAmount(p.ceiling) : null }, val);
  const pv = pen.enabled ? preview(pen, false) : null, sv = stu.enabled ? preview(stu, true) : null;
  const presetOf = (p: FundPlan) => (Object.entries(IL_PENSION_PRESETS).find(([, x]) => pct(p.employee) === x.employee && pct(p.employer) === x.employer && pct(p.severance) === x.severance)?.[0] ?? "custom") as keyof typeof IL_PENSION_PRESETS | "custom";

  const save = async () => {
    if (!ok) return;
    setSaving(true);
    const hid = w.data.household.id;
    // 1) salary (one profile per owner + month: same month replaces)
    const same = w.data.salary_profiles.find((p) => p.owner_id === ownerId && p.effective_from === from && p.id !== init.id);
    if (same && init.id) await w.actions.remove("salary_profiles", [same.id]);
    const row: SalaryProfile = { id: init.id ?? same?.id ?? uid(), household_id: hid, owner_id: ownerId, gross_monthly: val!, effective_from: from, notes: notes || null, created_at: init.created_at ?? nowIso() };
    let good = await w.actions.upsert("salary_profiles", [row]);
    // 2) funds: link to this salary with the chosen rates
    const link = async (p: FundPlan, cat: "pension" | "study_fund") => {
      let id = p.accountId;
      if (id === NEW) {
        id = uid();
        const name = `${cat === "pension" ? "קרן פנסיה" : "קרן השתלמות"} – ${owner?.display_name ?? ""}`;
        const acc: Account = {
          id, household_id: hid, name, category: cat, subtype: null, institution: null, currency: "ILS", ownership: [{ owner_id: ownerId, pct: 100 }],
          liquidity: cat === "pension" ? "pension" : "future_date", liquidity_date: null, opened_at: null, closed_at: null, status: "active",
          include_in_net_worth: true, include_in_liquid: false, include_in_home_equity: false, planned_monthly_deposit: null, includes_severance: cat === "pension",
          portfolio_mode: null, cash_target_pct: null, holding_pct: 100, color: null, icon: null, notes: "נוצר מהגדרת השכר", sort_order: w.data.accounts.length + 1, created_at: nowIso(),
        };
        good = (await w.actions.saveAccount(acc, null)) && good;
      }
      const cur = detailsOf(id);
      const det: PensionDetails = {
        account_id: id, household_id: hid, product_type: cat === "pension" ? "pension" : "study_fund", track: cur?.track ?? null, tracks: cur?.tracks ?? [],
        owner_id: ownerId, auto_contributions: true, auto_start_month: cur?.auto_contributions && cur.auto_start_month ? cur.auto_start_month : prevMonth, auto_deposit_day: dd,
        base_salary: val!, insured_salary: cat === "study_fund" ? parseAmount(p.ceiling) : cur?.insured_salary ?? null,
        employee_pct: pct(p.employee), employer_pct: pct(p.employer), severance_pct: cat === "study_fund" ? 0 : pct(p.severance),
        fee_deposit_pct: cur?.fee_deposit_pct ?? null, fee_balance_pct: cur?.fee_balance_pct ?? null, insurance_cost: cur?.insurance_cost ?? null, expected_return_pct: cur?.expected_return_pct ?? null,
      };
      good = (await w.actions.upsert("pension_details", [det])) && good;
    };
    const unlink = async (list: typeof pensions) => {
      const rows = list.map((a) => detailsOf(a.id)).filter((d): d is PensionDetails => !!d && d.auto_contributions && d.owner_id === ownerId).map((d) => ({ ...d, auto_contributions: false }));
      if (rows.length) good = (await w.actions.upsert("pension_details", rows)) && good;
    };
    if (pen.enabled) await link(pen, "pension"); else await unlink(pensions);
    if (stu.enabled) await link(stu, "study_fund"); else await unlink(studies);
    setSaving(false);
    if (good) { toast.success("השכר וההפקדות נשמרו", { description: `ההפקדות יירשמו לבד ב-${dd} לכל חודש` }); onClose(); }
  };

  // a render helper (not a component), so inputs keep focus while typing
  const fundBox = ({ title, plan, set, list, kind }: { title: string; plan: FundPlan; set: (p: FundPlan) => void; list: typeof pensions; kind: "pension" | "study" }) => {
    const v = kind === "pension" ? pv : sv;
    return (
      <div className={`rounded-2xl border p-4 transition-colors ${plan.enabled ? "border-gold/35 bg-gold/5" : "border-line"}`}>
        <div className="flex items-center justify-between gap-2">
          <div className="text-sm font-medium">{title}</div>
          <Switch checked={plan.enabled} onChange={(e) => set({ ...plan, enabled: e })} label={kind === "study" ? "יש קרן השתלמות" : "הפקדה לפנסיה"} />
        </div>
        {plan.enabled && (
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <Field label="הקרן" className="sm:col-span-2">
              <Select value={plan.accountId} onChange={(e) => set({ ...plan, accountId: e.target.value })} aria-label={`${title} – קרן`}>
                {list.map((a) => <option key={a.id} value={a.id}>{a.name}{a.institution ? ` · ${a.institution}` : ""}</option>)}
                <option value={NEW}>+ קרן חדשה ({kind === "pension" ? "קרן פנסיה" : "קרן השתלמות"} – {owner?.display_name})</option>
              </Select>
            </Field>
            {kind === "pension" && (
              <div className="sm:col-span-2">
                <Segmented size="sm" value={presetOf(plan)} onChange={(k) => { if (k !== "custom") { const x = IL_PENSION_PRESETS[k]; set({ ...plan, employee: String(x.employee), employer: String(x.employer), severance: String(x.severance) }); } }}
                  options={[...Object.entries(IL_PENSION_PRESETS).map(([k, x]) => ({ value: k as keyof typeof IL_PENSION_PRESETS, label: x.label })), { value: "custom" as const, label: "מותאם אישית" }]} />
              </div>
            )}
            <Field label="עובד %"><Input inputMode="decimal" dir="ltr" className="num" value={plan.employee} onChange={(e) => set({ ...plan, employee: e.target.value })} aria-label={`${title} – עובד`} /></Field>
            <Field label={kind === "pension" ? "מעסיק (תגמולים) %" : "מעסיק %"}><Input inputMode="decimal" dir="ltr" className="num" value={plan.employer} onChange={(e) => set({ ...plan, employer: e.target.value })} aria-label={`${title} – מעסיק`} /></Field>
            {kind === "pension"
              ? <Field label="מעסיק (פיצויים) %"><Input inputMode="decimal" dir="ltr" className="num" value={plan.severance} onChange={(e) => set({ ...plan, severance: e.target.value })} aria-label={`${title} – פיצויים`} /></Field>
              : <Field label="תקרת שכר (₪)" hint={`פטור ממס עד ₪${IL_STUDY_FUND.ceiling.toLocaleString("he-IL")} (${IL_RULES_YEAR})`}><Input inputMode="decimal" dir="ltr" className="num" value={plan.ceiling} onChange={(e) => set({ ...plan, ceiling: e.target.value })} aria-label="תקרת שכר לקרן השתלמות" /></Field>}
            {v && (
              <div className="rounded-xl bg-surface-2/70 p-3 text-xs sm:col-span-2" data-testid={`preview-${kind}`}>
                <div className="flex items-baseline justify-between gap-2"><span className="text-fg-3">הפקדה חודשית{v.base !== val ? <> (לפי תקרה <span className="num">{fmtMoney(v.base)}</span>)</> : null}</span><span className="num text-base font-semibold">{fmtMoney(v.employee + v.employer + v.severance)}</span></div>
                <div className="num mt-0.5 text-fg-3">עובד {fmtMoney(v.employee)} · מעסיק {fmtMoney(v.employer)}{kind === "pension" ? ` · פיצויים ${fmtMoney(v.severance)}` : ""}</div>
              </div>
            )}
          </div>
        )}
      </div>
    );
  };

  return (
    <Modal open onOpenChange={(o) => !o && onClose()} size="lg" title={`שכר והפקדות — ${owner?.display_name ?? ""}`} description="השכר קובע לבד את ההפקדות לפנסיה ולקרן ההשתלמות בכל חודש"
      footer={<><Button variant="ghost" onClick={onClose}>ביטול</Button><Button onClick={save} disabled={!ok} loading={saving}>שמירה</Button></>}>
      <div className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="שכר ברוטו חודשי (₪)" hint="שכר רגיל, בלי שעות נוספות"><Input inputMode="decimal" dir="ltr" className="num" value={amount} onChange={(e) => setAmount(e.target.value)} autoFocus aria-label="שכר ברוטו" /></Field>
          <Field label="בתוקף מחודש"><Input type="month" dir="ltr" value={from} onChange={(e) => setFrom(e.target.value)} /></Field>
          <Field label="יום ההפקדה בחודש" hint="משכורת חודש X מופקדת ביום זה בחודש X+1"><Input inputMode="numeric" dir="ltr" className="num" value={day} onChange={(e) => setDay(e.target.value)} aria-label="יום ההפקדה" /></Field>
        </div>
        <div className="grid gap-4 md:grid-cols-2">
          {fundBox({ title: "פנסיה", plan: pen, set: setPen, list: pensions, kind: "pension" })}
          {fundBox({ title: "קרן השתלמות", plan: stu, set: setStu, list: studies, kind: "study" })}
        </div>
        {(pv || sv) && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-line bg-surface-2/40 px-4 py-3 text-sm">
            <span>סה״כ הפקדות בחודש</span>
            <span className="num font-semibold">{fmtMoney((pv ? pv.employee + pv.employer + pv.severance : 0) + (sv ? sv.employee + sv.employer : 0))}</span>
            <span className="w-full text-xs text-fg-3">ההפקדה הבאה תירשם ב-<span className="num">{depositDate(prevMonth, dd) > w.today ? fmtDate(depositDate(prevMonth, dd)) : fmtDate(depositDate(monthOf(w.today), dd))}</span>. דיווח אמיתי מהקרן מחליף את ההפקדה האוטומטית של אותו חודש.</span>
          </div>
        )}
        <details className="rounded-2xl border border-line p-4 text-xs leading-relaxed text-fg-2">
          <summary className="cursor-pointer text-sm font-medium text-fg">איך זה עובד בישראל? ({IL_RULES_YEAR})</summary>
          <ul className="mt-3 list-disc space-y-1.5 pr-5">
            <li><b>פנסיה חובה</b> (צו ההרחבה, מ-2017): 18.5% מהשכר. 6% מהעובד, 6.5% מהמעסיק לתגמולים ו-6% מהמעסיק לפיצויים.</li>
            <li><b>סעיף 14 מלא:</b> המעסיק מפקיד 8.33% לפיצויים במקום 6%. בהסכם קיבוצי או בהסדר מיטיב השיעורים יכולים להיות גבוהים יותר.</li>
            <li><b>בסיס החישוב:</b> השכר הרגיל, בלי שעות נוספות, אלא אם בחוזה נקבע בסיס גבוה יותר.</li>
            <li><b>קרן השתלמות</b> לא מחויבת בחוק, אלא לפי חוזה העבודה. השיעור המקובל: 2.5% מהעובד ו-7.5% מהמעסיק. הפקדות המעסיק פטורות ממס עד שכר של ₪15,712 לחודש. על החלק שמעל התקרה משלמים מס.</li>
            <li><b>מועד ההפקדה:</b> המעסיק מעביר את ההפקדות אחרי תשלום השכר, עד ה-15 בחודש העוקב. כאן ההפקדה נרשמת ב-{dd} לחודש.</li>
          </ul>
          <p className="mt-2 text-fg-3">הנתונים כלליים ומיועדים להערכה. השיעורים שלכם מופיעים בתלוש השכר ובדוח מהקרן.</p>
        </details>
        <Field label="הערה"><Input value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="למשל: העלאה שנתית" /></Field>
      </div>
    </Modal>
  );
}

/** Standing orders / recurring deposits. With `accountId` only that account's rules are shown. */
export function RecurringRulesCard({ accountId }: { accountId?: string }) {
  const w = useWealth();
  const [edit, setEdit] = React.useState<Partial<RecurringRule> | null>(null);
  const [del, setDel] = React.useState<RecurringRule | null>(null);
  const rules = w.data.recurring_rules.filter((r) => !accountId || r.account_id === accountId || r.source_account_id === accountId);
  const name = (id: string | null) => (id ? w.data.accounts.find((a) => a.id === id)?.name ?? "—" : "—");
  const booked = (r: RecurringRule) => w.data.transactions.filter((t) => t.recurring_rule_id === r.id).length;
  return (
    <Card>
      <CardHeader title="הפקדות קבועות" subtitle="הוראות קבע שנרשמות לבד בכל חודש" icon={<Repeat className="h-4 w-4" />}
        action={<Button size="sm" variant="secondary" onClick={() => setEdit({ account_id: accountId, day_of_month: 10, start_month: monthOf(w.today), update_balance: true, active: true })}><Plus className="h-3.5 w-3.5" />הוראת קבע</Button>} />
      {rules.length === 0 ? (
        <EmptyState icon={<Repeat className="h-5 w-5" />} title="אין הפקדות קבועות" body="למשל: 1,000 ₪ בכל חודש מהעו״ש לחיסכון לילדים" className="py-8" />
      ) : (
        <Table>
          <thead><tr><th>שם</th>{!accountId && <th>לחשבון</th>}<th>מחשבון</th><th>סכום</th><th>יום</th><th>תקופה</th><th>נרשמו</th><th /></tr></thead>
          <tbody>
            {rules.map((r) => (
              <tr key={r.id}>
                <td className="font-medium">{r.name} {!r.active && <Badge tone="neutral">מושהה</Badge>}</td>
                {!accountId && <td>{name(r.account_id)}</td>}
                <td>{name(r.source_account_id)}</td>
                <td className="num">{fmtMoney(r.amount)}</td>
                <td className="num">{r.day_of_month}</td>
                <td className="text-xs">{fmtMonth(r.start_month, true)}{r.end_month ? ` – ${fmtMonth(r.end_month, true)}` : " והלאה"}</td>
                <td className="num">{booked(r)}</td>
                <td className="whitespace-nowrap">
                  <button className="rounded p-1.5 text-fg-3 hover:bg-surface-2" aria-label="עריכה" onClick={() => setEdit(r)}><Pencil className="h-3.5 w-3.5" /></button>
                  <button className="rounded p-1.5 text-fg-3 hover:bg-surface-2" aria-label="מחיקה" onClick={() => setDel(r)}><Trash2 className="h-3.5 w-3.5" /></button>
                </td>
              </tr>
            ))}
          </tbody>
        </Table>
      )}
      <p className="border-t border-line px-5 py-3 text-xs text-fg-3">כל הפקדה נרשמת כתנועה (העברה פנימית אם נבחר חשבון מקור, ולכן לא נספרת כהכנסה). כשמסומן &quot;עדכון יתרה&quot;, נוספת יתרה משוערת עד העדכון האמיתי הבא.</p>
      {edit && <RuleDialog init={edit} onClose={() => setEdit(null)} />}
      <Confirm open={!!del} onOpenChange={(o) => !o && setDel(null)} title="מחיקת הוראת קבע" danger confirmLabel="מחיקה"
        body="הוראת הקבע תימחק. הפקדות שכבר נרשמו יישארו בהיסטוריה." onConfirm={() => del && w.actions.remove("recurring_rules", [del.id], "הוראת הקבע נמחקה")} />
    </Card>
  );
}

function RuleDialog({ init, onClose }: { init: Partial<RecurringRule>; onClose: () => void }) {
  const w = useWealth();
  const accounts = w.data.accounts.filter((a) => a.status === "active" && a.category !== "portfolio");
  const [r, setR] = React.useState<Partial<RecurringRule>>(init);
  const [amount, setAmount] = React.useState(init.amount != null ? String(init.amount) : "");
  const val = parseAmount(amount);
  const ok = !!r.name?.trim() && !!r.account_id && val !== null && val > 0 && r.account_id !== r.source_account_id && !!r.start_month && (!r.end_month || r.end_month >= r.start_month);
  const set = (p: Partial<RecurringRule>) => setR((x) => ({ ...x, ...p }));
  const save = async () => {
    if (!ok) return;
    const row: RecurringRule = {
      id: r.id ?? uid(), household_id: w.data.household.id, name: r.name!.trim(), account_id: r.account_id!, source_account_id: r.source_account_id || null,
      amount: val!, day_of_month: Math.min(28, Math.max(1, Number(r.day_of_month) || 1)), start_month: r.start_month!, end_month: r.end_month || null,
      update_balance: r.update_balance ?? true, active: r.active ?? true, notes: r.notes ?? null, created_at: r.created_at ?? nowIso(),
    };
    if (await w.actions.upsert("recurring_rules", [row], "הוראת הקבע נשמרה")) onClose();
  };
  return (
    <Modal open onOpenChange={(o) => !o && onClose()} title={init.id ? "עריכת הוראת קבע" : "הוראת קבע חדשה"} description="הפקדה חודשית שנרשמת לבד בתאריך שנבחר"
      footer={<><Button variant="ghost" onClick={onClose}>ביטול</Button><Button onClick={save} disabled={!ok}>שמירה</Button></>}>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="שם" className="sm:col-span-2"><Input value={r.name ?? ""} onChange={(e) => set({ name: e.target.value })} placeholder="למשל: חיסכון לילדים" aria-label="שם הוראת הקבע" /></Field>
        <Field label="לחשבון"><Select value={r.account_id ?? ""} onChange={(e) => set({ account_id: e.target.value })} aria-label="לחשבון"><option value="">בחירה…</option>{accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</Select></Field>
        <Field label="מחשבון (רשות)" hint="ריק = הפקדה מבחוץ, למשל מהמשכורת"><Select value={r.source_account_id ?? ""} onChange={(e) => set({ source_account_id: e.target.value || null })}><option value="">ללא</option>{accounts.filter((a) => a.id !== r.account_id).map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</Select></Field>
        <Field label="סכום חודשי (₪)"><Input inputMode="decimal" dir="ltr" className="num" value={amount} onChange={(e) => setAmount(e.target.value)} aria-label="סכום חודשי" /></Field>
        <Field label="יום בחודש" hint="1–28"><Input inputMode="numeric" dir="ltr" className="num" value={r.day_of_month ?? ""} onChange={(e) => set({ day_of_month: parseAmount(e.target.value) ?? undefined })} /></Field>
        <Field label="מחודש"><Input type="month" dir="ltr" value={r.start_month ?? ""} onChange={(e) => set({ start_month: e.target.value })} /></Field>
        <Field label="עד חודש (רשות)"><Input type="month" dir="ltr" value={r.end_month ?? ""} onChange={(e) => set({ end_month: e.target.value || null })} /></Field>
        <div className="space-y-3 sm:col-span-2">
          <Switch checked={r.update_balance ?? true} onChange={(v) => set({ update_balance: v })} label="עדכון יתרה משוערת עד העדכון האמיתי הבא" />
          <Switch checked={r.active ?? true} onChange={(v) => set({ active: v })} label="פעילה" />
        </div>
      </div>
    </Modal>
  );
}
