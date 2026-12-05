"use client";
import * as React from "react";
import { AnimatePresence, motion } from "motion/react";
import { ArrowLeft, ArrowRight, Check, Plus, Trash2, Sparkles } from "lucide-react";
import { toast } from "sonner";
import type { Account, AccountCategory, HouseholdData, Liability, ValuationSnapshot, LiabilityBalance } from "@/lib/domain/types";
import { CATEGORY_META } from "@/lib/domain/meta";
import type { CloudRepository } from "@/lib/data/cloud-repo";
import { supabaseBrowser } from "@/lib/supabase/client";
import { Button, Input, Select, Progress } from "@/components/ui/primitives";
import { Logo } from "@/components/shell/logo";
import { Icon } from "@/components/ui/icon";
import { parseAmount, uid } from "@/lib/utils/format";
import { todayIL } from "@/lib/utils/dates";

interface Draft { id: string; name: string; category: AccountCategory; owner: string; value: string; institution: string }
interface LiabDraft { id: string; name: string; balance: string; owner: string }

const STEPS = ["ברוכים הבאים", "בני משק הבית", "מטבע בסיס", "חשבונות בנק", "תיקי השקעות", "פנסיה והשתלמות", "נכסים והתחייבויות", "תמונת מצב ראשונית"];

/** First-run setup for a new household. Every step can be skipped; nothing is invented. */
export function Onboarding({ repo, onDone, existing }: { repo: CloudRepository; onDone: () => void; existing?: HouseholdData }) {
  const [step, setStep] = React.useState(0);
  const [dir, setDir] = React.useState(1);
  const [household, setHousehold] = React.useState(existing?.household.name ?? "משפחת ");
  const [owners, setOwners] = React.useState(existing?.owners.length ? [...existing.owners].sort((a, b) => a.sort_order - b.sort_order).map((o) => o.display_name) : ["מתן", "לירון"]);
  const [items, setItems] = React.useState<Draft[]>([]);
  const [liabs, setLiabs] = React.useState<LiabDraft[]>([]);
  const [saving, setSaving] = React.useState(false);
  const today = todayIL();

  const go = (d: number) => { setDir(d); setStep((s) => Math.max(0, Math.min(STEPS.length - 1, s + d))); };
  const add = (category: AccountCategory) => setItems((x) => [...x, { id: uid(), name: "", category, owner: "shared", value: "", institution: "" }]);
  const upd = (id: string, p: Partial<Draft>) => setItems((x) => x.map((i) => (i.id === id ? { ...i, ...p } : i)));

  const finish = async () => {
    setSaving(true);
    try {
      const sb = supabaseBrowser();
      const ownerInput = owners.filter(Boolean).map((n, i) => ({ display_name: n.trim(), color: i === 0 ? "#3B82F6" : "#EC4899" }));
      let hid: string;
      if (existing) {
        // Resume: the household was already created by an earlier attempt. Update it, don't create another.
        hid = existing.household.id;
        const { error: e1 } = await sb.from("households").update({ name: household.trim() || "משק הבית" }).eq("id", hid);
        if (e1) throw new Error(e1.message);
        const current = [...existing.owners].sort((a, b) => a.sort_order - b.sort_order);
        for (let i = 0; i < ownerInput.length; i++) {
          const r = current[i]
            ? await sb.from("owners").update({ display_name: ownerInput[i].display_name }).eq("id", current[i].id)
            : await sb.from("owners").insert({ household_id: hid, display_name: ownerInput[i].display_name, color: ownerInput[i].color, sort_order: i });
          if (r.error) throw new Error(r.error.message);
        }
      } else {
        const { data, error } = await sb.rpc("bootstrap_household", { p_name: household.trim() || "משק הבית", p_owners: ownerInput });
        if (error) throw new Error(error.message);
        hid = data as string;
      }
      repo.householdId = hid;
      const { data: ownerRows } = await sb.from("owners").select("id, sort_order").eq("household_id", hid).order("sort_order");
      const ids = ((ownerRows ?? []) as { id: string }[]).map((o) => o.id);
      const own = (o: string) => (o === "shared" ? ids.map((id: string) => ({ owner_id: id, pct: Math.round((100 / ids.length) * 100) / 100 })) : [{ owner_id: ids[Number(o)] ?? ids[0], pct: 100 }]);
      const valid = items.filter((i) => i.name.trim());
      const accounts: Account[] = valid.map((i, k) => ({
        id: i.id, household_id: hid, name: i.name.trim(), category: i.category, subtype: null, institution: i.institution || null, currency: "ILS", ownership: own(i.owner),
        liquidity: CATEGORY_META[i.category].defaultLiquidity, liquidity_date: null, opened_at: null, closed_at: null, status: "active", include_in_net_worth: true,
        include_in_liquid: !["pension", "study_fund", "real_estate", "vehicle"].includes(i.category), include_in_home_equity: false, planned_monthly_deposit: null,
        includes_severance: i.category === "pension", portfolio_mode: i.category === "portfolio" ? "simple" : null, cash_target_pct: null, holding_pct: 100, color: null, icon: null, notes: null, sort_order: k, created_at: new Date().toISOString(),
      }));
      await repo.upsert("accounts", accounts);
      const snaps: ValuationSnapshot[] = valid.filter((i) => parseAmount(i.value) !== null).map((i) => ({
        id: uid(), household_id: hid, account_id: i.id, valuation_date: today, entered_at: new Date().toISOString(), currency: "ILS", value_original: parseAmount(i.value)!, fx_rate: 1, fx_source: "base",
        value_ils: parseAmount(i.value)!, cash_ils: null, invested_ils: null, liabilities_ils: null, cash_breakdown: null, source: "manual", update_type: "initial", supersedes_id: null, notes: "תמונת מצב ראשונית",
      }));
      const vl = liabs.filter((l) => l.name.trim());
      const liabilities: Liability[] = vl.map((l) => ({ id: l.id, household_id: hid, name: l.name, type: "bank_loan", lender: null, ownership: own(l.owner), currency: "ILS", original_amount: parseAmount(l.balance) ?? 0, start_date: null, end_date: null, rate_type: "fixed", fixed_rate: null, prime_spread: null, indexation: "none", amortization: "spitzer", monthly_payment: null, status: "active", include_in_net_worth: true, notes: null, created_at: new Date().toISOString() }));
      await repo.upsert("liabilities", liabilities);
      const lbs: LiabilityBalance[] = vl.filter((l) => parseAmount(l.balance) !== null).map((l) => ({ id: uid(), household_id: hid, liability_id: l.id, balance_date: today, entered_at: new Date().toISOString(), balance: parseAmount(l.balance)!, fx_rate: 1, balance_ils: parseAmount(l.balance)!, source: "manual", supersedes_id: null, notes: "יתרה התחלתית" }));
      await repo.saveValuationBatch(snaps, [], lbs);
      try { localStorage.setItem(`fw_onboarded_${hid}`, "1"); } catch { /* private mode */ }
      toast.success("משק הבית הוקם בהצלחה");
      onDone();
    } catch (e) {
      toast.error("ההקמה נכשלה", { description: e instanceof Error ? e.message : String(e) });
    } finally { setSaving(false); }
  };

  const catStep = (cats: AccountCategory[], hint: string) => (
    <div className="space-y-3">
      <p className="text-sm text-fg-3">{hint}</p>
      {items.filter((i) => cats.includes(i.category)).map((i) => (
        <div key={i.id} className="grid grid-cols-2 gap-2 rounded-2xl border border-line p-3 sm:grid-cols-[1fr_1fr_0.8fr_0.8fr_auto] animate-[rise_.25s_ease]">
          <Input placeholder="שם" value={i.name} onChange={(e) => upd(i.id, { name: e.target.value })} />
          <Input placeholder="גוף מנהל" value={i.institution} onChange={(e) => upd(i.id, { institution: e.target.value })} />
          {cats.length > 1 ? <Select value={i.category} onChange={(e) => upd(i.id, { category: e.target.value as AccountCategory })}>{cats.map((c) => <option key={c} value={c}>{CATEGORY_META[c].label}</option>)}</Select> : null}
          <Select value={i.owner} onChange={(e) => upd(i.id, { owner: e.target.value })}>{owners.map((o, k) => o && <option key={k} value={String(k)}>{o}</option>)}<option value="shared">משותף</option></Select>
          <Input placeholder="יתרה נוכחית ₪" inputMode="decimal" dir="ltr" className="num" value={i.value} onChange={(e) => upd(i.id, { value: e.target.value })} />
          <button onClick={() => setItems((x) => x.filter((y) => y.id !== i.id))} className="text-fg-3 hover:text-loss" aria-label="הסרה"><Trash2 className="h-4 w-4" /></button>
        </div>
      ))}
      <div className="flex flex-wrap gap-2">{cats.map((c) => <Button key={c} variant="secondary" size="sm" onClick={() => add(c)}><Plus className="h-4 w-4" /><Icon name={CATEGORY_META[c].icon} className="h-4 w-4" />{CATEGORY_META[c].label}</Button>)}</div>
    </div>
  );

  const body = [
    <div key="w" className="space-y-4 text-center">
      <div className="mx-auto w-fit"><Logo size={72} /></div>
      <h2 className="text-3xl font-bold">ברוכים הבאים ל-FAMILY WEALTH</h2>
      <p className="mx-auto max-w-lg text-fg-2">נקים יחד את התמונה הפיננסית של משק הבית: חשבונות, השקעות, פנסיה, נכסים והתחייבויות. כל שלב ניתן לדילוג ולהשלמה בהמשך. לא ייווצרו נתונים שלא הזנתם.</p>
    </div>,
    <div key="o" className="space-y-3">
      <label className="block text-sm text-fg-2">שם משק הבית<Input className="mt-1" value={household} onChange={(e) => setHousehold(e.target.value)} /></label>
      {owners.map((o, k) => <label key={k} className="block text-sm text-fg-2">בן/בת משק בית {k + 1}<Input className="mt-1" value={o} onChange={(e) => setOwners((x) => x.map((y, j) => (j === k ? e.target.value : y)))} /></label>)}
      <p className="text-xs text-fg-3">את בן/בת הזוג ניתן להזמין לחשבון משלו/ה דרך ההגדרות לאחר ההקמה.</p>
    </div>,
    <div key="c" className="space-y-3 text-center"><div className="mx-auto flex h-20 w-20 items-center justify-center rounded-3xl bg-primary-soft text-4xl font-bold text-primary">₪</div><p className="text-fg-2">מטבע הבסיס: <b>שקל ישראלי (ILS)</b>. נכסים במטבע זר יומרו לפי שער יציג של בנק ישראל או שער שוק, לפי בחירתכם בהגדרות.</p></div>,
    catStep(["bank", "cash", "savings"], "הוסיפו חשבונות עו״ש, מזומן ופיקדונות. מינוס בעו״ש מוזן כיתרה שלילית — לא כהתחייבות נפרדת."),
    catStep(["portfolio", "fund", "crypto"], "תיקי השקעות, קופות גמל להשקעה וקריפטו. בהמשך תוכלו לפרט מזומן, ניירות ערך ומצב מתקדם."),
    catStep(["pension", "study_fund"], "קרנות פנסיה, ביטוח מנהלים וקרנות השתלמות. היתרה כוללת בדרך כלל את רכיב הפיצויים — לא נספור אותו פעמיים."),
    <div key="a" className="space-y-6">
      {catStep(["real_estate", "vehicle", "business", "other"], "נדל״ן, רכבים, עסקים ונכסים נוספים.")}
      <div className="space-y-2">
        <div className="text-sm font-medium">התחייבויות</div>
        {liabs.map((l) => (
          <div key={l.id} className="grid grid-cols-[1fr_0.8fr_0.8fr_auto] gap-2">
            <Input placeholder="שם ההלוואה" value={l.name} onChange={(e) => setLiabs((x) => x.map((y) => (y.id === l.id ? { ...y, name: e.target.value } : y)))} />
            <Select value={l.owner} onChange={(e) => setLiabs((x) => x.map((y) => (y.id === l.id ? { ...y, owner: e.target.value } : y)))}>{owners.map((o, k) => <option key={k} value={String(k)}>{o}</option>)}<option value="shared">משותף</option></Select>
            <Input placeholder="יתרה ₪" dir="ltr" className="num" value={l.balance} onChange={(e) => setLiabs((x) => x.map((y) => (y.id === l.id ? { ...y, balance: e.target.value } : y)))} />
            <button onClick={() => setLiabs((x) => x.filter((y) => y.id !== l.id))} aria-label="הסרה"><Trash2 className="h-4 w-4 text-fg-3" /></button>
          </div>
        ))}
        <Button variant="secondary" size="sm" onClick={() => setLiabs((x) => [...x, { id: uid(), name: "", balance: "", owner: "shared" }])}><Plus className="h-4 w-4" />הוספת התחייבות</Button>
      </div>
    </div>,
    <div key="s" className="space-y-4 text-center">
      <Sparkles className="mx-auto h-12 w-12 text-gold" />
      <h3 className="text-xl font-semibold">שמירת תמונת מצב ראשונית</h3>
      <p className="text-fg-2">ייווצרו <b>{items.filter((i) => i.name.trim()).length}</b> נכסים ו-<b>{liabs.filter((l) => l.name.trim()).length}</b> התחייבויות, עם יתרות ליום <span className="num">{today.split("-").reverse().join(".")}</span>. מכאן ואילך ההיסטוריה תיבנה מהעדכונים שלכם.</p>
    </div>,
  ];

  return (
    <div className="flex min-h-screen items-center justify-center p-4">
      <div className="card w-full max-w-3xl overflow-hidden">
        <div className="border-b border-line px-6 py-4">
          <div className="mb-2 flex items-center justify-between text-xs text-fg-3"><span>שלב {step + 1} מתוך {STEPS.length}</span><span>{STEPS[step]}</span></div>
          <Progress value={(step + 1) / STEPS.length} height={6} />
        </div>
        <div className="relative min-h-[380px] overflow-hidden px-6 py-8">
          <AnimatePresence mode="wait" custom={dir}>
            <motion.div key={step} custom={dir} initial={{ opacity: 0, x: dir * -40 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: dir * 40 }} transition={{ duration: 0.28 }}>{body[step]}</motion.div>
          </AnimatePresence>
        </div>
        <div className="flex items-center justify-between border-t border-line bg-surface-2/40 px-6 py-4">
          <Button variant="ghost" onClick={() => go(-1)} disabled={step === 0}><ArrowRight className="h-4 w-4" />הקודם</Button>
          <div className="flex gap-2">
            {step > 2 && step < STEPS.length - 1 && <Button variant="ghost" onClick={() => go(1)}>דילוג</Button>}
            {step < STEPS.length - 1 ? <Button onClick={() => go(1)}>המשך<ArrowLeft className="h-4 w-4" /></Button> : <Button variant="gain" onClick={finish} loading={saving}><Check className="h-4 w-4" />שמירה ומעבר לדשבורד</Button>}
          </div>
        </div>
      </div>
    </div>
  );
}
