"use client";
import * as React from "react";
import { useSearchParams, useRouter } from "next/navigation";
import { Settings, Palette, Bell, DatabaseBackup, PlugZap, Users, ScrollText, Download, Upload, Lock, ShieldCheck, Mail, CheckCircle2, AlertTriangle, XCircle, Clock, RefreshCcw, FlaskConical, Activity, Wallet } from "lucide-react";
import { toast } from "sonner";
import { useWealth } from "@/components/providers/store";
import { useTheme, useMotion } from "@/components/providers/motion";
import { Card, CardHeader, PageHeader, Button, Field, Input, Select, Switch, Segmented, Badge, Table, Progress } from "@/components/ui/primitives";
import { Modal, Confirm } from "@/components/ui/dialog";
import { makeBackup, parseBackup, download, encryptBackup, decryptBackup } from "@/lib/data/backup";
import { LocalRepository } from "@/lib/data/local-repo";
import { SalaryCard, RecurringRulesCard } from "@/components/features/automation-settings";
import { daysBetween } from "@/lib/utils/dates";
import { cn, fmtDateTime, fmtNumber, parseAmount } from "@/lib/utils/format";
import type { HouseholdData, Settings as SettingsT } from "@/lib/domain/types";

const TABS = [
  { k: "general", l: "כללי", icon: Settings }, { k: "salary", l: "שכר והפקדות קבועות", icon: Wallet }, { k: "appearance", l: "מראה ותנועה", icon: Palette }, { k: "alerts", l: "התראות", icon: Bell },
  { k: "backup", l: "גיבוי ושחזור", icon: DatabaseBackup }, { k: "data", l: "נתונים ואינטגרציות", icon: PlugZap }, { k: "security", l: "משק בית ואבטחה", icon: Users },
  { k: "audit", l: "יומן פעולות", icon: ScrollText },
] as const;
type Tab = (typeof TABS)[number]["k"];

export default function SettingsPage() {
  return <React.Suspense fallback={null}><SettingsInner /></React.Suspense>;
}

function SettingsInner() {
  const sp = useSearchParams();
  const router = useRouter();
  const tab = (sp.get("tab") as Tab) || "general";
  const setTab = (k: Tab) => router.replace(`/settings?tab=${k}`, { scroll: false });
  return (
    <div className="space-y-5">
      <PageHeader title="הגדרות וגיבויים" icon={<Settings className="h-5 w-5" />} />
      <div className="grid gap-5 lg:grid-cols-[220px_1fr]">
        <nav className="card flex gap-1 overflow-x-auto p-2 lg:flex-col" aria-label="הגדרות">
          {TABS.map((t) => (
            <button key={t.k} onClick={() => setTab(t.k)} className={cn("flex shrink-0 items-center gap-2.5 rounded-xl px-3 py-2.5 text-sm transition", tab === t.k ? "bg-primary-soft font-medium text-primary" : "text-fg-2 hover:bg-surface-2")} aria-current={tab === t.k ? "page" : undefined}>
              <t.icon className="h-4 w-4" />{t.l}
            </button>
          ))}
        </nav>
        <div className="min-w-0 space-y-5">
          {tab === "general" && <General />}
          {tab === "salary" && <><SalaryCard /><RecurringRulesCard /></>}
          {tab === "appearance" && <Appearance />}
          {tab === "alerts" && <Alerts />}
          {tab === "backup" && <Backup />}
          {tab === "data" && <DataIntegrations />}
          {tab === "security" && <Security />}
          {tab === "audit" && <Audit />}
        </div>
      </div>
    </div>
  );
}

function useSettingsDraft() {
  const w = useWealth();
  const [s, setS] = React.useState<SettingsT>(w.data.settings);
  React.useEffect(() => setS(w.data.settings), [w.data.settings]);
  const dirty = JSON.stringify(s) !== JSON.stringify(w.data.settings);
  const save = async () => { if (await w.actions.saveSettings(s)) toast.success("ההגדרות נשמרו"); };
  return { s, setS, dirty, save };
}

