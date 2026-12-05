"use client";
import * as React from "react";
import { Plus } from "lucide-react";
import type { Account, AccountCategory, Liquidity, Ownership, ValuationSnapshot } from "@/lib/domain/types";
import { CATEGORY_META, CATEGORY_ORDER, LIQUIDITY_META, CURRENCY_META, isPartial, shareOf, shareLabel } from "@/lib/domain/meta";
import { useWealth } from "@/components/providers/store";
import { Modal } from "@/components/ui/dialog";
import { Button, Field, Input, Select, Switch, Textarea } from "@/components/ui/primitives";
import { Icon } from "@/components/ui/icon";
import { cn, parseAmount, uid } from "@/lib/utils/format";
import { validateOwnership, fxRateAt } from "@/lib/finance/valuation";
import { toast } from "sonner";

/** Add / edit an asset or account. A new account can be created with its first valuation (initial snapshot). */
export function AccountDialog({ open, onOpenChange, initialCategory, account }: { open: boolean; onOpenChange: (o: boolean) => void; initialCategory?: string; account?: Account }) {
  const w = useWealth();
  const owners = w.data.owners;
  const isEdit = !!account;
  const blank = React.useCallback((): Account => {
    const cat = (initialCategory as AccountCategory) || "bank";
    return {
      id: uid(), household_id: w.data.household.id, name: "", category: cat, subtype: null, institution: null, currency: "ILS",
      ownership: owners.length >= 2 ? [{ owner_id: owners[0].id, pct: 50 }, { owner_id: owners[1].id, pct: 50 }] : owners.map((o) => ({ owner_id: o.id, pct: 100 / owners.length })),
      liquidity: CATEGORY_META[cat].defaultLiquidity, liquidity_date: null, opened_at: null, closed_at: null, status: "active", include_in_net_worth: true,
      include_in_liquid: !["pension", "study_fund", "real_estate", "vehicle"].includes(cat), include_in_home_equity: false, planned_monthly_deposit: null,
      includes_severance: cat === "pension", portfolio_mode: cat === "portfolio" ? "simple" : null, cash_target_pct: null, holding_pct: 100, color: null, icon: null, notes: null,
      sort_order: w.data.accounts.length + 1, created_at: new Date().toISOString(),
    };
  }, [initialCategory, owners, w.data.household.id, w.data.accounts.length]);
  const [a, setA] = React.useState<Account>(account ?? blank());
  const [initValue, setInitValue] = React.useState("");
  const [initDate, setInitDate] = React.useState(w.today);
  const [saving, setSaving] = React.useState(false);
  React.useEffect(() => { if (open) { setA(account ?? blank()); setInitValue(""); setInitDate(w.today); } }, [open, account, blank, w.today]);

  const set = <K extends keyof Account>(k: K, v: Account[K]) => setA((x) => ({ ...x, [k]: v }));
  const setCategory = (c: AccountCategory) => setA((x) => ({
    ...x, category: c, liquidity: CATEGORY_META[c].defaultLiquidity, portfolio_mode: c === "portfolio" ? x.portfolio_mode ?? "simple" : null, includes_severance: c === "pension",
    include_in_liquid: !["pension", "study_fund", "real_estate", "vehicle"].includes(c),
  }));
  const ownerMode = a.ownership.length === 1 ? a.ownership[0].owner_id : "shared";
  const setOwnerMode = (m: string) => {
    if (m === "shared") set("ownership", owners.map((o) => ({ owner_id: o.id, pct: Math.round((100 / owners.length) * 100) / 100 })));
    else set("ownership", [{ owner_id: m, pct: 100 }]);
  };
  const ownErr = validateOwnership(a.ownership);
  const nameErr = a.name.trim() ? null : "נדרש שם";

  const save = async () => {
    if (ownErr || nameErr) { toast.error(ownErr ?? nameErr!); return; }
    setSaving(true);
    const toSave = { ...a, opened_at: a.opened_at || (!isEdit && initValue ? initDate : a.opened_at) };
    let initial: ValuationSnapshot | null = null;
    if (!isEdit && initValue) {
      const typed = parseAmount(initValue);
      const v = typed === null ? null : isPartial(a) ? shareOf(typed, a) : typed;
      if (v !== null) {
        const fx = a.currency === "ILS" ? 1 : fxRateAt(w.data.fx_rates, a.currency, initDate, w.data.settings.fx_source)?.rate ?? null;
        if (fx === null) toast.warning("לא נמצא שער מטבע — יש להזין את השווי ההתחלתי במסך עדכון היתרות");
        else initial = {
          id: uid(), household_id: a.household_id, account_id: a.id, valuation_date: initDate, entered_at: new Date().toISOString(), currency: a.currency,
          value_original: v, gross_value_original: isPartial(a) ? typed : null, fx_rate: fx, fx_source: a.currency === "ILS" ? "base" : w.data.settings.fx_source, value_ils: Math.round(v * fx * 100) / 100,
          cash_ils: a.category === "portfolio" ? 0 : null, invested_ils: a.category === "portfolio" ? Math.round(v * fx * 100) / 100 : null, liabilities_ils: a.category === "portfolio" ? 0 : null,
          cash_breakdown: null, source: "manual", update_type: "initial", supersedes_id: null, notes: "שווי התחלתי",
        };
      }
    }
    const ok = await w.actions.saveAccount(toSave, initial, isEdit ? "הנכס עודכן" : "הנכס נוסף בהצלחה");
    setSaving(false);
    if (ok) { onOpenChange(false); if (!isEdit) setTimeout(() => w.ui.celebrate(false), 280); }
  };

  return (
    <Modal open={open} onOpenChange={onOpenChange} size="lg" icon={<Plus className="h-5 w-5" />} title={isEdit ? `עריכת ${account!.name}` : "הוספת נכס או חשבון"} description="כל נכס נשמר עם היסטוריה מלאה. סגירת חשבון לא מוחקת את ההיסטוריה שלו."
      footer={<><Button variant="ghost" onClick={() => onOpenChange(false)}>ביטול</Button><Button onClick={save} loading={saving}>{isEdit ? "שמירת שינויים" : "הוספת הנכס"}</Button></>}>
      <div className="space-y-6">
        <div>
          <div className="mb-2 text-xs font-medium text-fg-2">סוג הנכס</div>
          <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
            {CATEGORY_ORDER.map((c) => {
              const m = CATEGORY_META[c];
              return (
                <button key={c} type="button" onClick={() => setCategory(c)} disabled={isEdit && a.category !== c && w.data.snapshots.some((s) => s.account_id === a.id)}
                  className={cn("flex flex-col items-center gap-1.5 rounded-2xl border p-3 text-center text-xs transition-all duration-200 disabled:opacity-40", a.category === c ? "border-transparent ring-2 text-fg" : "border-line text-fg-2 hover:border-line-strong hover:bg-surface-2")}
                  style={a.category === c ? { background: `color-mix(in srgb, ${m.color} 14%, transparent)`, boxShadow: `0 0 0 2px ${m.color}` } : undefined}>
                  <span style={{ color: m.color }}><Icon name={m.icon} className="h-5 w-5" /></span>{m.label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="שם הנכס" error={a.name ? null : undefined}><Input value={a.name} onChange={(e) => set("name", e.target.value)} placeholder="לדוגמה: עו״ש משותף" autoFocus /></Field>
          <Field label="גוף מנהל / בנק"><Input value={a.institution ?? ""} onChange={(e) => set("institution", e.target.value || null)} placeholder="לדוגמה: בנק לאומי" /></Field>
          <Field label="מטבע">
            <Select value={a.currency} onChange={(e) => set("currency", e.target.value)} disabled={isEdit && w.data.snapshots.some((s) => s.account_id === a.id)}>
              {Object.entries(CURRENCY_META).map(([k, v]) => <option key={k} value={k}>{k} · {v.label}</option>)}
            </Select>
          </Field>
          <Field label="בעלות">
            <Select value={ownerMode} onChange={(e) => setOwnerMode(e.target.value)}>
              {owners.map((o) => <option key={o.id} value={o.id}>{o.display_name}</option>)}
              {owners.length > 1 && <option value="shared">משותף</option>}
            </Select>
          </Field>
          {ownerMode === "shared" && owners.length > 1 && (
            <div className="sm:col-span-2">
              <Field label="חלוקת בעלות" error={ownErr}>
                <div className="flex items-center gap-3">
                  <span className="w-20 text-sm text-fg-2">{owners[0].display_name} <b className="num">{a.ownership[0]?.pct ?? 0}%</b></span>
                  <input type="range" min={0} max={100} step={5} value={a.ownership[0]?.pct ?? 50} className="flex-1 accent-[var(--primary)]"
                    onChange={(e) => { const p = Number(e.target.value); set("ownership", [{ owner_id: owners[0].id, pct: p }, { owner_id: owners[1].id, pct: 100 - p }] as Ownership[]); }} aria-label="חלוקת בעלות" />
                  <span className="w-20 text-left text-sm text-fg-2">{owners[1].display_name} <b className="num">{a.ownership[1]?.pct ?? 0}%</b></span>
                </div>
              </Field>
            </div>
          )}
          {(["real_estate", "vehicle", "business", "other"].includes(a.category) || isPartial(a)) && (
            <div className="sm:col-span-2">
              <Field label="איזה חלק מהנכס שייך למשק הבית?" hint={isEdit && w.data.snapshots.some((x) => x.account_id === a.id) ? "שינוי יחול על עדכוני שווי מכאן והלאה; ההיסטוריה נשמרת כפי שהיא" : "למשל דירה שנקנתה עם שותף — מזינים את שווי השוק המלא, והמערכת סופרת רק את החלק שלכם"}>
                <div className="flex flex-wrap items-center gap-2">
                  {[[100, "כולו"], [50, "½"], [33.333, "⅓"], [25, "¼"]].map(([v, l]) => (
                    <button key={String(v)} type="button" onClick={() => set("holding_pct", v as number)} className={cn("h-9 rounded-xl border px-3 text-sm transition", Math.abs(a.holding_pct - (v as number)) < 0.01 ? "border-gold bg-gold/15 text-gold" : "border-line hover:border-line-strong")}>{l}</button>
                  ))}
                  <div className="relative w-28"><Input inputMode="decimal" dir="ltr" aria-label="אחוז החזקה" className="num h-9 pl-7" value={a.holding_pct} onChange={(e) => { const n = parseAmount(e.target.value); if (n !== null && n > 0 && n <= 100) set("holding_pct", n); }} /><span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-xs text-fg-3">%</span></div>
                </div>
              </Field>
            </div>
          )}
          <Field label="רמת נזילות">
            <Select value={a.liquidity} onChange={(e) => set("liquidity", e.target.value as Liquidity)}>
              {Object.entries(LIQUIDITY_META).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
            </Select>
          </Field>
          {a.liquidity === "future_date" && <Field label="מועד נזילות"><Input type="date" value={a.liquidity_date ?? ""} onChange={(e) => set("liquidity_date", e.target.value || null)} /></Field>}
          <Field label="תאריך פתיחה" hint="לא יופיע בהיסטוריה לפני תאריך זה"><Input type="date" value={a.opened_at ?? ""} onChange={(e) => set("opened_at", e.target.value || null)} /></Field>
          <Field label="הפקדה חודשית מתוכננת"><Input inputMode="decimal" value={a.planned_monthly_deposit ?? ""} onChange={(e) => set("planned_monthly_deposit", parseAmount(e.target.value))} placeholder="₪0" /></Field>
          {a.category === "portfolio" && (
            <>
              <Field label="מצב ניהול התיק" hint={a.portfolio_mode === "advanced" ? "שווי מחושב מניירות ערך ומחירי שוק" : "עדכון חודשי של סך מושקע ומזומן"}>
                <Select value={a.portfolio_mode ?? "simple"} onChange={(e) => set("portfolio_mode", e.target.value as "simple" | "advanced")}>
                  <option value="simple">מצב מהיר – Simple</option><option value="advanced">מצב מתקדם – Advanced</option>
                </Select>
              </Field>
              <Field label="יעד מזומן מקסימלי בתיק (%)"><Input inputMode="decimal" value={a.cash_target_pct ?? ""} onChange={(e) => set("cash_target_pct", parseAmount(e.target.value))} placeholder="לדוגמה 5" /></Field>
            </>
          )}
        </div>

        {!isEdit && (
          <div className="rounded-2xl border border-dashed border-line-strong bg-surface-2/40 p-4">
            <div className="mb-3 text-sm font-medium text-fg">שווי התחלתי (אופציונלי)</div>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label={isPartial(a) ? `שווי שוק מלא של הנכס (${a.currency})` : `שווי ב-${a.currency}`} hint={isPartial(a) && parseAmount(initValue) !== null ? `החלק שלכם (${shareLabel(a.holding_pct)}): ${shareOf(parseAmount(initValue)!, a).toLocaleString("he-IL")}` : undefined}><Input inputMode="decimal" value={initValue} onChange={(e) => setInitValue(e.target.value)} placeholder="0" /></Field>
              <Field label="תאריך השווי"><Input type="date" value={initDate} max={w.today} onChange={(e) => setInitDate(e.target.value)} /></Field>
            </div>
          </div>
        )}

        <div className="flex flex-wrap gap-x-6 gap-y-3">
          <Switch checked={a.include_in_net_worth} onChange={(v) => set("include_in_net_worth", v)} label="לכלול בשווי הנקי" />
          <Switch checked={a.include_in_liquid} onChange={(v) => set("include_in_liquid", v)} label="לכלול בהון הנזיל" />
          <Switch checked={a.include_in_home_equity} onChange={(v) => set("include_in_home_equity", v)} label="זמין לרכישת דירה" />
          {(a.category === "pension") && <Switch checked={a.includes_severance} onChange={(v) => set("includes_severance", v)} label="היתרה כוללת פיצויים" />}
        </div>
        <Field label="הערות"><Textarea value={a.notes ?? ""} onChange={(e) => set("notes", e.target.value || null)} /></Field>
        {isEdit && (
          <div className="flex items-center justify-between rounded-2xl border border-line p-4">
            <div><div className="text-sm font-medium">{a.status === "active" ? "סגירת החשבון" : "החשבון סגור"}</div><div className="text-xs text-fg-3">ההיסטוריה נשמרת. החל מתאריך הסגירה הנכס לא ייספר בשווי.</div></div>
            {a.status === "active"
              ? <Button variant="danger" size="sm" onClick={() => setA((x) => ({ ...x, status: "closed", closed_at: w.today }))}>סגירה היום</Button>
              : <Button variant="secondary" size="sm" onClick={() => setA((x) => ({ ...x, status: "active", closed_at: null }))}>פתיחה מחדש</Button>}
          </div>
        )}
      </div>
    </Modal>
  );
}
