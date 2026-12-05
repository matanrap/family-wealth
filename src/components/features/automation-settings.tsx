"use client";
import * as React from "react";
import Link from "next/link";
import { Wallet, Repeat, Plus, Pencil, Trash2, Sparkles } from "lucide-react";
import { useWealth } from "@/components/providers/store";
import { Card, CardHeader, Button, Field, Input, Select, Switch, Badge, Table, EmptyState } from "@/components/ui/primitives";
import { Modal, Confirm } from "@/components/ui/dialog";
import { currentSalary, contributionFor } from "@/lib/finance/automation";
import { monthOf } from "@/lib/utils/dates";
import { fmtMoney, fmtMonth, parseAmount, uid } from "@/lib/utils/format";
import type { RecurringRule, SalaryProfile } from "@/lib/domain/types";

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
      <CardHeader title="שכר חודשי" subtitle="שכר ברוטו לכל אחד מבני הזוג. ההפקדות לפנסיה ולקרן ההשתלמות מחושבות ממנו לבד" icon={<Wallet className="h-4 w-4" />} />
      <div className="grid gap-4 p-5 md:grid-cols-2">
        {w.data.owners.map((o) => {
          const cur = currentSalary(w.data.salary_profiles, o.id, month);
          const hist = w.data.salary_profiles.filter((p) => p.owner_id === o.id).sort((a, b) => b.effective_from.localeCompare(a.effective_from));
          const funds = autoFunds.filter((d) => d.owner_id === o.id);
          return (
            <div key={o.id} className="rounded-2xl border border-line bg-surface-2/40 p-4" data-testid={`salary-${o.id}`}>
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2"><span className="h-2.5 w-2.5 rounded-full" style={{ background: o.color }} /><span className="font-medium">{o.display_name}</span></div>
                <Button size="sm" variant="secondary" onClick={() => setEdit({ owner_id: o.id, effective_from: month, gross_monthly: cur ?? undefined })}><Plus className="h-3.5 w-3.5" />עדכון שכר</Button>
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
        <span>כדי שההפקדות יירשמו לבד, מפעילים &quot;הפקדה אוטומטית&quot; בפרטי הקרן במסך <Link href="/pension" className="text-primary underline">פנסיה וחיסכון</Link>. בכל חודש שהסתיים נרשמת הפקדה של עובד, מעסיק ופיצויים לפי השכר והאחוזים. דיווח אמיתי שמוזן מחליף את ההפקדה האוטומטית.</span>
      </div>
      {edit && <SalaryDialog init={edit} onClose={() => setEdit(null)} />}
      <Confirm open={!!del} onOpenChange={(o) => !o && setDel(null)} title="מחיקת רשומת שכר" danger confirmLabel="מחיקה"
        body="ההפקדות האוטומטיות שכבר נרשמו לא יימחקו." onConfirm={() => del && w.actions.remove("salary_profiles", [del.id], "רשומת השכר נמחקה")} />
    </Card>
  );
}

function SalaryDialog({ init, onClose }: { init: Partial<SalaryProfile>; onClose: () => void }) {
  const w = useWealth();
  const [amount, setAmount] = React.useState(init.gross_monthly != null ? String(init.gross_monthly) : "");
  const [from, setFrom] = React.useState(init.effective_from ?? monthOf(w.today));
  const [notes, setNotes] = React.useState(init.notes ?? "");
  const owner = w.data.owners.find((o) => o.id === init.owner_id);
  const val = parseAmount(amount);
  const ok = val !== null && val > 0 && /^\d{4}-\d{2}$/.test(from);
  const save = async () => {
    if (!ok || !init.owner_id) return;
    // one profile per owner + month: editing the same month replaces it
    const same = w.data.salary_profiles.find((p) => p.owner_id === init.owner_id && p.effective_from === from && p.id !== init.id);
    if (same && init.id) await w.actions.remove("salary_profiles", [same.id]);
    const row: SalaryProfile = { id: init.id ?? same?.id ?? uid(), household_id: w.data.household.id, owner_id: init.owner_id, gross_monthly: val, effective_from: from, notes: notes || null, created_at: init.created_at ?? nowIso() };
    if (await w.actions.upsert("salary_profiles", [row], "השכר נשמר")) onClose();
  };
  return (
    <Modal open onOpenChange={(o) => !o && onClose()} title={`שכר — ${owner?.display_name ?? ""}`} description="שכר ברוטו חודשי. שינוי בשכר נרשם מחודש מסוים והלאה, וההיסטוריה נשמרת"
      footer={<><Button variant="ghost" onClick={onClose}>ביטול</Button><Button onClick={save} disabled={!ok}>שמירה</Button></>}>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="שכר ברוטו חודשי (₪)"><Input inputMode="decimal" dir="ltr" className="num" value={amount} onChange={(e) => setAmount(e.target.value)} autoFocus aria-label="שכר ברוטו" /></Field>
        <Field label="בתוקף מחודש"><Input type="month" dir="ltr" value={from} onChange={(e) => setFrom(e.target.value)} /></Field>
        <Field label="הערה" className="sm:col-span-2"><Input value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="למשל: העלאה שנתית" /></Field>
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