function General() {
  const w = useWealth();
  const { s, setS, dirty, save } = useSettingsDraft();
  const [names, setNames] = React.useState(w.data.owners.map((o) => ({ ...o })));
  const [hh, setHh] = React.useState(w.data.household.name);
  const saveOwners = async () => {
    await w.actions.upsert("owners", names, "פרטי בני משק הבית נשמרו");
  };
  return (
    <>
      <Card>
        <CardHeader title="חישובים" subtitle="משפיעים על כל המסכים" />
        <div className="grid gap-4 p-5 sm:grid-cols-2">
          <Field label="מקור שערי מט״ח לשווי" hint="שער יציג רשמי (יומי) או שער שוק מושהה"><Select value={s.fx_source} onChange={(e) => setS({ ...s, fx_source: e.target.value as SettingsT["fx_source"] })}><option value="boi">שער יציג — בנק ישראל</option><option value="twelvedata">שער שוק — Twelve Data</option></Select></Field>
          <Field label="מרווח הפריים מעל ריבית בנק ישראל" hint="ברירת מחדל 1.5"><Input inputMode="decimal" dir="ltr" className="num" value={s.prime_spread} onChange={(e) => setS({ ...s, prime_spread: parseAmount(e.target.value) ?? 1.5 })} /></Field>
          <Field label="הוצאה חודשית משוערת (לכרית ביטחון)" hint="ריק = ממוצע 3 חודשים אחרונים"><Input inputMode="decimal" dir="ltr" className="num" value={s.monthly_expenses_estimate ?? ""} onChange={(e) => setS({ ...s, monthly_expenses_estimate: parseAmount(e.target.value) })} /></Field>
          <Field label="אינפלציה שנתית משוערת %"><Input inputMode="decimal" dir="ltr" className="num" value={s.inflation_pct} onChange={(e) => setS({ ...s, inflation_pct: parseAmount(e.target.value) ?? 2.5 })} /></Field>
        </div>
        <div className="flex justify-end border-t border-line px-5 py-3"><Button onClick={save} disabled={!dirty}>שמירה</Button></div>
      </Card>
      <Card>
        <CardHeader title="משק הבית" />
        <div className="grid gap-4 p-5 sm:grid-cols-2">
          <Field label="שם משק הבית"><Input value={hh} onChange={(e) => setHh(e.target.value)} /></Field>
          <div />
          {names.map((o, i) => (
            <div key={o.id} className="grid grid-cols-[1fr_auto_auto] items-end gap-2">
              <Field label={`בן/בת משק בית ${i + 1}`}><Input value={o.display_name} onChange={(e) => setNames((x) => x.map((y) => (y.id === o.id ? { ...y, display_name: e.target.value } : y)))} /></Field>
              <Field label="שנת לידה"><Input className="num w-24" dir="ltr" value={o.birth_year ?? ""} onChange={(e) => setNames((x) => x.map((y) => (y.id === o.id ? { ...y, birth_year: parseAmount(e.target.value) } : y)))} /></Field>
              <Field label="צבע"><input type="color" value={o.color} onChange={(e) => setNames((x) => x.map((y) => (y.id === o.id ? { ...y, color: e.target.value } : y)))} className="h-10 w-12 cursor-pointer rounded-xl border border-line bg-transparent" aria-label="צבע" /></Field>
            </div>
          ))}
        </div>
        <div className="flex justify-end gap-2 border-t border-line px-5 py-3">
          <Button onClick={async () => { await saveOwners(); if (hh !== w.data.household.name && w.mode === "cloud") toast.info("שינוי שם משק הבית יישמר בגרסה הבאה"); }}>שמירה</Button>
        </div>
      </Card>
    </>
  );
}

function Appearance() {
  const { theme, setTheme } = useTheme();
  const { pref, setPref } = useMotion();
  return (
    <Card>
      <CardHeader title="מראה ותנועה" />
      <div className="space-y-6 p-5">
        <div><div className="mb-2 text-sm font-medium">ערכת צבעים</div>
          <div className="grid max-w-md grid-cols-2 gap-3">
            {(["dark", "light"] as const).map((t) => (
              <button key={t} onClick={() => setTheme(t)} className={cn("rounded-2xl border-2 p-3 text-right transition", theme === t ? "border-primary" : "border-line hover:border-line-strong")}>
                <div className={cn("mb-2 h-16 rounded-xl", t === "dark" ? "bg-[#0B1120]" : "bg-[#F4F6FB]")}><div className={cn("m-2 inline-block h-4 w-16 rounded", t === "dark" ? "bg-[#19263A]" : "bg-white")} /></div>
                <span className="text-sm">{t === "dark" ? "כהה (ברירת מחדל)" : "בהיר"}</span>
              </button>
            ))}
          </div>
        </div>
        <div><div className="mb-2 text-sm font-medium">אנימציות</div>
          <Segmented value={pref} onChange={setPref} options={[{ value: "system", label: "לפי המערכת" }, { value: "off", label: "מלאות" }, { value: "on", label: "מופחתות" }]} />
          <p className="mt-2 text-xs text-fg-3">״מופחתות״ מבטל ספירות, מעברים וקונפטי — מומלץ לרגישות לתנועה.</p>
        </div>
      </div>
    </Card>
  );
}

