"use client";
import * as React from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { ArrowRight, Pencil, History, Trash2, Wrench, Plus, ArrowDownLeft, ArrowUpRight, Gauge } from "lucide-react";
import { useWealth } from "@/components/providers/store";
import { Card, CardHeader, Button, Table, Badge, Input, Field, EmptyState, Textarea } from "@/components/ui/primitives";
import { Modal, Confirm } from "@/components/ui/dialog";
import { Money, Delta, DataTag } from "@/components/ui/money";
import { AccountIcon, accountColor } from "@/components/ui/icon";
import { Chart, useChartTheme } from "@/components/charts/chart";
import { lineOption } from "@/components/charts/presets";
import { AccountDialog } from "@/components/features/account-dialog";
import { Stat } from "@/components/features/widgets";
import { RecurringRulesCard } from "@/components/features/automation-settings";
import { CATEGORY_META, LIQUIDITY_META, TX_META, RETURN_BEARING, grossOf, isPartial, shareLabel, shareOf, holdingFrac } from "@/lib/domain/meta";
import { accountValueAt, fxRateAt } from "@/lib/finance/valuation";
import { allFlows, flowSign } from "@/lib/finance/flows";
import { periodPerformance, twrMonthly, accountXirr, METHOD_LABEL, type ReturnResult } from "@/lib/finance/returns";
import { seriesDates, daysBetween } from "@/lib/utils/dates";
import { fmtDate, fmtDateTime, fmtMoney, fmtPct, parseAmount, uid } from "@/lib/utils/format";
import type { ValuationSnapshot } from "@/lib/domain/types";

const UPDATE_LABEL: Record<string, string> = { initial: "ראשוני", regular: "עדכון", unchanged: "ללא שינוי", correction: "תיקון", daily_auto: "אוטומטי יומי" };

