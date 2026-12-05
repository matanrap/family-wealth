"use client";
import * as React from "react";
import { motion } from "motion/react";
import { Target, Plus, Pencil, Trophy, CalendarClock, AlertTriangle, Check, Trash2 } from "lucide-react";
import { useWealth } from "@/components/providers/store";
import { Card, PageHeader, Button, Badge, Field, Input, Select, EmptyState, Textarea } from "@/components/ui/primitives";
import { Modal, Confirm } from "@/components/ui/dialog";
import { Money } from "@/components/ui/money";
import { Icon, GOAL_ICONS } from "@/components/ui/icon";
import { goalProgress, allocationErrors } from "@/lib/finance/goals";
import { fmtDate, fmtMoney, fmtPct, parseAmount, uid, cn } from "@/lib/utils/format";
import type { Goal, GoalAllocation } from "@/lib/domain/types";

const COLORS = ["#3B82F6", "#10B981", "#F59E0B", "#EC4899", "#A78BFA", "#06B6D4", "#FB923C", "#84CC16"];
const KIND_LABEL: Record<Goal["kind"], string> = { reserved: "כסף מיועד מחשבונות", net_worth: "יעד שווי נקי", liquid_net_worth: "יעד הון נזיל" };

/** Ring that fills up to the goal's progress. */
function Ring({ value, color, size = 108 }: { value: number; color: string; size?: number }) {
  const r = size / 2 - 8, c = 2 * Math.PI * r;
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90" aria-hidden>
      <circle cx={size / 2} cy={size / 2} r={r} stroke="var(--surface-3)" strokeWidth={9} fill="none" />
      <motion.circle cx={size / 2} cy={size / 2} r={r} stroke={color} strokeWidth={9} fill="none" strokeLinecap="round" strokeDasharray={c}
        initial={{ strokeDashoffset: c }} animate={{ strokeDashoffset: c * (1 - value) }} transition={{ duration: 1.4, ease: [0.2, 0.8, 0.2, 1] }} />
    </svg>
  );
}

/** Decorative scene per goal: a path climbing hills toward a flag; the flag lights up as progress grows. */
function GoalArt({ color, reached }: { color: string; reached: number }) {
  const r = Math.max(0, Math.min(1, reached));
  return (
    <svg aria-hidden viewBox="0 0 220 120" className="pointer-events-none absolute -left-4 -top-2 h-28 w-52 opacity-60">
      <defs>
        <radialGradient id={`ga-${color.slice(1)}`} cx="30%" cy="20%" r="80%"><stop offset="0" stopColor={color} stopOpacity=".35" /><stop offset="1" stopColor={color} stopOpacity="0" /></radialGradient>
      </defs>
      <rect width="220" height="120" fill={`url(#ga-${color.slice(1)})`} />
      <path d="M0 110 L40 70 L70 90 L110 40 L150 80 L180 60 L220 95 V120 H0 Z" fill={color} fillOpacity=".12" />
      <path d="M0 118 C 50 100, 80 112, 120 92 S 190 70, 220 84 V120 H0 Z" fill={color} fillOpacity=".18" />
      <path d="M20 112 C 60 100, 80 96, 110 78 S 140 52, 110 40" fill="none" stroke={color} strokeOpacity=".5" strokeWidth="1.5" strokeDasharray="3 4" />
      <line x1="110" y1="40" x2="110" y2="18" stroke={color} strokeWidth="1.5" />
      <path d="M110 18 L128 23 L110 28 Z" fill={color} fillOpacity={0.25 + r * 0.75} />
    </svg>
  );
}