function Alerts() {
  const { s, setS, dirty, save } = useSettingsDraft();
  const a = s.alerts;
  const f = (k: keyof typeof a, label: string, suffix: string) => <Field label={label}><div className="relative"><Input inputMode="decimal" dir="ltr" className="num pl-14" value={a[k]} onChange={(e) => setS({ ...s, alerts: { ...a, [k]: parseAmount(e.target.value) ?? 0 } })} /><span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs text-fg-3">{suffix}</span></div></Field>;
  return (
    <Card>
      <CardHeader title="ספי התראות" subtitle="התראות מופיעות בפעמון ובדשבורד" />
      <div className="grid gap-4 p-5 sm:grid-cols-2">
        {f("stale_days", "חשבון לא עודכן מעל", "ימים")}
        {f("large_change_pct", "שינוי חריג בחשבון מעל", "%")}
        {f("cash_drift_pct", "סטיית מזומן מהיעד בתיק מעל", "נק׳")}
        {f("backup_days", "תזכורת גיבוי אחרי", "ימים")}
        {f("liquidity_soon_days", "התראה לפני מועד נזילות", "ימים")}
      </div>
      <div className="flex justify-end border-t border-line px-5 py-3"><Button onClick={save} disabled={!dirty}>שמירה</Button></div>
    </Card>
  );
}

function Backup() {
  const w = useWealth();
  const [encOpen, setEncOpen] = React.useState(false);
  const [pw, setPw] = React.useState("");
  const [pending, setPending] = React.useState<{ data: HouseholdData; stats: Record<string, number> } | null>(null);
  const [needPw, setNeedPw] = React.useState<string | null>(null);
  const [resetDemo, setResetDemo] = React.useState(false);
  const last = w.data.settings.last_backup_at;
  const age = last ? daysBetween(last.slice(0, 10), w.today) : null;
  const stamp = async () => { await w.actions.saveSettings({ ...w.data.settings, last_backup_at: new Date().toISOString() }); };
  const exportJson = async () => { download(`family-wealth-backup-${w.today}.json`, JSON.stringify(makeBackup(w.data), null, 1)); await stamp(); toast.success("הגיבוי הורד"); };
  const exportEnc = async () => {
    if (pw.length < 8) return toast.error("סיסמה של לפחות 8 תווים");
    download(`family-wealth-backup-${w.today}.fwenc`, await encryptBackup(JSON.stringify(makeBackup(w.data)), pw), "application/octet-stream");
    setPw(""); setEncOpen(false); await stamp(); toast.success("גיבוי מוצפן הורד");
  };
  const readFile = async (f: File) => {
    const text = await f.text();
    if (text.includes("family-wealth-encrypted")) { setNeedPw(text); return; }
    check(text);
  };
  const check = (text: string) => {
    const r = parseBackup(text);
    if (!r.ok) return toast.error("הקובץ נדחה", { description: r.error });
    setPending({ data: r.backup.data, stats: r.stats });
  };
  return (
    <>
      <Card>
        <CardHeader title="גיבוי" subtitle="הקובץ נשמר אצלכם במחשב. שמרו אותו במקום בטוח." />
        <div className="space-y-4 p-5">
          <div className={cn("flex items-center gap-3 rounded-2xl p-4 text-sm", age === null || age > w.data.settings.alerts.backup_days ? "bg-gold/10" : "bg-gain/10")}>
            {age === null || age > w.data.settings.alerts.backup_days ? <AlertTriangle className="h-5 w-5 text-gold" /> : <CheckCircle2 className="h-5 w-5 text-gain" />}
            {last ? <>גיבוי אחרון: <span className="num">{fmtDateTime(last)}</span> ({age} ימים)</> : "עדיין לא בוצע גיבוי"}
          </div>
          <div className="flex flex-wrap gap-2">
            <Button onClick={exportJson}><Download className="h-4 w-4" />הורדת גיבוי (JSON)</Button>
            <Button variant="secondary" onClick={() => setEncOpen(true)}><Lock className="h-4 w-4" />גיבוי מוצפן בסיסמה</Button>
          </div>
          {w.mode === "cloud" && <p className="text-xs text-fg-3">בנוסף, Supabase מבצע גיבוי יומי אוטומטי של מסד הנתונים (לפי המסלול).</p>}
        </div>
      </Card>
      <Card>
        <CardHeader title="שחזור" subtitle="השחזור מחליף את כל נתוני משק הבית. מומלץ להוריד גיבוי לפני כן." />
        <div className="p-5">
          <label className="flex cursor-pointer flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-line p-8 text-center transition hover:border-primary/50 hover:bg-surface-2/40">
            <Upload className="h-6 w-6 text-fg-3" /><span className="text-sm">בחירת קובץ גיבוי (.json או .fwenc)</span><span className="text-xs text-fg-3">הקובץ נבדק לפני שחזור — מבנה, גרסה וכפילויות</span>
            <input type="file" accept=".json,.fwenc,application/json" className="sr-only" onChange={(e) => { const f = e.target.files?.[0]; if (f) readFile(f); e.target.value = ""; }} />
          </label>
          {w.mode === "demo" && <div className="mt-4 flex justify-end"><Button variant="ghost" size="sm" onClick={() => setResetDemo(true)}><FlaskConical className="h-4 w-4" />איפוס נתוני ההדגמה</Button></div>}
        </div>
      </Card>

      <Modal open={encOpen} onOpenChange={setEncOpen} title="גיבוי מוצפן" description="AES-256-GCM עם מפתח שנגזר מהסיסמה (PBKDF2, 310,000 סבבים)" size="sm" icon={<Lock className="h-5 w-5" />}
        footer={<><Button variant="ghost" onClick={() => setEncOpen(false)}>ביטול</Button><Button onClick={exportEnc}>הצפנה והורדה</Button></>}>
        <Field label="סיסמה" hint="אין דרך לשחזר את הקובץ בלי הסיסמה. היא לא נשמרת בשום מקום."><Input type="password" dir="ltr" autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)} /></Field>
      </Modal>
      <Modal open={!!needPw} onOpenChange={(o) => !o && setNeedPw(null)} title="פתיחת גיבוי מוצפן" size="sm"
        footer={<><Button variant="ghost" onClick={() => setNeedPw(null)}>ביטול</Button><Button onClick={async () => { try { check(await decryptBackup(needPw!, pw)); setNeedPw(null); setPw(""); } catch (e) { toast.error(e instanceof Error ? e.message : "שגיאה"); } }}>פתיחה</Button></>}>
        <Field label="סיסמה"><Input type="password" dir="ltr" value={pw} onChange={(e) => setPw(e.target.value)} /></Field>
      </Modal>
      <Confirm open={!!pending} onOpenChange={(o) => !o && setPending(null)} danger title="שחזור מגיבוי" confirmLabel="שחזור"
        body={pending && <>הגיבוי תקין ומכיל: <b>{pending.stats.accounts}</b> חשבונות, <b>{pending.stats.snapshots}</b> עדכוני שווי, <b>{pending.stats.transactions}</b> תנועות, <b>{pending.stats.liabilities}</b> התחייבויות, <b>{pending.stats.goals}</b> יעדים.<br />הנתונים הנוכחיים יוחלפו. להמשיך?</>}
        onConfirm={() => pending && w.actions.restore(pending.data)} />
      <Confirm open={resetDemo} onOpenChange={setResetDemo} title="איפוס נתוני ההדגמה" confirmLabel="איפוס" body="כל השינויים שביצעתם במצב ההדגמה יימחקו והנתונים הפיקטיביים ייטענו מחדש."
        onConfirm={() => { LocalRepository.reset(); window.location.reload(); }} />
    </>
  );
}

