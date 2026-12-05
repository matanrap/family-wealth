"use client";
import * as React from "react";
import { RefreshCcw, Copy, Check, SkipForward, ChevronDown, Upload, Save, Eye, ArrowRight, Bot } from "lucide-react";
import { toast } from "sonner";
import type { Account, LiabilityBalance, Transaction, ValuationSnapshot } from "@/lib/domain/types";
import { useWealth } from "@/components/providers/store";
import { Modal } from "@/components/ui/dialog";
import { Badge, Button, Input, Select, Switch } from "@/components/ui/primitives";
import { AccountIcon } from "@/components/ui/icon";
import { Delta, Money } from "@/components/ui/money";
import { SuccessCheck } from "./confetti";
import { accountValueAt, fxRateAt, liabilityBalanceAt } from "@/lib/finance/valuation";
import { cn, fmtDate, fmtMoney, parseAmount, uid, relativeDays } from "@/lib/utils/format";
import { parseCSV } from "@/lib/data/backup";
import { CURRENCY_META, grossOf, isPartial, shareLabel, shareOf } from "@/lib/domain/meta";

interface Row {
  value: string;
  date: string;
  fx: string;
  status: "pending" | "unchanged" | "skip";
  deposit: string;
  depositFrom: string;
  withdrawal: string;
  withdrawalTo: string;
  cash: Record<string, string>;
  invested: string;
  portLiab: string;
  open: boolean;
}

const DRAFT_KEY = "fw_quick_update_draft";

/**
 * Monthly balance update: all assets and liabilities on one screen, 1–3 minutes.
 * Each saved value creates a new snapshot (history is never overwritten).
 */