export default function GoalsPage() {
  const w = useWealth();
  const { live, kpis, today } = w;
  const [edit, setEdit] = React.useState<Goal | "new" | null>(null);
  const [del, setDel] = React.useState<Goal | null>(null);
  const progress = live.goals.map((g) => goalProgress(g, live, kpis.nw, today)).sort((a, b) => Number(a.goal.status === "achieved") - Number(b.goal.status === "achieved") || a.goal.priority - b.goal.priority);
  const over = allocationErrors(live.goal_allocations, live.goals);
  const celebrated = React.useRef(new Set<string>());

  React.useEffect(() => {
    for (const p of progress) {
      if (p.progress >= 1 && p.goal.status === "active" && !celebrated.current.has(p.goal.id)) {
        celebrated.current.add(p.goal.id);
        w.ui.celebrate(true);
        w.actions.upsert("goals", [{ ...p.goal, status: "achieved", achieved_at: today }], `🎉 היעד "${p.goal.name}" הושג!`);
      }
    }
  }, [progress, today, w.ui, w.actions]);

  return (
    <div className="space-y-5">
      <PageHeader title="יעדים פיננסיים" subtitle="קרן חירום, דירה, חופשה, שווי נקי ועוד" icon={<Target className="h-5 w-5" />} actions={<Button onClick={() => setEdit("new")}><Plus className="h-4 w-4" />יעד חדש</Button>} />
      {over.size > 0 && (
        <div className="flex items-center gap-2 rounded-2xl border border-loss/30 bg-loss/10 px-4 py-3 text-sm"><AlertTriangle className="h-4 w-4 text-loss" />הקצאה כפולה: {[...over.entries()].map(([id, pct]) => `${live.accounts.find((a) => a.id === id)?.name} (${pct}%)`).join(", ")} — חשבון לא יכול להיות מיועד ליותר מ-100%.</div>
      )}
      {!progress.length && <Card><EmptyState icon={<Target className="h-6 w-6" />} title="עוד אין יעדים" body="הגדירו יעד ראשון — למשל קרן חירום של 6 חודשי הוצאות." action={<Button onClick={() => setEdit("new")}>יעד חדש</Button>} /></Card>}
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {progress.map((p, i) => {
          const g = p.goal;
          const allocs = live.goal_allocations.filter((a) => a.goal_id === g.id);
          return (
            <motion.div key={g.id} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.05 }} className={cn("card relative overflow-hidden p-5", g.status === "achieved" && "ring-1 ring-gain/40")}>
              <GoalArt color={g.color} reached={p.progress} />
              <div className="relative flex items-start gap-4">
                <div className="relative shrink-0">
                  <Ring value={p.progress} color={g.color} />
                  <div className="absolute inset-0 flex flex-col items-center justify-center"><Icon name={g.icon} className="h-5 w-5" /><span className="num mt-0.5 text-sm font-bold">{fmtPct(p.progress * 100, { digits: 0 })}</span></div>
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-start justify-between gap-2">
                    <div><div className="font-semibold">{g.name}</div><div className="text-[11px] text-fg-3">{KIND_LABEL[g.kind]}</div></div>
                    {g.status === "achieved" ? <Badge tone="gain"><Trophy className="h-3 w-3" />הושג</Badge> : g.status === "paused" ? <Badge>מושהה</Badge> : p.onTrack === null ? null : <Badge tone={p.onTrack ? "gain" : "gold"}>{p.onTrack ? "בקצב" : "מתחת לקצב"}</Badge>}
                  </div>
                  <div className="mt-3 text-xl font-bold"><Money value={p.saved} /></div>
                  <div className="num text-xs text-fg-3">מתוך {fmtMoney(g.target_amount)} · נותרו {fmtMoney(p.remaining)}</div>
                </div>
              </div>
              <div className="relative mt-4 flex gap-1.5">
                {p.milestones.map((m) => <div key={m.pct} className={cn("h-1.5 flex-1 rounded-full transition-colors duration-700", m.reached ? "" : "bg-surface-3")} style={m.reached ? { background: g.color } : undefined} title={`${m.pct * 100}%`} />)}
              </div>
              <div className="relative mt-4 grid grid-cols-2 gap-2 text-[11px]">
                <div className="rounded-xl bg-surface-2/60 p-2.5"><div className="text-fg-3">תאריך יעד</div><div className="num mt-0.5 font-medium">{g.target_date ? fmtDate(g.target_date) : "—"}</div>{p.monthsLeft !== null && <div className="text-fg-3">{p.monthsLeft} חודשים</div>}</div>
                <div className="rounded-xl bg-surface-2/60 p-2.5"><div className="text-fg-3">נדרש בחודש</div><div className="num mt-0.5 font-medium">{p.requiredMonthly === null ? "—" : fmtMoney(p.requiredMonthly)}</div><div className="text-fg-3">מתוכנן: <span className="num">{g.monthly_plan ? fmtMoney(g.monthly_plan) : "—"}</span></div></div>
              </div>
              {p.expectedMonths !== null && g.status !== "achieved" && <div className="relative mt-2 flex items-center gap-1.5 text-[11px] text-fg-3"><CalendarClock className="h-3.5 w-3.5" />בקצב הנוכחי: בעוד כ-{p.expectedMonths} חודשים (הנחת תשואה 4%)</div>}
              {g.kind === "reserved" && allocs.length > 0 && (
                <div className="relative mt-3 flex flex-wrap gap-1.5">{allocs.map((a) => <Badge key={a.id} tone={over.has(a.account_id) ? "loss" : "neutral"}>{live.accounts.find((x) => x.id === a.account_id)?.name} · {a.pct}%</Badge>)}</div>
              )}
              <div className="relative mt-4 flex gap-2">
                <Button size="sm" variant="secondary" onClick={() => setEdit(g)}><Pencil className="h-3.5 w-3.5" />עריכה</Button>
                <Button size="sm" variant="ghost" onClick={() => setDel(g)} aria-label="מחיקה"><Trash2 className="h-3.5 w-3.5" /></Button>
              </div>
            </motion.div>
          );
        })}
      </div>
      {edit && <GoalDialog goal={edit === "new" ? undefined : edit} onClose={() => setEdit(null)} />}
      <Confirm open={!!del} onOpenChange={(o) => !o && setDel(null)} danger title="מחיקת יעד" confirmLabel="מחיקה" body={<>למחוק את היעד &quot;{del?.name}&quot;? הכסף בחשבונות לא יושפע.</>}
        onConfirm={async () => { if (!del) return; const ids = live.goal_allocations.filter((a) => a.goal_id === del.id).map((a) => a.id); if (ids.length) await w.actions.remove("goal_allocations", ids); await w.actions.remove("goals", [del.id], "היעד נמחק"); }} />
    </div>
  );
}