interface IntegrationStatus {
  twelveData: { configured: boolean; limits: { perMinute: number; perDay: number; reserve: number }; usage: { credits_used: number; requests: number; failures: number; cache_hits: number; remainingDay: number; remainingMinute: number }; plan: unknown; liveError: string | null; tracked: number };
  boi: { interest: { current_rate: number; next_decision_date: string | null; fetched_at: string } | null; lastRateDate: string | null; currencies: number };
  logs: { provider: string; job: string; status: string; credits: number; items: number; message: string | null; started_at: string }[];
  jobs: { job: string; enabled: boolean; interval_minutes: number; last_run_at: string | null; last_status: string | null }[];
}

const STATUS: Record<string, { l: string; tone: "gain" | "primary" | "gold" | "loss" | "neutral"; icon: React.ComponentType<{ className?: string }> }> = {
  connected: { l: "מחובר", tone: "gain", icon: CheckCircle2 }, syncing: { l: "מסנכרן", tone: "primary", icon: RefreshCcw }, delayed: { l: "באיחור", tone: "gold", icon: Clock },
  rate_limited: { l: "הגעה למכסה", tone: "gold", icon: AlertTriangle }, error: { l: "שגיאה", tone: "loss", icon: XCircle }, disconnected: { l: "לא מחובר", tone: "neutral", icon: XCircle },
};

