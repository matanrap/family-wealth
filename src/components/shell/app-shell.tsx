"use client";
import * as React from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { AnimatePresence, motion } from "motion/react";
import { Bell, Plus, RefreshCcw, Sun, Moon, Menu, X, LogOut, FlaskConical, ChevronDown, CalendarDays, Users, User } from "lucide-react";
import * as DM from "@radix-ui/react-dropdown-menu";
import { NAV, MOBILE_NAV } from "./nav";
import { Logo, MountainArt } from "./logo";
import { MarketTicker } from "./ticker";
import { useWealth, type WealthState } from "@/components/providers/store";
import { useTheme, useMotion } from "@/components/providers/motion";
import { cn, fmtDateTime } from "@/lib/utils/format";
import { PERIOD_LABELS, type PeriodKey } from "@/lib/utils/dates";
import { Button, Input } from "@/components/ui/primitives";
import { QuickUpdateDialog } from "@/components/features/quick-update";
import { AccountDialog } from "@/components/features/account-dialog";
import { Confetti } from "@/components/features/confetti";
import { InsightList } from "@/components/features/insights";
import { supabaseBrowser } from "@/lib/supabase/client";

export function AppShell({ children, uiRef }: { children: React.ReactNode; uiRef: React.RefObject<WealthState["ui"]> }) {
  const w = useWealth();
  const path = usePathname();
  const router = useRouter();
  const { reduced } = useMotion();
  const [quick, setQuick] = React.useState(false);
  const [addAsset, setAddAsset] = React.useState<{ open: boolean; category?: string }>({ open: false });
  const [confetti, setConfetti] = React.useState(0);
  const [mobileMenu, setMobileMenu] = React.useState(false);

  React.useEffect(() => {
    Object.assign(uiRef.current, {
      openQuickUpdate: () => setQuick(true),
      openAddAsset: (category?: string) => setAddAsset({ open: true, category }),
      celebrate: () => setConfetti((c) => c + 1),
    });
  }, [uiRef]);
  React.useEffect(() => setMobileMenu(false), [path]);

  // keyboard shortcuts: U = quick update, N = new asset
  React.useEffect(() => {
    const on = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLSelectElement || e.metaKey || e.ctrlKey) return;
      if (e.key === "u" || e.key === "ו") { e.preventDefault(); setQuick(true); }
      if (e.key === "n" || e.key === "מ") { e.preventDefault(); setAddAsset({ open: true }); }
    };
    window.addEventListener("keydown", on);
    return () => window.removeEventListener("keydown", on);
  }, []);

  const exitDemo = () => { document.cookie = "fw_demo=; path=/; max-age=0"; router.replace("/login"); };
  const signOut = async () => { await supabaseBrowser().auth.signOut(); router.replace("/login"); };

  return (
    <div className="min-h-screen">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:right-4 focus:top-4 focus:z-[100] focus:rounded-xl focus:bg-primary focus:px-4 focus:py-2 focus:text-white">דלג לתוכן</a>
      {/* Sidebar (desktop) */}
      <aside className="fixed inset-y-0 right-0 z-30 hidden w-[264px] flex-col overflow-hidden border-l border-line bg-surface lg:flex no-print">
        <Link href="/" className="flex items-center gap-3 px-6 pb-6 pt-7">
          <Logo size={38} />
          <div>
            <div className="bg-gradient-to-l from-gold-2 to-gold bg-clip-text text-[15px] font-bold tracking-[0.18em] text-transparent">FAMILY WEALTH</div>
            <div className="text-[11px] text-fg-3">ניהול ההון המשפחתי</div>
          </div>
        </Link>
        <nav className="relative z-10 flex-1 space-y-6 overflow-y-auto px-3 pb-24 scrollbar-thin" aria-label="ניווט ראשי">
          {(["main", "plan", "system"] as const).map((g) => (
            <div key={g}>
              <div className="mb-2 px-3 text-[10px] font-semibold uppercase tracking-widest text-fg-3">{g === "main" ? "הון ונכסים" : g === "plan" ? "תכנון ואנליטיקה" : "מערכת"}</div>
              <ul className="space-y-0.5">
                {NAV.filter((n) => n.group === g).map((n) => {
                  const active = n.href === "/" ? path === "/" : path.startsWith(n.href);
                  return (
                    <li key={n.href}>
                      <Link href={n.href} aria-current={active ? "page" : undefined}
                        className={cn("group relative flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm transition-all duration-200", active ? "bg-gradient-to-l from-gold/15 to-transparent font-semibold text-fg" : "text-fg-2 hover:bg-surface-2 hover:text-fg")}>
                        {active && <motion.span layoutId="nav-active" className="absolute inset-y-1.5 right-0 w-1 rounded-full bg-gold" transition={{ type: "spring", stiffness: 500, damping: 40 }} />}
                        <n.icon className={cn("h-[18px] w-[18px] transition-colors", active ? "text-gold" : "text-fg-3 group-hover:text-fg-2")} />
                        {n.label}
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </nav>
        <MountainArt className="pointer-events-none absolute inset-x-0 bottom-0 h-36 w-full" />
        <div className="relative m-3 rounded-2xl border border-line bg-surface-2/80 p-3">
          {w.mode === "demo" ? (
            <button onClick={exitDemo} className="flex w-full items-center gap-2 text-sm text-gold"><FlaskConical className="h-4 w-4" /> יציאה ממצב הדגמה</button>
          ) : (
            <button onClick={signOut} className="flex w-full items-center gap-2 text-sm text-fg-2 hover:text-fg"><LogOut className="h-4 w-4" /> התנתקות</button>
          )}
        </div>
      </aside>

      <div className="lg:pr-[264px]">
        {w.mode === "demo" && (
          <div className="no-print flex items-center justify-center gap-2 bg-gradient-to-l from-gold/20 via-gold/10 to-gold/20 px-4 py-1.5 text-center text-xs text-gold">
            <FlaskConical className="h-3.5 w-3.5" /> מצב הדגמה — כל הסכומים פיקטיביים ונשמרים בדפדפן זה בלבד. הנתונים האמיתיים שלכם אינם מושפעים.
            <button onClick={exitDemo} className="mr-2 underline underline-offset-2">יציאה</button>
          </div>
        )}
        <Topbar onQuick={() => setQuick(true)} onAdd={() => setAddAsset({ open: true })} onMenu={() => setMobileMenu(true)} />
        <MarketTicker />
        <main id="main" className="mx-auto max-w-[1500px] px-4 pb-28 pt-6 sm:px-6 lg:px-8 lg:pb-12">
          <motion.div key={path} initial={reduced ? false : { opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.32, ease: [0.22, 1, 0.36, 1] }} style={{ willChange: "transform, opacity" }}>
            {children}
          </motion.div>
        </main>
      </div>

      {/* Mobile bottom navigation */}
      <nav className="fixed inset-x-0 bottom-0 z-40 border-t border-line glass pb-[env(safe-area-inset-bottom)] lg:hidden no-print" aria-label="ניווט מובייל">
        <div className="mx-auto grid max-w-lg grid-cols-5 items-end px-2 py-1.5">
          {MOBILE_NAV.slice(0, 2).map((h) => <MobileTab key={h} href={h} active={h === "/" ? path === "/" : path.startsWith(h)} />)}
          <button onClick={() => setQuick(true)} className="mx-auto -mt-6 flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-primary to-indigo-500 text-white shadow-[0_10px_30px_-8px_var(--primary)]" aria-label="עדכון יתרות">
            <RefreshCcw className="h-6 w-6" />
          </button>
          {MOBILE_NAV.slice(2).map((h) => <MobileTab key={h} href={h} active={path.startsWith(h)} />)}
        </div>
      </nav>

      {/* Mobile full menu */}
      <AnimatePresence>
        {mobileMenu && (
          <motion.div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm lg:hidden" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setMobileMenu(false)}>
            <motion.div className="absolute inset-y-0 right-0 w-[82%] max-w-xs overflow-y-auto bg-surface p-4" initial={{ x: "100%" }} animate={{ x: 0 }} exit={{ x: "100%" }} transition={{ type: "spring", damping: 32, stiffness: 320 }} onClick={(e) => e.stopPropagation()}>
              <div className="mb-4 flex items-center justify-between"><div className="flex items-center gap-2"><Logo size={30} /><span className="font-bold tracking-widest">FAMILY WEALTH</span></div><button onClick={() => setMobileMenu(false)} aria-label="סגירה"><X className="h-5 w-5" /></button></div>
              <ul className="space-y-1">
                {NAV.map((n) => (
                  <li key={n.href}><Link href={n.href} className={cn("flex items-center gap-3 rounded-xl px-3 py-3 text-sm", (n.href === "/" ? path === "/" : path.startsWith(n.href)) ? "bg-primary-soft text-fg font-semibold" : "text-fg-2")}><n.icon className="h-5 w-5" />{n.label}</Link></li>
                ))}
              </ul>
              <div className="mt-4 border-t border-line pt-4">
                {w.mode === "demo" ? <button onClick={exitDemo} className="flex items-center gap-2 text-sm text-gold"><FlaskConical className="h-4 w-4" />יציאה ממצב הדגמה</button>
                  : <button onClick={signOut} className="flex items-center gap-2 text-sm text-fg-2"><LogOut className="h-4 w-4" />התנתקות</button>}
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      <QuickUpdateDialog open={quick} onOpenChange={setQuick} />
      <AccountDialog open={addAsset.open} onOpenChange={(o) => setAddAsset({ open: o })} initialCategory={addAsset.category} />
      <Confetti trigger={confetti} />
    </div>
  );
}

function MobileTab({ href, active }: { href: string; active: boolean }) {
  const n = NAV.find((x) => x.href === href)!;
  return (
    <Link href={href} className={cn("flex flex-col items-center gap-0.5 rounded-xl py-1.5 text-[10px] transition", active ? "text-primary" : "text-fg-3")}>
      <n.icon className="h-5 w-5" />{n.short}
    </Link>
  );
}

function Topbar({ onQuick, onAdd, onMenu }: { onQuick: () => void; onAdd: () => void; onMenu: () => void }) {
  const w = useWealth();
  const { theme, toggle } = useTheme();
  const views = [{ id: "household", label: "משק הבית", icon: Users }, ...w.data.owners.map((o) => ({ id: o.id, label: o.display_name, icon: User }))];
  const current = views.find((v) => v.id === w.view) ?? views[0];
  // Unread = important insights not yet seen this month on this device. Opening the bell marks them all seen.
  const seenKey = `fw_seen_insights_${w.data.household.id}`;
  const month = w.today.slice(0, 7);
  const important = w.insights.filter((i) => i.level === "warning" || i.level === "critical" || i.level === "milestone");
  const [seen, setSeen] = React.useState<string[]>([]);
  React.useEffect(() => { try { setSeen(JSON.parse(localStorage.getItem(seenKey) ?? "[]")); } catch { setSeen([]); } }, [seenKey]);
  const keyOf = (id: string) => `${month}:${id}`;
  const unread = important.filter((i) => !seen.includes(keyOf(i.id))).length;
  const markSeen = () => {
    const next = [...new Set([...seen.filter((k) => k.startsWith(`${month}:`)), ...w.insights.map((i) => keyOf(i.id))])];
    setSeen(next);
    try { localStorage.setItem(seenKey, JSON.stringify(next)); } catch { /* storage blocked: badge resets for this session only */ }
  };
  return (
    <header className="sticky top-0 z-30 border-b border-line glass no-print">
      <div className="mx-auto flex h-16 max-w-[1500px] items-center gap-2 px-4 sm:px-6 lg:px-8">
        <button className="rounded-xl p-2 text-fg-2 hover:bg-surface-2 lg:hidden" onClick={onMenu} aria-label="תפריט"><Menu className="h-5 w-5" /></button>
        <div className="flex items-center gap-2 lg:hidden"><Logo size={28} /></div>

        {/* owner view */}
        <DM.Root dir="rtl">
          <DM.Trigger asChild>
            <button className="flex h-10 items-center gap-2 rounded-xl border border-line bg-surface-2 px-3 text-sm text-fg hover:border-line-strong">
              <current.icon className="h-4 w-4 text-primary" /><span className="hidden sm:inline">{current.label}</span><ChevronDown className="h-3.5 w-3.5 text-fg-3" />
            </button>
          </DM.Trigger>
          <DM.Portal>
            <DM.Content align="start" sideOffset={6} className="z-50 min-w-44 rounded-2xl border border-line bg-surface p-1.5 shadow-pop animate-[rise_.18s_ease]">
              {views.map((v) => (
                <DM.Item key={v.id} onSelect={() => w.setView(v.id)} className={cn("flex cursor-pointer items-center gap-2 rounded-xl px-3 py-2 text-sm outline-none data-[highlighted]:bg-surface-2", w.view === v.id ? "text-primary font-semibold" : "text-fg-2")}>
                  <v.icon className="h-4 w-4" />{v.label}
                </DM.Item>
              ))}
            </DM.Content>
          </DM.Portal>
        </DM.Root>

        {/* period */}
        <DM.Root dir="rtl">
          <DM.Trigger asChild>
            <button className="hidden h-10 items-center gap-2 rounded-xl border border-line bg-surface-2 px-3 text-sm text-fg hover:border-line-strong md:flex">
              <CalendarDays className="h-4 w-4 text-fg-3" />{PERIOD_LABELS[w.period]}<ChevronDown className="h-3.5 w-3.5 text-fg-3" />
            </button>
          </DM.Trigger>
          <DM.Portal>
            <DM.Content align="start" sideOffset={6} className="z-50 w-60 rounded-2xl border border-line bg-surface p-1.5 shadow-pop animate-[rise_.18s_ease]">
              <div className="grid grid-cols-2 gap-1">
                {(Object.keys(PERIOD_LABELS) as PeriodKey[]).filter((p) => p !== "CUSTOM").map((p) => (
                  <DM.Item key={p} onSelect={() => w.setPeriod(p)} className={cn("cursor-pointer rounded-xl px-3 py-2 text-sm outline-none data-[highlighted]:bg-surface-2", w.period === p ? "bg-primary-soft text-primary font-semibold" : "text-fg-2")}>{PERIOD_LABELS[p]}</DM.Item>
                ))}
              </div>
              <div className="mt-1.5 border-t border-line p-2">
                <div className="mb-1.5 text-xs text-fg-3">טווח מותאם</div>
                <div className="flex gap-1.5" onKeyDown={(e) => e.stopPropagation()}>
                  <Input type="date" className="h-8 text-xs" value={w.custom.from} onChange={(e) => { w.setCustom({ ...w.custom, from: e.target.value }); w.setPeriod("CUSTOM"); }} aria-label="מתאריך" />
                  <Input type="date" className="h-8 text-xs" value={w.custom.to} onChange={(e) => { w.setCustom({ ...w.custom, to: e.target.value }); w.setPeriod("CUSTOM"); }} aria-label="עד תאריך" />
                </div>
              </div>
            </DM.Content>
          </DM.Portal>
        </DM.Root>

        <div className="hidden text-[11px] text-fg-3 xl:block">עודכן לאחרונה: <span className="num">{fmtDateTime(w.lastUpdated)}</span></div>

        <div className="mr-auto flex items-center gap-1.5">
          <Button size="md" onClick={onQuick} className="hidden sm:inline-flex" title="קיצור: U"><RefreshCcw className="h-4 w-4" />עדכון יתרות</Button>
          <Button size="md" variant="secondary" onClick={onAdd} className="hidden md:inline-flex" title="קיצור: N"><Plus className="h-4 w-4" />הוספת נכס</Button>
          <Button size="icon" variant="ghost" onClick={onAdd} className="md:hidden" aria-label="הוספת נכס"><Plus className="h-5 w-5" /></Button>

          <DM.Root dir="rtl" onOpenChange={(o) => { if (o) markSeen(); }}>
            <DM.Trigger asChild>
              <button className="relative rounded-xl p-2.5 text-fg-2 hover:bg-surface-2 hover:text-fg" aria-label={`מרכז התראות, ${unread} חדשות`}>
                <Bell className="h-5 w-5" />
                {unread > 0 && <span data-testid="bell-badge" className="absolute left-1.5 top-1.5 flex h-4 min-w-4 animate-[pop_.35s_ease_both] items-center justify-center rounded-full bg-loss px-1 text-[10px] font-bold text-white">{unread}</span>}
              </button>
            </DM.Trigger>
            <DM.Portal>
              <DM.Content align="end" sideOffset={8} className="z-50 w-[min(92vw,400px)] rounded-2xl border border-line bg-surface shadow-pop animate-[rise_.18s_ease]">
                <div className="flex items-center justify-between border-b border-line px-4 py-3"><span className="font-semibold">תובנות והתראות</span><Link href="/settings?tab=alerts" className="text-xs text-primary">הגדרת ספים</Link></div>
                <div className="max-h-[60vh] overflow-y-auto p-2 scrollbar-thin"><InsightList items={w.insights} compact /></div>
              </DM.Content>
            </DM.Portal>
          </DM.Root>

          <button onClick={toggle} className="rounded-xl p-2.5 text-fg-2 transition hover:bg-surface-2 hover:text-fg" aria-label={theme === "dark" ? "מעבר למצב בהיר" : "מעבר למצב כהה"}>
            <AnimatePresence mode="wait" initial={false}>
              <motion.span key={theme} initial={{ rotate: -90, opacity: 0 }} animate={{ rotate: 0, opacity: 1 }} exit={{ rotate: 90, opacity: 0 }} transition={{ duration: 0.2 }} className="block">
                {theme === "dark" ? <Sun className="h-5 w-5" /> : <Moon className="h-5 w-5" />}
              </motion.span>
            </AnimatePresence>
          </button>
        </div>
      </div>
    </header>
  );
}
