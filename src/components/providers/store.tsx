"use client";
import * as React from "react";
import { toast } from "sonner";
import type { CashBalance, HouseholdData, Holding, LiabilityBalance, OwnerView, Settings, Transaction, ValuationSnapshot } from "@/lib/domain/types";
import type { Collection, MarketSnapshot, Repository } from "@/lib/data/repository";
import { TABLES } from "@/lib/data/repository";
import { buildIndex, withLiveSnapshots, type SnapshotIndex } from "@/lib/finance/valuation";
import { computeKpis, buildInsights, type Insight, type Kpis } from "@/lib/finance/analytics";
import { earliestDataDate } from "@/lib/finance/networth";
import { periodRange, todayIL, type PeriodKey } from "@/lib/utils/dates";
import { planAutomation, planSize } from "@/lib/finance/automation";

export interface WealthState {
  repo: Repository;
  mode: "demo" | "cloud";
  data: HouseholdData;
  /** data + computed live snapshots for advanced portfolios (what every screen reads) */
  live: HouseholdData;
  index: SnapshotIndex;
  today: string;
  view: OwnerView;
  setView: (v: OwnerView) => void;
  period: PeriodKey;
  setPeriod: (p: PeriodKey) => void;
  custom: { from: string; to: string };
  setCustom: (c: { from: string; to: string }) => void;
  range: { from: string; to: string };
  kpis: Kpis;
  insights: Insight[];
  market: MarketSnapshot;
  boiRate: number | null;
  lastUpdated: string | null;
  actions: {
    upsert: <K extends Collection>(c: K, rows: HouseholdData[K], msg?: string) => Promise<boolean>;
    remove: (c: Collection, ids: string[], msg?: string) => Promise<boolean>;
    saveBatch: (s: ValuationSnapshot[], t: Transaction[], l: LiabilityBalance[]) => Promise<boolean>;
    deleteSnapshot: (id: string) => Promise<boolean>;
    applyTx: (tx: Transaction, holdings: Holding[], cash: CashBalance[]) => Promise<boolean>;
    saveSettings: (s: Settings) => Promise<boolean>;
    /** New/edited account plus its opening value, applied to the screen in ONE update (no empty-card flash). */
    saveAccount: (a: HouseholdData["accounts"][number], initial: ValuationSnapshot | null, msg?: string) => Promise<boolean>;
    reload: () => Promise<void>;
    reloadMarket: () => Promise<void>;
    restore: (d: HouseholdData) => Promise<boolean>;
  };
  ui: {
    openQuickUpdate: () => void;
    openAddAsset: (category?: string) => void;
    celebrate: (big?: boolean) => void;
  };
}

const Ctx = React.createContext<WealthState | null>(null);

export function useWealth(): WealthState {
  const v = React.useContext(Ctx);
  if (!v) throw new Error("useWealth outside provider");
  return v;
}

function replaceRows<T extends Record<string, unknown>>(list: T[], rows: T[], pk: string): T[] {
  const map = new Map(list.map((r) => [r[pk], r]));
  for (const r of rows) map.set(r[pk], r);
  return [...map.values()];
}