function StatusBadge({ s }: { s: keyof typeof STATUS }) {
  const m = STATUS[s]; const I = m.icon;
  return <Badge tone={m.tone}><I className="h-3 w-3" />{m.l}</Badge>;
}

function DataIntegrations() {
  const w = useWealth();
  const [st, setSt] = React.useState<IntegrationStatus | null>(null);
  const [err, setErr] = React.useState<string | null>(null);
  const [loading, setLoading] = React.useState(false);
  const load = React.useCallback(async (check = false) => {
    if (w.mode !== "cloud") return;
    setLoading(true);
    try { const r = await fetch(`/api/integrations/status${check ? "?check=1" : ""}`); const b = await r.json(); if (!r.ok) throw new Error(b.error); setSt(b); setErr(null); } catch (e) { setErr(e instanceof Error ? e.message : "שגיאה"); }
    setLoading(false);
  }, [w.mode]);
  React.useEffect(() => { load(); }, [load]);

  const boiOk = w.market.source === "live" && w.market.interest;
  const tdState: keyof typeof STATUS = !st ? "disconnected" : !st.twelveData.configured ? "disconnected" : st.twelveData.liveError ? "error" : st.twelveData.usage.remainingDay <= 0 ? "rate_limited" : st.logs.some((l) => l.provider === "twelvedata" && l.status === "error") ? "delayed" : "connected";
  const boiState: keyof typeof STATUS = w.mode === "cloud" ? (!st?.boi.interest ? "disconnected" : daysBetween(st.boi.interest.fetched_at.slice(0, 10), w.today) > 3 ? "delayed" : "connected") : boiOk ? "connected" : "error";

  return (
    <>
      {w.mode === "demo" && <div className="flex items-start gap-3 rounded-2xl border border-gold/30 bg-gold/10 p-4 text-sm"><FlaskConical className="h-5 w-5 shrink-0 text-gold" /><div>מצב הדגמה: נתוני בנק ישראל נמשכים בזמן אמת ממקור ציבורי. מחירי ניירות ערך ומדדים הם פיקטיביים — Twelve Data אינו מחובר במצב זה, ושום מפתח אינו נשלח לדפדפן.</div></div>}
      {err && <div className="rounded-2xl bg-loss/10 p-4 text-sm text-loss">{err}</div>}
      <div className="grid gap-4 xl:grid-cols-2">
        <Card className="p-5">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-3"><div className="flex h-11 w-11 items-center justify-center rounded-xl bg-primary-soft text-primary"><Activity className="h-5 w-5" /></div><div><div className="font-semibold">Twelve Data</div><div className="text-xs text-fg-3">מחירי ניירות ערך, מדדים ושערי שוק</div></div></div>
            {w.mode === "demo" ? <StatusBadge s="disconnected" /> : <StatusBadge s={tdState} />}
          </div>
          {st && (
            <div className="mt-5 space-y-4">
              {!st.twelveData.configured && <p className="rounded-xl bg-surface-2 p-3 text-xs text-fg-2">המפתח TWELVE_DATA_API_KEY לא הוגדר בשרת. ההגדרה מתבצעת במשתני הסביבה של Vercel בלבד — ראו docs/SETUP_HE.md.</p>}
              <div><div className="mb-1.5 flex justify-between text-xs"><span className="text-fg-3">קרדיטים היום</span><span className="num">{fmtNumber(st.twelveData.usage.credits_used)} / {fmtNumber(st.twelveData.limits.perDay)}</span></div><Progress value={st.twelveData.usage.credits_used / st.twelveData.limits.perDay} color={st.twelveData.usage.remainingDay < st.twelveData.limits.reserve ? "#F59E0B" : "#3B82F6"} /></div>
              <div className="grid grid-cols-2 gap-2 text-xs sm:grid-cols-4">
                <div className="rounded-xl bg-surface-2/60 p-2.5"><div className="text-fg-3">בקשות</div><div className="num font-semibold">{st.twelveData.usage.requests}</div></div>
                <div className="rounded-xl bg-surface-2/60 p-2.5"><div className="text-fg-3">מהמטמון</div><div className="num font-semibold">{st.twelveData.usage.cache_hits}</div></div>
                <div className="rounded-xl bg-surface-2/60 p-2.5"><div className="text-fg-3">כשלים</div><div className="num font-semibold">{st.twelveData.usage.failures}</div></div>
                <div className="rounded-xl bg-surface-2/60 p-2.5"><div className="text-fg-3">ניירות במעקב</div><div className="num font-semibold">{st.twelveData.tracked}</div></div>
              </div>
              <div className="text-[11px] text-fg-3">מגבלה: <span className="num">{st.twelveData.limits.perMinute}</span> לדקה · <span className="num">{st.twelveData.limits.perDay}</span> ליום · שמורה לרענון ידני: <span className="num">{st.twelveData.limits.reserve}</span></div>
              {st.twelveData.liveError && <p className="text-xs text-loss">{st.twelveData.liveError}</p>}
              <Button size="sm" variant="secondary" onClick={() => load(true)} loading={loading} disabled={!st.twelveData.configured}><RefreshCcw className="h-3.5 w-3.5" />בדיקת חיבור ומכסה</Button>
            </div>
          )}
        </Card>
        <Card className="p-5">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-3"><div className="flex h-11 w-11 items-center justify-center rounded-xl bg-gold/15 text-gold"><ShieldCheck className="h-5 w-5" /></div><div><div className="font-semibold">בנק ישראל</div><div className="text-xs text-fg-3">ריבית, שערים יציגים והיסטוריה (ציבורי, ללא מפתח)</div></div></div>
            <StatusBadge s={boiState} />
          </div>
          <div className="mt-5 grid grid-cols-2 gap-2 text-xs">
            <div className="rounded-xl bg-surface-2/60 p-2.5"><div className="text-fg-3">ריבית נוכחית</div><div className="num font-semibold">{w.boiRate ?? "—"}%</div></div>
            <div className="rounded-xl bg-surface-2/60 p-2.5"><div className="text-fg-3">שערים יציגים</div><div className="num font-semibold">{w.market.boiRates.length || st?.boi.currencies || 0} מטבעות</div></div>
            <div className="rounded-xl bg-surface-2/60 p-2.5"><div className="text-fg-3">תאריך שער אחרון</div><div className="num font-semibold">{w.market.boiRates[0]?.date ?? st?.boi.lastRateDate ?? "—"}</div></div>
            <div className="rounded-xl bg-surface-2/60 p-2.5"><div className="text-fg-3">נמשך</div><div className="num font-semibold">{fmtDateTime(w.market.interest?.fetched_at ?? st?.boi.interest?.fetched_at ?? null)}</div></div>
          </div>
        </Card>
      </div>
      {w.mode === "cloud" && <HourlyScheduling />}
      {st && (
        <Card>
          <CardHeader title="משימות מתוזמנות ויומן סנכרון" />
          <Table className="mt-2">
            <thead><tr><th>משימה</th><th>פעילה</th><th>תדירות</th><th>ריצה אחרונה</th><th>סטטוס</th></tr></thead>
            <tbody>{st.jobs.map((j) => <tr key={j.job}><td className="font-medium" dir="ltr">{j.job}</td><td>{j.enabled ? "כן" : "לא"}</td><td className="num">{j.interval_minutes} דק׳</td><td className="num text-xs">{fmtDateTime(j.last_run_at)}</td><td>{j.last_status ? <Badge tone={j.last_status === "ok" ? "gain" : j.last_status === "skipped" ? "neutral" : "loss"}>{j.last_status}</Badge> : "—"}</td></tr>)}</tbody>
          </Table>
          <Table className="mt-2">
            <thead><tr><th>זמן</th><th>ספק</th><th>משימה</th><th>סטטוס</th><th>קרדיטים</th><th>פריטים</th><th>הודעה</th></tr></thead>
            <tbody>{st.logs.slice(0, 20).map((l, i) => <tr key={i}><td className="num text-xs">{fmtDateTime(l.started_at)}</td><td>{l.provider}</td><td dir="ltr">{l.job}</td><td><Badge tone={l.status === "ok" ? "gain" : l.status === "skipped" ? "neutral" : "loss"}>{l.status}</Badge></td><td className="num">{l.credits}</td><td className="num">{l.items}</td><td className="max-w-[240px] truncate text-xs text-fg-3">{l.message}</td></tr>)}</tbody>
          </Table>
        </Card>
      )}
      <Card className="p-5 text-xs leading-relaxed text-fg-3">
        <div className="mb-2 flex items-center gap-2 text-sm font-medium text-fg"><ShieldCheck className="h-4 w-4" />פרטיות</div>
        לספקי נתוני השוק נשלחים רק סימולים, קודי מטבע, טווחי תאריכים ופרמטרים ציבוריים. שמות, יתרות ופרטי חשבונות לעולם אינם נשלחים. מפתח ה-API נשמר בשרת בלבד ואינו מוצג בשום מסך.
      </Card>
    </>
  );
}