export function QuickUpdateDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const w = useWealth();
  const accounts = React.useMemo(() => w.data.accounts.filter((a) => a.status === "active").sort((a, b) => a.sort_order - b.sort_order), [w.data.accounts]);
  const liabilities = w.data.liabilities.filter((l) => l.status === "active");
  const [date, setDate] = React.useState(w.today);
  const [perAsset, setPerAsset] = React.useState(false);
  const [rows, setRows] = React.useState<Record<string, Row>>({});
  const [liabRows, setLiabRows] = React.useState<Record<string, string>>({});
  const [step, setStep] = React.useState<"edit" | "preview" | "done">("edit");
  const [saving, setSaving] = React.useState(false);
  const fileRef = React.useRef<HTMLInputElement>(null);

  const prevOf = React.useCallback((a: Account) => accountValueAt(a, w.today, w.index, 99999), [w.today, w.index]);
  const fxFor = React.useCallback((cur: string, d: string) => (cur === "ILS" ? 1 : fxRateAt(w.data.fx_rates, cur, d, w.data.settings.fx_source)?.rate ?? null), [w.data.fx_rates, w.data.settings.fx_source]);

  const init = React.useCallback(() => {
    const draft = typeof localStorage !== "undefined" ? localStorage.getItem(`${DRAFT_KEY}_${w.mode}`) : null;
    if (draft) {
      try { const d = JSON.parse(draft); setRows(d.rows); setLiabRows(d.liabRows ?? {}); setDate(d.date); toast.info("טיוטה קודמת נטענה"); return; } catch { /* ignore */ }
    }
    const r: Record<string, Row> = {};
    for (const a of accounts) {
      const fx = fxFor(a.currency, w.today);
      r[a.id] = { value: "", date: w.today, fx: fx ? String(fx) : "", status: "pending", deposit: "", depositFrom: "", withdrawal: "", withdrawalTo: "", cash: {}, invested: "", portLiab: "", open: false };
    }
    setRows(r); setLiabRows({}); setDate(w.today);
  }, [accounts, fxFor, w.today, w.mode]);

  React.useEffect(() => { if (open) { init(); setStep("edit"); } }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  const upd = (id: string, p: Partial<Row>) => setRows((r) => ({ ...r, [id]: { ...r[id], ...p } }));

  /** Resolves a row into the value (original currency) and ILS components. */
  const resolve = (a: Account, row: Row) => {
    const fx = a.currency === "ILS" ? 1 : parseAmount(row.fx);
    if (a.category === "portfolio" && a.portfolio_mode !== "advanced" && (Object.values(row.cash).some((v) => v) || row.invested)) {
      let cashIls = 0;
      const breakdown = Object.entries(row.cash).filter(([, v]) => parseAmount(v) !== null).map(([cur, v]) => {
        const r = cur === "ILS" ? 1 : fxFor(cur, perAsset ? row.date : date) ?? 0;
        cashIls += (parseAmount(v) ?? 0) * r;
        return { currency: cur, amount: parseAmount(v)!, fx_rate: r };
      });
      const inv = parseAmount(row.invested) ?? 0, liab = parseAmount(row.portLiab) ?? 0;
      const ils = Math.round((cashIls + inv - liab) * 100) / 100;
      return { valueOriginal: fx ? Math.round((ils / fx) * 100) / 100 : null, gross: null as number | null, ils, fx, cashIls: Math.round(cashIls * 100) / 100, invested: inv, liab, breakdown };
    }
    // For a partially held asset the user types the FULL market value; we store the household's share.
    const prevSnap = prevOf(a).snapshot;
    const raw = row.status === "unchanged" ? (prevSnap ? grossOf(prevSnap, a) : null) : parseAmount(row.value);
    if (raw === null || fx === null) return null;
    const v = isPartial(a) ? shareOf(raw, a) : raw;
    return { valueOriginal: v, gross: isPartial(a) ? raw : null, ils: Math.round(v * fx * 100) / 100, fx, cashIls: null as number | null, invested: null as number | null, liab: null as number | null, breakdown: null as ValuationSnapshot["cash_breakdown"] };
  };

  const pending = accounts.filter((a) => rows[a.id] && rows[a.id].status !== "skip" && a.portfolio_mode !== "advanced" && resolve(a, rows[a.id]));
  const pendingLiab = liabilities.filter((l) => parseAmount(liabRows[l.id] ?? "") !== null);
  const totalChange = pending.reduce((s, a) => s + ((resolve(a, rows[a.id])?.ils ?? 0) - (prevOf(a).value_ils ?? 0)), 0)
    - pendingLiab.reduce((s, l) => s + ((parseAmount(liabRows[l.id]) ?? 0) - (liabilityBalanceAt(l, w.today, w.index).balance_ils ?? 0)), 0);

  const saveDraft = () => { localStorage.setItem(`${DRAFT_KEY}_${w.mode}`, JSON.stringify({ rows, liabRows, date })); toast.success("הטיוטה נשמרה"); };

  const importCsv = async (f: File) => {
    const lines = parseCSV(await f.text());
    let n = 0;
    const header = lines[0].map((h) => h.trim().toLowerCase());
    const hasHeader = header.some((h) => ["name", "שם", "account", "נכס"].includes(h));
    for (const cols of hasHeader ? lines.slice(1) : lines) {
      const [name, value, d] = cols.map((c) => c.trim());
      const a = accounts.find((x) => x.name === name || x.id === name);
      if (a && parseAmount(value) !== null) { upd(a.id, { value, date: d && /^\d{4}-\d{2}-\d{2}$/.test(d) ? d : rows[a.id].date, status: "pending" }); n++; }
    }
    toast[n ? "success" : "error"](n ? `${n} יתרות יובאו מהקובץ` : "לא נמצאו התאמות. מבנה: שם נכס, שווי, תאריך (YYYY-MM-DD)");
  };

  const save = async () => {
    setSaving(true);
    const now = new Date().toISOString();
    const snaps: ValuationSnapshot[] = [];
    const txs: Transaction[] = [];
    for (const a of pending) {
      const row = rows[a.id];
      const r = resolve(a, row)!;
      const d = perAsset ? row.date : date;
      snaps.push({
        id: uid(), household_id: a.household_id, account_id: a.id, valuation_date: d, entered_at: now, currency: a.currency, value_original: r.valueOriginal ?? r.ils, gross_value_original: r.gross,
        fx_rate: r.fx ?? 1, fx_source: a.currency === "ILS" ? "base" : "manual", value_ils: r.ils, cash_ils: r.cashIls, invested_ils: r.invested, liabilities_ils: r.liab,
        cash_breakdown: r.breakdown, source: "manual", update_type: row.status === "unchanged" ? "unchanged" : "regular", supersedes_id: null, notes: null,
      });
      const dep = parseAmount(row.deposit), wd = parseAmount(row.withdrawal);
      const base = { household_id: a.household_id, date: d, currency: "ILS", fx_rate: 1, liability_id: null, security_id: null, quantity: null, price: null, fee: null, interest_part: null, to_currency: null, to_amount: null, notes: "הוזן בעדכון יתרות", created_at: now };
      if (dep) txs.push({ ...base, id: uid(), type: row.depositFrom ? "transfer" : "deposit", amount: dep, amount_ils: dep, account_id: a.id, source_account_id: row.depositFrom || null, target_account_id: a.id });
      if (wd) txs.push({ ...base, id: uid(), type: row.withdrawalTo ? "transfer" : "withdrawal", amount: wd, amount_ils: wd, account_id: a.id, source_account_id: a.id, target_account_id: row.withdrawalTo || null });
    }
    const lbs: LiabilityBalance[] = pendingLiab.map((l) => ({ id: uid(), household_id: l.household_id, liability_id: l.id, balance_date: date, entered_at: now, balance: parseAmount(liabRows[l.id])!, fx_rate: 1, balance_ils: parseAmount(liabRows[l.id])!, source: "manual", supersedes_id: null, notes: null }));
    const ok = await w.actions.saveBatch(snaps, txs, lbs);
    setSaving(false);
    if (!ok) return;
    localStorage.removeItem(`${DRAFT_KEY}_${w.mode}`);
    setStep("done");
    w.ui.celebrate(false);
    toast.success(`נשמרו ${snaps.length + lbs.length} עדכונים`, {
      duration: 8000,
      action: { label: "ביטול", onClick: async () => {
        for (const s of snaps) await w.actions.deleteSnapshot(s.id);
        if (txs.length) await w.actions.remove("transactions", txs.map((t) => t.id));
        if (lbs.length) await w.actions.remove("liability_balances", lbs.map((l) => l.id));
        toast.info("העדכון בוטל");
      } },
    });
    setTimeout(() => onOpenChange(false), 1600);
  };

  return (
    <Modal open={open} onOpenChange={onOpenChange} size="xl" icon={<RefreshCcw className="h-5 w-5" />} title="עדכון יתרות מהיר" description="הזינו את השווי העדכני של כל נכס. כל עדכון יוצר רשומה היסטורית חדשה — דבר לא נדרס."
      footer={step === "edit" ? (
        <>
          <input ref={fileRef} type="file" accept=".csv,text/csv" className="hidden" onChange={(e) => e.target.files?.[0] && importCsv(e.target.files[0])} />
          <Button variant="ghost" size="sm" onClick={() => fileRef.current?.click()}><Upload className="h-4 w-4" />ייבוא CSV</Button>
          <Button variant="ghost" size="sm" onClick={saveDraft}><Save className="h-4 w-4" />שמירת טיוטה</Button>
          <div className="ml-auto" />
          <span className="text-sm text-fg-3">{pending.length + pendingLiab.length} עדכונים</span>
          <Button onClick={() => setStep("preview")} disabled={!pending.length && !pendingLiab.length}><Eye className="h-4 w-4" />תצוגה מקדימה</Button>
        </>
      ) : step === "preview" ? (
        <><Button variant="ghost" onClick={() => setStep("edit")}><ArrowRight className="h-4 w-4" />חזרה לעריכה</Button><Button variant="gain" onClick={save} loading={saving}><Check className="h-4 w-4" />שמירת {pending.length + pendingLiab.length} עדכונים</Button></>
      ) : undefined}>
      {step === "done" ? <SuccessCheck label="היתרות נשמרו והגרפים עודכנו" /> : step === "preview" ? (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-surface-2 p-4">
            <div><div className="text-xs text-fg-3">שינוי משוער בשווי הנקי</div><div className="text-2xl font-bold"><Money value={totalChange} sign /></div></div>
            <div className="text-xs text-fg-3">שינוי זה כולל הפקדות והעברות — הפירוק לחיסכון ותשואה מוצג במסך החיסכון החודשי.</div>
          </div>
          <ul className="divide-y divide-line rounded-2xl border border-line">
            {pending.map((a) => { const r = resolve(a, rows[a.id])!; const prev = prevOf(a).value_ils; return (
              <li key={a.id} className="flex items-center gap-3 px-4 py-3">
                <AccountIcon account={a} size={32} />
                <div className="flex-1"><div className="text-sm font-medium">{a.name}</div><div className="text-xs text-fg-3">{fmtDate(perAsset ? rows[a.id].date : date)}{rows[a.id].status === "unchanged" && " · ללא שינוי"}</div></div>
                <div className="text-left"><div className="num text-sm font-semibold">{fmtMoney(r.ils)}</div><Delta value={prev === null ? null : r.ils - prev} size="xs" /></div>
              </li>
            ); })}
            {pendingLiab.map((l) => <li key={l.id} className="flex items-center justify-between px-4 py-3 text-sm"><span>{l.name} (התחייבות)</span><span className="num font-semibold">{fmtMoney(parseAmount(liabRows[l.id]))}</span></li>)}
          </ul>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-4 rounded-2xl bg-surface-2/60 p-3">
            <label className="flex items-center gap-2 text-sm text-fg-2">תאריך שווי משותף<Input type="date" value={date} max={w.today} onChange={(e) => setDate(e.target.value)} className="h-9 w-40" /></label>
            <Switch checked={perAsset} onChange={setPerAsset} label="תאריך נפרד לכל נכס" />
            <button className="mr-auto text-xs text-primary hover:underline" onClick={() => { localStorage.removeItem(`${DRAFT_KEY}_${w.mode}`); init(); }}>איפוס</button>
          </div>
          <div className="hidden grid-cols-[minmax(0,2.2fr)_1fr_1.3fr_0.9fr_auto] gap-3 px-3 text-xs text-fg-3 md:grid">
            <span>נכס</span><span>שווי קודם</span><span>שווי חדש</span><span>שינוי</span><span className="w-[104px]">פעולות</span>
          </div>
          <ul className="space-y-2">
            {accounts.map((a, i) => {
              const row = rows[a.id]; if (!row) return null;
              const prev = prevOf(a);
              const r = resolve(a, row);
              const change = r && prev.value_ils !== null ? r.ils - prev.value_ils : null;
              const auto = a.category === "portfolio" && a.portfolio_mode === "advanced";
              const owner = a.ownership.length > 1 ? "משותף" : w.data.owners.find((o) => o.id === a.ownership[0]?.owner_id)?.display_name;
              return (
                <li key={a.id} className={cn("rounded-2xl border transition-all duration-200", row.status === "skip" ? "border-line opacity-50" : r ? "border-gain/30 bg-gain/[0.03]" : "border-line hover:border-line-strong")} style={{ animation: `rise .35s ${Math.min(i, 12) * 0.025}s both` }}>
                  <div className="grid grid-cols-2 items-center gap-3 p-3 md:grid-cols-[minmax(0,2.2fr)_1fr_1.3fr_0.9fr_auto]">
                    <div className="col-span-2 flex min-w-0 items-center gap-3 md:col-span-1">
                      <AccountIcon account={a} size={34} />
                      <div className="min-w-0">
                        <div className="truncate text-sm font-medium">{a.name}</div>
                        <div className="flex items-center gap-1.5 text-[11px] text-fg-3"><span>{owner}</span>{a.currency !== "ILS" && <Badge>{a.currency}</Badge>}{isPartial(a) && <Badge tone="gold">חלקנו {shareLabel(a.holding_pct)}</Badge>}{prev.as_of && <span>· {relativeDays(prev.age_days)}</span>}</div>
                      </div>
                    </div>
                    <div className="text-xs text-fg-2"><div className="num">{prev.snapshot ? fmtMoney(grossOf(prev.snapshot, a), { currency: a.currency }) : "—"}</div>{prev.as_of && <div className="num text-[10px] text-fg-3">{fmtDate(prev.as_of)}</div>}</div>
                    {auto ? (
                      <div className="col-span-2 flex items-center gap-2 text-xs text-sky-400 md:col-span-3"><Bot className="h-4 w-4" />מחושב אוטומטית מהחזקות ומחירי שוק — עדכון דרך מסך התיק</div>
                    ) : (
                      <>
                        <div className="flex items-center gap-1.5">
                          <div className="relative flex-1">
                            <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-xs text-fg-3">{CURRENCY_META[a.currency]?.symbol}</span>
                            <Input inputMode="decimal" aria-label={`שווי חדש ${a.name}`} dir="ltr" className="h-9 pl-7 text-left num" placeholder={prev.snapshot ? String(grossOf(prev.snapshot, a)) : "0"}
                              value={row.status === "unchanged" ? String(prev.snapshot ? grossOf(prev.snapshot, a) : "") : row.value} disabled={row.status !== "pending" || (a.category === "portfolio" && row.open)}
                              onChange={(e) => upd(a.id, { value: e.target.value })} onKeyDown={(e) => { if (e.key === "Enter") (e.currentTarget.closest("li")?.nextElementSibling?.querySelector("input") as HTMLInputElement | null)?.focus(); }} />
                          </div>
                        </div>
                        <div>{change !== null ? <Delta value={change} pct={prev.value_ils ? (change / Math.abs(prev.value_ils)) * 100 : null} size="xs" compact /> : <span className="text-xs text-fg-3">—</span>}</div>
                        <div className="col-span-2 flex items-center justify-end gap-1 md:col-span-1">
                          <IconBtn label="העתקת יתרה קודמת" onClick={() => upd(a.id, { value: prev.snapshot ? String(grossOf(prev.snapshot, a)) : "", status: "pending" })} disabled={!prev.snapshot}><Copy className="h-4 w-4" /></IconBtn>
                          <IconBtn label="לא השתנה" active={row.status === "unchanged"} onClick={() => upd(a.id, { status: row.status === "unchanged" ? "pending" : "unchanged" })} disabled={!prev.snapshot}><Check className="h-4 w-4" /></IconBtn>
                          <IconBtn label="דילוג" active={row.status === "skip"} onClick={() => upd(a.id, { status: row.status === "skip" ? "pending" : "skip" })}><SkipForward className="h-4 w-4" /></IconBtn>
                          <IconBtn label="פרטים נוספים" active={row.open} onClick={() => upd(a.id, { open: !row.open })}><ChevronDown className={cn("h-4 w-4 transition-transform", row.open && "rotate-180")} /></IconBtn>
                        </div>
                      </>
                    )}
                  </div>
                  {row.open && !auto && (
                    <div className="grid gap-3 border-t border-line p-3 sm:grid-cols-2 lg:grid-cols-4 animate-[rise_.25s_ease]">
                      {perAsset && <label className="text-xs text-fg-3">תאריך שווי<Input type="date" className="mt-1 h-9" value={row.date} max={w.today} onChange={(e) => upd(a.id, { date: e.target.value })} /></label>}
                      {a.currency !== "ILS" && <label className="text-xs text-fg-3">שער המרה ל-₪<Input inputMode="decimal" dir="ltr" className="mt-1 h-9 num" value={row.fx} onChange={(e) => upd(a.id, { fx: e.target.value })} /></label>}
                      <label className="text-xs text-fg-3">הפקדה בתקופה (₪)<Input inputMode="decimal" dir="ltr" className="mt-1 h-9 num" value={row.deposit} onChange={(e) => upd(a.id, { deposit: e.target.value })} /></label>
                      <label className="text-xs text-fg-3">מקור ההפקדה<Select className="mt-1 h-9" value={row.depositFrom} onChange={(e) => upd(a.id, { depositFrom: e.target.value })}><option value="">חיצוני למשק הבית</option>{accounts.filter((x) => x.id !== a.id).map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</Select></label>
                      <label className="text-xs text-fg-3">משיכה בתקופה (₪)<Input inputMode="decimal" dir="ltr" className="mt-1 h-9 num" value={row.withdrawal} onChange={(e) => upd(a.id, { withdrawal: e.target.value })} /></label>
                      <label className="text-xs text-fg-3">יעד המשיכה<Select className="mt-1 h-9" value={row.withdrawalTo} onChange={(e) => upd(a.id, { withdrawalTo: e.target.value })}><option value="">חיצוני למשק הבית</option>{accounts.filter((x) => x.id !== a.id).map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</Select></label>
                      {a.category === "portfolio" && (
                        <div className="col-span-full rounded-xl bg-surface-2/60 p-3">
                          <div className="mb-2 text-xs font-medium text-fg-2">רכיבי התיק — השווי יחושב: מזומן + מושקע − התחייבויות</div>
                          <div className="grid gap-2 sm:grid-cols-5">
                            {["ILS", "USD", "EUR"].map((c) => <label key={c} className="text-xs text-fg-3">מזומן {c}<Input inputMode="decimal" dir="ltr" className="mt-1 h-9 num" value={row.cash[c] ?? ""} onChange={(e) => upd(a.id, { cash: { ...row.cash, [c]: e.target.value } })} /></label>)}
                            <label className="text-xs text-fg-3">שווי מושקע (₪)<Input inputMode="decimal" dir="ltr" className="mt-1 h-9 num" value={row.invested} onChange={(e) => upd(a.id, { invested: e.target.value })} /></label>
                            <label className="text-xs text-fg-3">התחייבויות בתיק (₪)<Input inputMode="decimal" dir="ltr" className="mt-1 h-9 num" value={row.portLiab} onChange={(e) => upd(a.id, { portLiab: e.target.value })} /></label>
                          </div>
                          {r && r.cashIls !== null && <div className="mt-2 text-xs text-fg-2">שווי נטו: <b className="num">{fmtMoney(r.ils)}</b> · מזומן <b className="num">{fmtMoney(r.cashIls)}</b> ({r.ils ? ((r.cashIls / r.ils) * 100).toFixed(1) : 0}%) · מושקע <b className="num">{fmtMoney(r.invested)}</b></div>}
                        </div>
                      )}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
          {liabilities.length > 0 && (
            <div>
              <div className="mb-2 mt-6 text-sm font-semibold text-fg">התחייבויות — יתרת קרן</div>
              <ul className="space-y-2">
                {liabilities.map((l) => { const prev = liabilityBalanceAt(l, w.today, w.index); return (
                  <li key={l.id} className="grid grid-cols-2 items-center gap-3 rounded-2xl border border-line p-3 md:grid-cols-[2.2fr_1fr_1.3fr_0.9fr_auto]">
                    <div className="text-sm font-medium">{l.name}</div>
                    <div className="num text-xs text-fg-2">{fmtMoney(prev.balance_ils)}</div>
                    <Input inputMode="decimal" dir="ltr" className="h-9 num text-left" placeholder={String(prev.balance_ils ?? 0)} value={liabRows[l.id] ?? ""} onChange={(e) => setLiabRows((r) => ({ ...r, [l.id]: e.target.value }))} aria-label={`יתרה ${l.name}`} />
                    <div>{parseAmount(liabRows[l.id] ?? "") !== null && prev.balance_ils !== null ? <Delta value={parseAmount(liabRows[l.id])! - prev.balance_ils} invert size="xs" /> : null}</div>
                    <div className="w-[104px]" />
                  </li>
                ); })}
              </ul>
            </div>
          )}
        </div>
      )}
    </Modal>
  );
}

function IconBtn({ children, label, onClick, active, disabled }: { children: React.ReactNode; label: string; onClick: () => void; active?: boolean; disabled?: boolean }) {
  return (
    <button type="button" title={label} aria-label={label} aria-pressed={active} onClick={onClick} disabled={disabled}
      className={cn("flex h-8 w-8 items-center justify-center rounded-lg transition active:scale-90 disabled:opacity-30", active ? "bg-primary-soft text-primary" : "text-fg-3 hover:bg-surface-2 hover:text-fg")}>
      {children}
    </button>
  );
}