export function WealthProvider({ repo, initial, initialMarket, children, ui }: { repo: Repository; initial: HouseholdData; initialMarket: MarketSnapshot; children: React.ReactNode; ui: WealthState["ui"] }) {
  const [data, setData] = React.useState(initial);
  const [market, setMarket] = React.useState(initialMarket);
  const [view, setViewState] = React.useState<OwnerView>("household");
  const [period, setPeriodState] = React.useState<PeriodKey>("1Y");
  const today = React.useMemo(() => todayIL(), []);
  const [custom, setCustom] = React.useState({ from: `${today.slice(0, 4)}-01-01`, to: today });

  React.useEffect(() => {
    const v = sessionStorage.getItem("fw_view"); if (v) setViewState(v);
    const p = sessionStorage.getItem("fw_period") as PeriodKey | null; if (p) setPeriodState(p);
  }, []);
  const setView = (v: OwnerView) => { sessionStorage.setItem("fw_view", v); setViewState(v); };
  const setPeriod = (p: PeriodKey) => { sessionStorage.setItem("fw_period", p); setPeriodState(p); };

  const live = React.useMemo(() => withLiveSnapshots(data, today), [data, today]);
  const index = React.useMemo(() => buildIndex(live), [live]);
  const kpis = React.useMemo(() => computeKpis(live, index, view, today), [live, index, view, today]);
  const boiRate = market.interest?.current ?? (data.interest_rates.length ? data.interest_rates[data.interest_rates.length - 1].rate : null);
  const insights = React.useMemo(() => buildInsights(live, index, kpis, today, boiRate), [live, index, kpis, today, boiRate]);
  const range = React.useMemo(() => periodRange(period, today, earliestDataDate(live), custom), [period, today, live, custom]);
  const lastUpdated = React.useMemo(() => data.snapshots.reduce<string | null>((m, s) => (!m || s.entered_at > m ? s.entered_at : m), null), [data.snapshots]);

  const run = React.useCallback(async (fn: () => Promise<void>, apply: (d: HouseholdData) => HouseholdData, msg?: string) => {
    try {
      await fn();
      setData((d) => apply(d));
      if (msg) toast.success(msg);
      return true;
    } catch (e) {
      toast.error("השמירה נכשלה", { description: e instanceof Error ? e.message : String(e) });
      return false;
    }
  }, []);

  const actions: WealthState["actions"] = React.useMemo(() => ({
    upsert: (c, rows, msg) => run(() => repo.upsert(c, rows), (d) => ({ ...d, [c]: replaceRows(d[c] as never, rows as never, TABLES[c].pk) }), msg),
    remove: (c, ids, msg) => run(() => repo.remove(c, ids), (d) => ({ ...d, [c]: (d[c] as unknown as Record<string, unknown>[]).filter((x) => !ids.includes(x[TABLES[c].pk] as string)) }), msg),
    saveBatch: (s, t, l) => run(() => repo.saveValuationBatch(s, t, l), (d) => ({ ...d, snapshots: [...d.snapshots, ...s], transactions: [...d.transactions, ...t], liability_balances: [...d.liability_balances, ...l] })),
    deleteSnapshot: (id) => run(() => repo.deleteSnapshot(id), (d) => ({ ...d, snapshots: d.snapshots.filter((s) => s.id !== id) }), "הרשומה נמחקה"),
    applyTx: (tx, holdings, cash) => run(() => repo.applyPortfolioTransaction(tx, holdings, cash), (d) => ({
      ...d, transactions: [...d.transactions, tx],
      holdings: replaceRows(d.holdings as never, holdings as never, "id") as never,
      cash_balances: [...d.cash_balances.filter((c) => !cash.some((x) => x.portfolio_id === c.portfolio_id && x.currency === c.currency)), ...cash],
    }), "הפעולה נרשמה"),
    saveSettings: (s) => run(() => repo.saveSettings(s), (d) => ({ ...d, settings: s })),
    saveAccount: (a, initial, msg) => run(async () => { await repo.upsert("accounts", [a]); if (initial) await repo.saveValuationBatch([initial], [], []); },
      (d) => ({ ...d, accounts: replaceRows(d.accounts as never, [a] as never, "id") as never, snapshots: initial ? [...d.snapshots, initial] : d.snapshots }), msg),
    reload: async () => { setData(await repo.load()); },
    reloadMarket: async () => { setMarket(await repo.loadMarket()); },
    restore: (nd) => run(() => repo.restore(nd), () => nd, "הגיבוי שוחזר בהצלחה"),
  }), [repo, run]);

  // Demo: the opening doesn't wait for the Bank of Israel; pick up live rates in the background.
  React.useEffect(() => {
    if (repo.mode !== "demo" || market.source !== "demo") return;
    const t = setTimeout(() => { repo.loadMarket().then(setMarket).catch(() => {}); }, 1200);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [repo]);

  // Automatic deposits: salary-based pension contributions + standing orders.
  // Deterministic ids make this idempotent (reloads, two tabs, two partners).
  const autoBusy = React.useRef(false);
  const autoKey = `${data.household.id}|${data.salary_profiles.length}|${data.recurring_rules.length}|${JSON.stringify(data.salary_profiles.map((x) => [x.gross_monthly, x.effective_from]))}|${JSON.stringify(data.recurring_rules.map((r) => [r.active, r.amount, r.start_month, r.end_month, r.day_of_month, r.update_balance]))}|${JSON.stringify(data.pension_details.map((d) => [d.account_id, d.auto_contributions, d.owner_id, d.auto_start_month, d.employee_pct, d.employer_pct, d.severance_pct, d.insured_salary]))}`;
  React.useEffect(() => {
    if (autoBusy.current) return;
    const plan = planAutomation(data, today);
    if (!planSize(plan)) return;
    autoBusy.current = true;
    (async () => {
      try {
        if (plan.contributions.length) await repo.upsert("pension_contributions", plan.contributions);
        if (plan.snapshots.length || plan.transactions.length) await repo.saveValuationBatch(plan.snapshots, plan.transactions, []);
        const n = plan.contributions.length + plan.transactions.length;
        if (n) toast.success(`נרשמו ${n} הפקדות אוטומטיות`, { description: "לפי השכר והוראות הקבע שהוגדרו" });
      } catch {
        // another tab / partner probably recorded the same rows first — reload picks them up
      } finally {
        try { setData(await repo.load()); } catch { /* keep current */ }
        autoBusy.current = false;
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoKey, repo, today]);

  const value: WealthState = { repo, mode: repo.mode, data, live, index, today, view, setView, period, setPeriod, custom, setCustom, range, kpis, insights, market, boiRate, lastUpdated, actions, ui };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

/** Owner name for a view. */
export function viewLabel(data: HouseholdData, view: OwnerView) {
  return view === "household" ? "משק הבית" : data.owners.find((o) => o.id === view)?.display_name ?? "";
}