type SchedStatus = { installed: boolean; error?: string; envReady?: boolean; configured?: boolean; jobs?: { name: string; schedule: string; active: boolean }[]; recent?: { name: string; status: string; start_time: string }[]; responses?: { status_code: number | null; created: string }[] };
const JOB_LABEL: Record<string, string> = { fw_market: "מחירי שוק ושערים — כל שעה", fw_boi: "בנק ישראל — כל שעה בשעות היום", fw_snapshot: "תמונת מצב יומית לתיקים" };

/** One-click hourly scheduling (Supabase pg_cron). Secrets stay on the server. */
function HourlyScheduling() {
  const [s, setS] = React.useState<SchedStatus | null>(null);
  const [busy, setBusy] = React.useState(false);
  const load = React.useCallback(async () => {
    const r = await fetch("/api/admin/scheduling"); const b = await r.json().catch(() => ({ installed: false, error: "שגיאה" }));
    setS(r.ok ? b : { installed: false, error: b.error });
  }, []);
  React.useEffect(() => { load(); }, [load]);
  const act = async (enable: boolean) => {
    setBusy(true);
    const r = await fetch("/api/admin/scheduling", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ enable }) });
    const b = await r.json().catch(() => ({}));
    setBusy(false);
    if (r.ok) { setS(b); toast.success(enable ? "העדכון השעתי הופעל" : "העדכון השעתי כובה"); } else toast.error("הפעולה נכשלה", { description: b.error });
  };
  const active = !!s?.jobs?.some((j) => j.active);
  const lastCodes = (s?.responses ?? []).slice(0, 5).map((r) => r.status_code);
  return (
    <Card className="p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-center gap-3"><div className="flex h-11 w-11 items-center justify-center rounded-xl bg-primary-soft text-primary"><Clock className="h-5 w-5" /></div><div><div className="font-semibold">עדכון שעתי (רשות)</div><div className="text-xs text-fg-3">בלי זה המחירים מתעדכנים פעם ביום דרך Vercel</div></div></div>
        {s && (active ? <Badge tone="gain"><CheckCircle2 className="h-3 w-3" />פעיל</Badge> : <Badge tone="neutral">כבוי</Badge>)}
      </div>
      {!s ? <p className="mt-4 text-xs text-fg-3">בודק…</p> : !s.installed ? (
        <div className="mt-4 space-y-2 text-sm">
          <p className="text-fg-2">צעד חד-פעמי: ב-Supabase פותחים <b>SQL Editor</b> ← <b>New query</b>, מדביקים את כל התוכן של הקובץ <span dir="ltr" className="num">supabase/scheduling.sql</span> ולוחצים <b>Run</b>. אחר כך חוזרים לכאן.</p>
          <Button size="sm" variant="secondary" onClick={load}><RefreshCcw className="h-3.5 w-3.5" />בדיקה חוזרת</Button>
        </div>
      ) : (
        <div className="mt-4 space-y-3">
          {s.envReady === false && <p className="rounded-xl bg-gold/10 p-3 text-xs text-gold">חסר APP_URL או CRON_SECRET במשתני הסביבה של Vercel.</p>}
          {active && <ul className="space-y-1 text-xs text-fg-2">{(s.jobs ?? []).map((j) => <li key={j.name}>• {JOB_LABEL[j.name] ?? j.name}</li>)}</ul>}
          {active && lastCodes.length > 0 && <p className="text-xs text-fg-3">תשובות אחרונות מהאתר: <span className="num" dir="ltr">{lastCodes.map((c) => c ?? "—").join(" · ")}</span>{lastCodes.some((c) => c === 401) && <span className="text-loss"> — 401: ה-CRON_SECRET לא תואם. לחצו שוב על "הפעלה" אחרי עדכון ב-Vercel.</span>}</p>}
          <div className="flex flex-wrap gap-2">
            <Button size="sm" onClick={() => act(true)} loading={busy}>{active ? "רענון הגדרה" : "הפעלת עדכון שעתי"}</Button>
            {active && <Button size="sm" variant="secondary" onClick={() => act(false)} disabled={busy}>כיבוי</Button>}
          </div>
        </div>
      )}
    </Card>
  );
}