function GoalDialog({ goal, onClose }: { goal?: Goal; onClose: () => void }) {
  const w = useWealth();
  const { live } = w;
  const [g, setG] = React.useState<Goal>(goal ?? { id: uid(), household_id: live.household.id, name: "", icon: "Target", color: COLORS[live.goals.length % COLORS.length], kind: "reserved", target_amount: 0, target_date: null, monthly_plan: null, priority: live.goals.length + 1, owner_id: null, status: "active", achieved_at: null, notes: null });
  const [allocs, setAllocs] = React.useState<GoalAllocation[]>(live.goal_allocations.filter((a) => a.goal_id === g.id));
  const others = live.goal_allocations.filter((a) => a.goal_id !== g.id && live.goals.find((x) => x.id === a.goal_id)?.kind === "reserved" && live.goals.find((x) => x.id === a.goal_id)?.status !== "achieved");
  const usedElsewhere = (acc: string) => others.filter((a) => a.account_id === acc).reduce((s, a) => s + a.pct, 0);
  const invalid = g.kind === "reserved" && allocs.some((a) => a.pct + usedElsewhere(a.account_id) > 100);
  const set = (p: Partial<Goal>) => setG({ ...g, ...p });
  const save = async () => {
    if (!g.name.trim() || g.target_amount <= 0 || invalid) return;
    const ok = await w.actions.upsert("goals", [g], goal ? "היעד עודכן" : "היעד נוסף");
    if (!ok) return;
    const removed = live.goal_allocations.filter((a) => a.goal_id === g.id && !allocs.some((x) => x.id === a.id)).map((a) => a.id);
    if (removed.length) await w.actions.remove("goal_allocations", removed);
    if (g.kind === "reserved" && allocs.length) await w.actions.upsert("goal_allocations", allocs.filter((a) => a.pct > 0));
    onClose();
  };
  const accounts = live.accounts.filter((a) => a.status === "active");
  return (
    <Modal open onOpenChange={(o) => !o && onClose()} title={goal ? "עריכת יעד" : "יעד חדש"} size="lg" icon={<Target className="h-5 w-5" />}
      footer={<><Button variant="ghost" onClick={onClose}>ביטול</Button><Button onClick={save} disabled={!g.name.trim() || g.target_amount <= 0 || invalid}><Check className="h-4 w-4" />שמירה</Button></>}>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="שם היעד"><Input value={g.name} onChange={(e) => set({ name: e.target.value })} placeholder="למשל: קרן חירום" /></Field>
        <Field label="סוג"><Select value={g.kind} onChange={(e) => set({ kind: e.target.value as Goal["kind"] })}>{Object.entries(KIND_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
        <Field label="סכום יעד ₪"><Input inputMode="decimal" dir="ltr" className="num" value={g.target_amount || ""} onChange={(e) => set({ target_amount: parseAmount(e.target.value) ?? 0 })} /></Field>
        <Field label="תאריך יעד"><Input type="date" dir="ltr" value={g.target_date ?? ""} onChange={(e) => set({ target_date: e.target.value || null })} /></Field>
        <Field label="הפקדה חודשית מתוכננת"><Input inputMode="decimal" dir="ltr" className="num" value={g.monthly_plan ?? ""} onChange={(e) => set({ monthly_plan: parseAmount(e.target.value) })} /></Field>
        <Field label="סטטוס"><Select value={g.status} onChange={(e) => set({ status: e.target.value as Goal["status"] })}><option value="active">פעיל</option><option value="paused">מושהה</option><option value="achieved">הושג</option></Select></Field>
      </div>
      <div className="mt-4 flex flex-wrap gap-2">{GOAL_ICONS.map((ic) => <button key={ic} onClick={() => set({ icon: ic })} aria-label={ic} className={cn("flex h-9 w-9 items-center justify-center rounded-xl border", g.icon === ic ? "border-primary bg-primary-soft text-primary" : "border-line text-fg-3 hover:bg-surface-2")}><Icon name={ic} className="h-4 w-4" /></button>)}</div>
      <div className="mt-3 flex gap-2">{COLORS.map((c) => <button key={c} onClick={() => set({ color: c })} aria-label={c} className={cn("h-7 w-7 rounded-full ring-offset-2 ring-offset-[var(--surface)]", g.color === c && "ring-2 ring-white")} style={{ background: c }} />)}</div>
      {g.kind === "reserved" && (
        <div className="mt-5 space-y-2">
          <div className="text-sm font-medium">חשבונות מיועדים</div>
          <p className="text-xs text-fg-3">אחוז מהשווי הנוכחי של החשבון שמיועד ליעד. חשבון לא יוקצה ביותר מ-100% בין כל היעדים.</p>
          {accounts.map((a) => {
            const al = allocs.find((x) => x.account_id === a.id);
            const used = usedElsewhere(a.id);
            const bad = al && al.pct + used > 100;
            return (
              <div key={a.id} className="flex items-center gap-3 rounded-xl border border-line px-3 py-2">
                <span className="flex-1 truncate text-sm">{a.name}</span>
                {used > 0 && <span className="text-[11px] text-fg-3">מוקצה ליעדים אחרים: {used}%</span>}
                <Input aria-label={`אחוז מ${a.name}`} inputMode="decimal" dir="ltr" className={cn("num h-8 w-20", bad && "border-loss")} value={al?.pct ?? ""} placeholder="0"
                  onChange={(e) => { const pct = parseAmount(e.target.value) ?? 0; setAllocs((xs) => al ? xs.map((x) => (x.id === al.id ? { ...x, pct } : x)) : [...xs, { id: uid(), household_id: live.household.id, goal_id: g.id, account_id: a.id, pct }]); }} />
                <span className="text-xs text-fg-3">%</span>
              </div>
            );
          })}
          {invalid && <p className="text-xs text-loss">יש חשבון שהוקצה ביותר מ-100%.</p>}
        </div>
      )}
      <Field label="הערות" className="mt-4"><Textarea rows={2} value={g.notes ?? ""} onChange={(e) => set({ notes: e.target.value || null })} /></Field>
    </Modal>
  );
}