export default function AccountDetailPage() {
  const { id } = useParams<{ id: string }>();
  const w = useWealth();
  const t = useChartTheme();
  const { live, index, today, range } = w;
  const account = live.accounts.find((a) => a.id === id);
  const [edit, setEdit] = React.useState(false);
  const [entry, setEntry] = React.useState<{ mode: "update" | "correction"; target?: ValuationSnapshot } | null>(null);
  const [del, setDel] = React.useState<ValuationSnapshot | null>(null);

  const flows = React.useMemo(() => allFlows(live), [live]);
  const raw = React.useMemo(() => w.data.snapshots.filter((s) => s.account_id === id).sort((a, b) => b.valuation_date.localeCompare(a.valuation_date) || b.entered_at.localeCompare(a.entered_at)), [w.data.snapshots, id]);
  const supersededIds = new Set(raw.map((s) => s.supersedes_id).filter(Boolean));

  if (!account) return <Card><EmptyState icon={<History className="h-6 w-6" />} title="החשבון לא נמצא" body="ייתכן שנמחק, או שאין לך הרשאה לצפות בו." action={<Link href="/accounts"><Button variant="secondary">חזרה לנכסים</Button></Link>} /></Card>;

  const cur = accountValueAt(account, today, index);
  const color = accountColor(account);
  const first = index.byAccount.get(account.id)?.[0]?.valuation_date ?? range.from;
  const from = range.from < first ? first : range.from;
  const dates = seriesDates(from, today);
  const pts = dates.map((d) => accountValueAt(account, d, index).value_ils);
  const option = lineOption(t, dates, [{ name: account.name, color, data: pts, area: true, width: 2.6 }], { yMin: "dataMin" });
  const returnBearing = RETURN_BEARING.includes(account.category);
  const perf = periodPerformance(account, from, today, index, flows);
  const twr = returnBearing ? twrMonthly(account, from, today, index, flows) : null;
  const xirr = returnBearing ? accountXirr(account, from, today, index, flows) : null;
  const txs = flows.filter((f) => flowSign(f, account.id) !== 0 || f.account_id === account.id).sort((a, b) => b.date.localeCompare(a.date)).slice(0, 40);
  const owners = account.ownership.map((o) => `${live.owners.find((x) => x.id === o.owner_id)?.display_name ?? "?"} ${o.pct}%`).join(" · ");

  const ret = (r: ReturnResult | null) => r === null ? null : r.value === null ? <span className="text-xs text-fg-3" title={r.reason}>לא ניתן לחשב · {r.reason}</span> : <Delta pct={r.value * 100} size="sm" />;

  return (
    <div className="space-y-5">
      <Link href="/accounts" className="inline-flex items-center gap-1 text-sm text-fg-3 hover:text-fg"><ArrowRight className="h-4 w-4" />נכסים וחשבונות</Link>
      <Card className="relative overflow-hidden p-6">
        <div aria-hidden className="pointer-events-none absolute -left-16 -top-16 h-56 w-56 rounded-full opacity-20 blur-3xl" style={{ background: color }} />
        <div className="relative flex flex-col gap-5 md:flex-row md:items-center md:justify-between">
          <div className="flex items-center gap-4">
            <AccountIcon account={account} size={56} />
            <div>
              <h1 className="text-2xl font-bold">{account.name}</h1>
              <div className="mt-1 flex flex-wrap items-center gap-2 text-sm text-fg-3">
                <span>{CATEGORY_META[account.category].label}</span>{account.institution && <span>· {account.institution}</span>}
                <Badge>{LIQUIDITY_META[account.liquidity].label}</Badge>{account.currency !== "ILS" && <Badge tone="primary">{account.currency}</Badge>}
                {account.status === "closed" && <Badge tone="loss">סגור</Badge>}
              </div>
              <div className="mt-1 text-xs text-fg-3">בעלות: {owners}{isPartial(account) && <> · <span className="text-gold">משק הבית מחזיק {shareLabel(account.holding_pct)} מהנכס</span></>}</div>
            </div>
          </div>
          <div className="text-left md:text-right">
            <div className="text-3xl font-extrabold"><Money value={cur.value_ils} /></div>
            <div className="mt-1 flex items-center gap-2 md:justify-end">
              {cur.snapshot && isPartial(account) && <span className="num text-xs text-fg-3">שווי שוק מלא {fmtMoney(grossOf(cur.snapshot, account), { currency: account.currency })} · חלקנו {Math.round(holdingFrac(account) * 1000) / 10}%</span>}
              {cur.snapshot && account.currency !== "ILS" && <span className="num text-xs text-fg-3">{fmtMoney(cur.snapshot.value_original, { currency: account.currency })} · שער {cur.snapshot.fx_rate.toFixed(4)}</span>}
              {cur.status === "stale" ? <DataTag kind="stale" date={cur.as_of} /> : cur.status === "missing" ? <DataTag kind="missing" /> : <DataTag kind={cur.snapshot?.source === "computed" ? "computed" : cur.snapshot?.source === "auto" ? "auto" : "manual"} date={cur.as_of} />}
            </div>
          </div>
        </div>
        <div className="relative mt-5 flex flex-wrap gap-2">
          <Button onClick={() => setEntry({ mode: "update" })}><Plus className="h-4 w-4" />עדכון שווי</Button>
          <Button variant="secondary" onClick={() => setEdit(true)}><Pencil className="h-4 w-4" />עריכת פרטים</Button>
          {account.category === "portfolio" && account.portfolio_mode === "advanced" && <Link href={`/investments/${account.id}`}><Button variant="outline">ניהול התיק</Button></Link>}
        </div>
      </Card>

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <Card>
          <CardHeader title="היסטוריית שווי" subtitle={<span className="num">{fmtDate(from)} – {fmtDate(today)}</span>} icon={<History className="h-4 w-4" />} />
          <div className="p-4 pt-2">{pts.filter((p) => p !== null).length > 1 ? <Chart option={option} height={300} ariaLabel={`היסטוריית שווי ${account.name}`} /> : <EmptyState icon={<History className="h-6 w-6" />} title="אין מספיק עדכונים" className="py-10" />}</div>
        </Card>
        <Card>
          <CardHeader title="ביצועים בתקופה" subtitle="רווח = שינוי בשווי פחות הפקדות נטו" icon={<Gauge className="h-4 w-4" />} />
          <div className="grid grid-cols-2 gap-3 p-5">
            <Stat label="שווי בתחילת התקופה" value={<Money value={perf.start} animate={false} />} />
            <Stat label="שווי נוכחי" value={<Money value={perf.end} animate={false} />} />
            <Stat label="הפקדות" value={<span className="num text-gain">{fmtMoney(perf.deposits)}</span>} />
            <Stat label="משיכות" value={<span className="num text-loss">{fmtMoney(perf.withdrawals)}</span>} />
            <Stat className="col-span-2" label={returnBearing ? "רווח / הפסד מהשקעה" : CATEGORY_META[account.category].group === "physical" ? "שערוך" : "שינוי שאינו הפקדה"} value={perf.gain === null ? <span className="text-sm text-fg-3">{perf.md.reason}</span> : <Delta value={perf.gain} size="md" />} sub={perf.quality === "stale" ? "מבוסס על ערך מיושן" : undefined} />
          </div>
          {returnBearing && (
            <div className="space-y-2.5 border-t border-line p-5 text-sm">
              {[{ l: METHOD_LABEL.modified_dietz, r: perf.md }, { l: METHOD_LABEL.twr, r: twr }, { l: METHOD_LABEL.xirr + " (שנתי)", r: xirr }].map((x) => (
                <div key={x.l} className="flex items-center justify-between gap-3"><span className="text-fg-2">{x.l}</span>{ret(x.r)}</div>
              ))}
              <p className="pt-1 text-[11px] text-fg-3">כל שיטה עונה על שאלה אחרת: TWR מנטרלת את תזמון ההפקדות, XIRR משקפת את התשואה בפועל על הכסף שלכם.</p>
            </div>
          )}
        </Card>
      </div>

      <Card>
        <CardHeader title="יומן עדכונים" subtitle="היסטוריה אינה נדרסת — תיקונים נשמרים כרשומה חדשה" icon={<History className="h-4 w-4" />} />
        <Table className="mt-2">
          <thead><tr><th>תאריך שווי</th><th>שווי</th><th>שינוי</th><th>סוג</th><th>מקור</th><th>הוזן</th><th>הערה</th><th /></tr></thead>
          <tbody>
            {raw.map((s, i) => {
              const older = raw.slice(i + 1).find((x) => !supersededIds.has(x.id) && x.valuation_date < s.valuation_date);
              const superseded = supersededIds.has(s.id);
              return (
                <tr key={s.id} className={superseded ? "opacity-45" : ""}>
                  <td className="num">{fmtDate(s.valuation_date)}</td>
                  <td className={`num font-medium ${superseded ? "line-through" : ""}`}>{fmtMoney(s.value_ils)}{s.currency !== "ILS" && <div className="text-[11px] text-fg-3">{fmtMoney(s.value_original, { currency: s.currency })}</div>}{isPartial(account) && <div className="text-[11px] text-fg-3">מתוך שווי מלא {fmtMoney(grossOf(s, account), { currency: s.currency })}</div>}</td>
                  <td>{!superseded && older ? <Delta value={s.value_ils - older.value_ils} size="xs" compact /> : "—"}</td>
                  <td><Badge tone={s.update_type === "correction" ? "gold" : "neutral"}>{superseded ? "הוחלף" : UPDATE_LABEL[s.update_type]}</Badge></td>
                  <td><DataTag kind={s.source === "computed" ? "computed" : s.source === "auto" ? "auto" : s.source === "import" ? "import" : "manual"} compact /></td>
                  <td className="num text-xs text-fg-3">{fmtDateTime(s.entered_at)}</td>
                  <td className="max-w-[220px] truncate text-xs text-fg-3">{s.notes}</td>
                  <td className="whitespace-nowrap">
                    {!superseded && s.source !== "computed" && <button className="rounded-lg p-1.5 text-fg-3 hover:bg-surface-2 hover:text-gold" title="תיקון" aria-label="תיקון" onClick={() => setEntry({ mode: "correction", target: s })}><Wrench className="h-4 w-4" /></button>}
                    {s.source !== "computed" && <button className="rounded-lg p-1.5 text-fg-3 hover:bg-surface-2 hover:text-loss" title="מחיקה" aria-label="מחיקה" onClick={() => setDel(s)}><Trash2 className="h-4 w-4" /></button>}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </Table>
        {!raw.length && <EmptyState icon={<History className="h-6 w-6" />} title="אין עדכונים" className="py-8" />}
      </Card>

      <Card>
        <CardHeader title="תנועות" subtitle="הפקדות, משיכות, העברות והפרשות" icon={<ArrowDownLeft className="h-4 w-4" />} />
        <Table className="mt-2">
          <thead><tr><th>תאריך</th><th>סוג</th><th>סכום</th><th>חיצוני / פנימי</th><th>הערה</th></tr></thead>
          <tbody>
            {txs.map((x) => {
              const sign = flowSign(x, account.id);
              return (
                <tr key={x.id}>
                  <td className="num">{fmtDate(x.date)}</td>
                  <td>{TX_META[x.type]?.label ?? x.type}</td>
                  <td className={`num font-medium ${sign > 0 ? "text-gain" : sign < 0 ? "text-loss" : ""}`}><span className="inline-flex items-center gap-1">{sign > 0 ? <ArrowDownLeft className="h-3.5 w-3.5" /> : sign < 0 ? <ArrowUpRight className="h-3.5 w-3.5" /> : null}{fmtMoney(x.amount_ils * (sign || 1), { sign: true })}</span></td>
                  <td className="text-xs text-fg-3">{x.type === "transfer" || (x.source_account_id && x.target_account_id) ? "העברה פנימית" : "תזרים חיצוני"}</td>
                  <td className="max-w-[260px] truncate text-xs text-fg-3">{x.notes}</td>
                </tr>
              );
            })}
          </tbody>
        </Table>
        {!txs.length && <EmptyState icon={<ArrowDownLeft className="h-6 w-6" />} title="אין תנועות רשומות" className="py-8" />}
      </Card>

      {account.category !== "portfolio" && account.category !== "pension" && account.currency === "ILS" && <RecurringRulesCard accountId={account.id} />}

      {edit && <AccountDialog open={edit} onOpenChange={setEdit} account={account} />}
      {entry && <ValueEntry mode={entry.mode} target={entry.target} accountId={account.id} onClose={() => setEntry(null)} />}
      <Confirm open={!!del} onOpenChange={(o) => !o && setDel(null)} danger title="מחיקת רשומת שווי" confirmLabel="מחיקה"
        body={<>למחוק את הרשומה מ-<b className="num">{fmtDate(del?.valuation_date)}</b> ({fmtMoney(del?.value_ils)})? מחיקה מיועדת לרשומות שגויות בלבד ונרשמת ביומן הביקורת. לתיקון ערך עדיף להשתמש ב״תיקון״ כדי לשמור היסטוריה.</>}
        onConfirm={() => del && w.actions.deleteSnapshot(del.id)} />
    </div>
  );
}

function ValueEntry({ mode, target, accountId, onClose }: { mode: "update" | "correction"; target?: ValuationSnapshot; accountId: string; onClose: () => void }) {
  const w = useWealth();
  const account = w.data.accounts.find((a) => a.id === accountId)!;
  const [date, setDate] = React.useState(target?.valuation_date ?? w.today);
  const partial = isPartial(account);
  // For a partially held asset the user types the FULL market value; the household's share is stored.
  const [value, setValue] = React.useState(target ? String(partial ? grossOf(target, account) : target.value_original) : "");
  const [notes, setNotes] = React.useState("");
  const fx = account.currency === "ILS" ? 1 : fxRateAt(w.data.fx_rates, account.currency, date, w.data.settings.fx_source)?.rate ?? null;
  const typed = parseAmount(value);
  const v = typed === null ? null : partial ? shareOf(typed, account) : typed;
  const future = daysBetween(w.today, date) > 0;
  const save = async () => {
    if (v === null || fx === null || future) return;
    const snap: ValuationSnapshot = {
      id: uid(), household_id: w.data.household.id, account_id: accountId, valuation_date: date, entered_at: new Date().toISOString(), currency: account.currency,
      value_original: v, gross_value_original: partial ? typed : null, fx_rate: fx, fx_source: account.currency === "ILS" ? "base" : w.data.settings.fx_source, value_ils: Math.round(v * fx * 100) / 100,
      cash_ils: null, invested_ils: null, liabilities_ils: null, cash_breakdown: null, source: "manual", update_type: mode === "correction" ? "correction" : "regular",
      supersedes_id: mode === "correction" ? target!.id : null, notes: notes || (mode === "correction" ? "תיקון ערך" : null),
    };
    if (await w.actions.saveBatch([snap], [], [])) onClose();
  };
  return (
    <Modal open onOpenChange={(o) => !o && onClose()} title={mode === "correction" ? "תיקון רשומת שווי" : "עדכון שווי"} description={account.name} size="sm" icon={mode === "correction" ? <Wrench className="h-5 w-5" /> : <Plus className="h-5 w-5" />}
      footer={<><Button variant="ghost" onClick={onClose}>ביטול</Button><Button onClick={save} disabled={v === null || fx === null || future}>שמירה</Button></>}>
      <div className="space-y-4">
        {mode === "correction" && <p className="rounded-xl bg-gold/10 p-3 text-xs text-fg-2">הרשומה המקורית ({fmtMoney(target?.value_ils)}) תישמר ותסומן כ״הוחלפה״. חישובים ישתמשו בערך המתוקן.</p>}
        <Field label="תאריך השווי" error={future ? "לא ניתן להזין שווי לתאריך עתידי" : null}><Input type="date" dir="ltr" value={date} max={w.today} onChange={(e) => setDate(e.target.value)} disabled={mode === "correction"} /></Field>
        <Field label={partial ? `שווי שוק מלא של הנכס (${account.currency})` : `שווי (${account.currency})`} hint={partial ? `משק הבית מחזיק ${shareLabel(account.holding_pct)} — השווי שלכם יחושב אוטומטית` : undefined} error={fx === null ? `אין שער ${account.currency} לתאריך זה` : null}><Input inputMode="decimal" dir="ltr" className="num text-lg" autoFocus value={value} onChange={(e) => setValue(e.target.value)} /></Field>
        {partial && v !== null && <p className="rounded-xl bg-gold/10 p-3 text-sm">החלק שלכם ({Math.round(holdingFrac(account) * 1000) / 10}%): <span className="num font-semibold">{fmtMoney(v, { currency: account.currency })}</span></p>}
        {account.currency !== "ILS" && fx && v !== null && <p className="num text-xs text-fg-3">≈ {fmtMoney(v * fx)} לפי שער {fx.toFixed(4)}</p>}
        <Field label="הערה"><Textarea rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} /></Field>
      </div>
    </Modal>
  );
}