function Security() {
  const w = useWealth();
  const [email, setEmail] = React.useState("");
  const [owner, setOwner] = React.useState(w.data.owners[1]?.id ?? "");
  const [busy, setBusy] = React.useState(false);
  const [link, setLink] = React.useState<string | null>(null);
  const invite = async () => {
    setBusy(true); setLink(null);
    const r = await fetch("/api/household/invite", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email, owner_id: owner || null }) });
    const b = await r.json().catch(() => ({}));
    setBusy(false);
    if (r.ok && b.link) { setLink(b.link); toast.success("קישור ההזמנה נוצר"); } else toast.error("ההזמנה נכשלה", { description: b.error });
  };
  const copy = async () => { if (!link) return; try { await navigator.clipboard.writeText(link); toast.success("הקישור הועתק"); } catch { toast.error("ההעתקה נכשלה — סמנו והעתיקו ידנית"); } };
  return (
    <>
      <Card>
        <CardHeader title="הזמנת בן/בת הזוג" subtitle="כל אחד מתחבר עם חשבון וסיסמה משלו. אין הרשמה ציבורית." icon={<Mail className="h-4 w-4" />} />
        <div className="grid gap-4 p-5 sm:grid-cols-[1fr_200px_auto] sm:items-end">
          <Field label="אימייל"><Input type="email" dir="ltr" value={email} onChange={(e) => setEmail(e.target.value)} disabled={w.mode === "demo"} /></Field>
          <Field label="משויך ל"><Select value={owner} onChange={(e) => setOwner(e.target.value)} disabled={w.mode === "demo"}>{w.data.owners.map((o) => <option key={o.id} value={o.id}>{o.display_name}</option>)}</Select></Field>
          <Button onClick={invite} loading={busy} disabled={w.mode === "demo" || !email.includes("@")}>יצירת קישור הזמנה</Button>
        </div>
        {link && (
          <div className="mx-5 mb-5 space-y-2 rounded-2xl border border-gain/30 bg-gain/10 p-4 text-sm">
            <p>שלחו את הקישור הזה ל{w.data.owners.find((o) => o.id === owner)?.display_name ?? "בן/בת הזוג"} (למשל בוואטסאפ). בכניסה לקישור יוגדר סיסמה אישית וההצטרפות תושלם. הקישור חד-פעמי — אל תפתחו אותו בעצמכם.</p>
            <div className="flex gap-2"><Input readOnly dir="ltr" value={link} onFocus={(e) => e.currentTarget.select()} className="text-xs" aria-label="קישור הזמנה" /><Button size="sm" variant="secondary" onClick={copy}>העתקה</Button></div>
            <p className="text-xs text-fg-3">קישור הכניסה תקף לשעה אחת (ההזמנה עצמה ל-7 ימים). אם פג — פשוט צרו קישור חדש.</p>
          </div>
        )}
        {w.mode === "demo" && <p className="px-5 pb-4 text-xs text-gold">לא זמין במצב הדגמה.</p>}
      </Card>
      <Card>
        <CardHeader title="אבטחה" icon={<ShieldCheck className="h-4 w-4" />} />
        <ul className="space-y-2.5 p-5 text-sm text-fg-2">
          {["הרשאות נאכפות במסד הנתונים (Row Level Security) — לא רק בממשק", "גישה לנתונים של משק בית אחר חסומה גם בשינוי מזהה בכתובת", "מפתחות סודיים (Twelve Data, Service Role) נשמרים בשרת בלבד", "עדכוני שווי לעולם אינם נדרסים — תיקונים נשמרים כרשומה חדשה", "פעולות רגישות נרשמות ביומן פעולות", "המערכת אינה שומרת סיסמאות בנק או פרטי גישה לחשבונות", "תקשורת HTTPS בלבד, כותרות אבטחה (HSTS, CSP-frame)"].map((x) => (
            <li key={x} className="flex items-start gap-2"><CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-gain" />{x}</li>
          ))}
        </ul>
      </Card>
    </>
  );
}

function Audit() {
  const w = useWealth();
  const rows = [...w.data.audit].sort((a, b) => b.at.localeCompare(a.at)).slice(0, 200);
  return (
    <Card>
      <CardHeader title="יומן פעולות" subtitle={w.mode === "demo" ? "במצב הדגמה היומן מכיל רשומות לדוגמה" : "200 הפעולות האחרונות — נרשם אוטומטית במסד הנתונים"} icon={<ScrollText className="h-4 w-4" />} />
      <Table className="mt-2">
        <thead><tr><th>זמן</th><th>פעולה</th><th>ישות</th><th>תיאור</th></tr></thead>
        <tbody>{rows.map((r) => <tr key={r.id}><td className="num whitespace-nowrap text-xs">{fmtDateTime(r.at)}</td><td><Badge tone={r.action.includes("delete") ? "loss" : r.action.includes("insert") ? "gain" : "neutral"}>{r.action}</Badge></td><td className="text-xs" dir="ltr">{r.entity}</td><td className="text-xs text-fg-3">{r.summary}</td></tr>)}</tbody>
      </Table>
      {!rows.length && <p className="p-8 text-center text-sm text-fg-3">אין רשומות</p>}
    </Card>
  );
}
