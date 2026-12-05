import type { HouseholdData, ISODate, Month, OwnerView } from "@/lib/domain/types";
import { addDays, addMonthToMonth, daysBetween, monthOf, monthsRange } from "@/lib/utils/dates";
import { D, money, ratio } from "./money";
import { netWorthAt, type NetWorthBreakdown } from "./networth";
import { monthlyReconciliation, type MonthReconciliation } from "./monthly";
import { effectiveRate } from "./loans";
import { goalProgress } from "./goals";
import { shareOf, valuePortfolioLive, type SnapshotIndex } from "./valuation";

/** Currency exposure (ILS value per currency) at a date. */
export function currencyExposure(data: HouseholdData, nw: NetWorthBreakdown) {
  const exp: Record<string, { cash: number; invested: number; other: number }> = {};
  const add = (c: string, k: "cash" | "invested" | "other", v: number) => {
    exp[c] ??= { cash: 0, invested: 0, other: 0 };
    exp[c][k] = D(exp[c][k]).plus(v).toNumber();
  };
  for (const l of nw.lines) {
    if (l.attributed === null || l.status === "closed") continue;
    const a = l.account;
    const snap = l.snapshot;
    if (a.category === "portfolio" && snap) {
      if (a.portfolio_mode === "advanced" && snap.source === "computed") {
        const live = valuePortfolioLive(a.id, data, nw.date);
        for (const c of live.cash_breakdown) add(c.currency, "cash", c.ils * l.share);
        for (const p of live.positions) if (p.value_ils !== null) add(p.security?.currency ?? a.currency, "invested", p.value_ils * l.share);
        continue;
      }
      const cashTotal = (snap.cash_breakdown ?? []).reduce((s, c) => s + c.amount * c.fx_rate, 0);
      for (const c of snap.cash_breakdown ?? []) add(c.currency, "cash", c.amount * c.fx_rate * l.share);
      add(a.currency, "invested", ((snap.invested_ils ?? snap.value_ils - cashTotal)) * l.share);
      continue;
    }
    add(a.currency, l.cash_ils ? "cash" : l.invested_ils ? "invested" : "other", l.attributed);
  }
  const total = Object.values(exp).reduce((s, v) => s + v.cash + v.invested + v.other, 0);
  return Object.entries(exp)
    .map(([currency, v]) => ({ currency, ...v, total: v.cash + v.invested + v.other, share: total ? (v.cash + v.invested + v.other) / total : 0 }))
    .sort((a, b) => b.total - a.total);
}

export function monthsWithData(data: HouseholdData, today: ISODate): Month[] {
  let first: string | null = null;
  for (const s of data.snapshots) if (!first || s.valuation_date < first) first = s.valuation_date;
  for (const r of data.monthly_records) if (!first || `${r.month}-01` < first) first = `${r.month}-01`;
  if (!first) return [];
  return monthsRange(monthOf(addDays(first, 1)), monthOf(today));
}

export function monthlySeries(data: HouseholdData, index: SnapshotIndex, view: OwnerView, today: ISODate): MonthReconciliation[] {
  return monthsWithData(data, today).map((m) => monthlyReconciliation(data, index, m, view, today));
}

export interface Kpis {
  nw: NetWorthBreakdown;
  monthGrowth: number | null;
  ytdGrowth: number | null;
  growth12m: number | null;
  savingsThisMonth: number | null;
  savingsYtd: number | null;
  avgMonthlySavings: number | null;
  savingsRate: number | null;
  investmentGainYtd: number;
  employeeYtd: number;
  employerYtd: number;
  passiveYtd: number;
  emergencyMonths: number | null;
  debtToAssets: number | null;
  cashAllocation: number | null;
  investedAllocation: number | null;
  avgCapitalGrowth: number | null;
  unexplainedYtd: number | null;
  months: MonthReconciliation[];
}

export function computeKpis(data: HouseholdData, index: SnapshotIndex, view: OwnerView, today: ISODate): Kpis {
  const nw = netWorthAt(data, index, today, view);
  const months = monthlySeries(data, index, view, today);
  const cur = months[months.length - 1];
  const year = today.slice(0, 4);
  const ytd = months.filter((m) => m.month.startsWith(year));
  const has = (d: ISODate) => data.snapshots.some((s) => s.valuation_date <= d);
  const yStart = addDays(`${year}-01-01`, -1);
  const y12 = addDays(today, -365);
  const withSavings = months.filter((m) => m.savings !== null);
  const recent = withSavings.slice(-12);
  const financialAssets = nw.financial;
  const monthlyExp = data.settings.monthly_expenses_estimate
    ?? (() => { const e = months.slice(-3).map((m) => m.expenses).filter((x): x is number => !!x); return e.length ? e.reduce((a, b) => a + b, 0) / e.length : null; })();
  return {
    nw,
    monthGrowth: cur ? cur.change : null,
    ytdGrowth: has(yStart) ? D(nw.netWorth).minus(netWorthAt(data, index, yStart, view).netWorth).toNumber() : null,
    growth12m: has(y12) ? D(nw.netWorth).minus(netWorthAt(data, index, y12, view).netWorth).toNumber() : null,
    savingsThisMonth: cur?.savings ?? null,
    savingsYtd: ytd.some((m) => m.savings !== null) ? ytd.reduce((a, m) => a + (m.savings ?? 0), 0) : null,
    avgMonthlySavings: recent.length ? money(recent.reduce((a, m) => a + (m.savings ?? 0), 0) / recent.length) : null,
    savingsRate: (() => {
      const inc = recent.reduce((a, m) => a + (m.income ?? 0), 0);
      const sav = recent.reduce((a, m) => a + (m.savings ?? 0), 0);
      return ratio(sav, inc);
    })(),
    investmentGainYtd: ytd.reduce((a, m) => a + m.investmentGain, 0),
    employeeYtd: ytd.reduce((a, m) => a + m.contributions.employee, 0),
    employerYtd: ytd.reduce((a, m) => a + m.contributions.employer + m.contributions.severance, 0),
    passiveYtd: ytd.reduce((a, m) => a + (m.passiveIncome ?? 0), 0),
    emergencyMonths: monthlyExp ? ratio(nw.liquid, monthlyExp) : null,
    debtToAssets: ratio(nw.liabilities, nw.assets),
    cashAllocation: ratio(nw.cash, financialAssets - nw.pension),
    investedAllocation: ratio(nw.invested, financialAssets - nw.pension),
    avgCapitalGrowth: months.length ? money(months.slice(-12).reduce((a, m) => a + m.change, 0) / Math.min(12, months.length)) : null,
    unexplainedYtd: ytd.some((m) => m.unexplained !== null) ? ytd.reduce((a, m) => a + (m.unexplained ?? 0), 0) : null,
    months,
  };
}

export interface Insight {
  id: string;
  level: "info" | "positive" | "warning" | "critical" | "milestone";
  title: string;
  body: string;
  href?: string;
}

const fmt = (n: number) => `₪${Math.round(n).toLocaleString("he-IL")}`;

/** Data-driven, informational insights. No investment advice. */
export function buildInsights(data: HouseholdData, index: SnapshotIndex, k: Kpis, today: ISODate, boiRate: number | null): Insight[] {
  const out: Insight[] = [];
  const a = data.settings.alerts;
  const cur = k.months[k.months.length - 1];
  const prev = k.months[k.months.length - 2];
  if (cur && cur.change !== 0) {
    out.push({ id: "growth", level: cur.change > 0 ? "positive" : "warning", title: cur.change > 0 ? "ההון גדל החודש" : "ההון קטן החודש", body: `שינוי של ${fmt(cur.change)} בשווי הנקי מתחילת החודש.`, href: "/savings" });
  }
  if (cur?.savingsRate != null && prev?.savingsRate != null && Math.abs(cur.savingsRate - prev.savingsRate) > 0.03) {
    out.push({ id: "srate", level: cur.savingsRate > prev.savingsRate ? "positive" : "info", title: cur.savingsRate > prev.savingsRate ? "שיעור החיסכון עלה" : "שיעור החיסכון ירד", body: `${(prev.savingsRate * 100).toFixed(1)}% ← ${(cur.savingsRate * 100).toFixed(1)}%`, href: "/savings" });
  }
  if (cur) {
    const top = cur.lines.filter((l) => l.gain !== null).sort((x, y) => Math.abs(y.gain!) - Math.abs(x.gain!))[0];
    if (top && Math.abs(top.gain!) > 0 && Math.abs(top.gain!) >= Math.abs(cur.change) * 0.3) {
      out.push({ id: "driver", level: "info", title: "המקור העיקרי לשינוי", body: `${top.account.name}: ${top.gain! > 0 ? "רווח" : "הפסד"} של ${fmt(Math.abs(top.gain!))} החודש.`, href: `/accounts/${top.account.id}` });
    }
    if (cur.unexplained !== null && Math.abs(cur.unexplained) > Math.max(500, Math.abs(cur.endNW) * 0.002)) {
      out.push({ id: "unexpl", level: "warning", title: "פער לא מוסבר בשינוי ההון", body: `${fmt(cur.unexplained)} שאינם מוסברים בחיסכון, בהפרשות או בתשואה. ייתכן שחסרה הפקדה, הוצאה או עדכון יתרה.`, href: "/savings" });
    }
    if (cur.missingAccounts.length) out.push({ id: "missing", level: "warning", title: "נתונים חסרים החודש", body: `אין שווי ידוע עבור: ${cur.missingAccounts.slice(0, 3).join(", ")}${cur.missingAccounts.length > 3 ? "…" : ""}`, href: "/accounts" });
  }
  for (const l of k.nw.lines) {
    if (l.account.status !== "active" || l.age_days === null) continue;
    if (l.age_days > a.stale_days) out.push({ id: `stale-${l.account.id}`, level: "warning", title: "חשבון לא עודכן", body: `${l.account.name} לא עודכן ${l.age_days} ימים.`, href: `/accounts/${l.account.id}` });
  }
  for (const acc of data.accounts) {
    if (acc.liquidity_date && acc.status === "active") {
      const d = daysBetween(today, acc.liquidity_date);
      if (d >= 0 && d <= a.liquidity_soon_days) out.push({ id: `liq-${acc.id}`, level: "info", title: "מועד נזילות מתקרב", body: `${acc.name} תהיה נזילה בעוד ${d} ימים.`, href: `/accounts/${acc.id}` });
    }
    if (acc.category === "portfolio" && acc.cash_target_pct !== null) {
      const line = k.nw.lines.find((l) => l.account.id === acc.id);
      if (line?.value_ils) {
        const cashPct = (line.cash_ils / line.value_ils) * 100;
        if (cashPct > acc.cash_target_pct + a.cash_drift_pct) out.push({ id: `cash-${acc.id}`, level: "info", title: "שיעור מזומן גבוה מהיעד", body: `${acc.name}: ${cashPct.toFixed(1)}% מזומן לעומת יעד של ${acc.cash_target_pct}%.`, href: `/investments/${acc.id}` });
      }
    }
  }
  const lastMonth = monthOf(today);
  const prevM = addMonthToMonth(lastMonth, -1);
  for (const pd of data.pension_details) {
    const acc = data.accounts.find((x) => x.id === pd.account_id);
    if (!acc || acc.status !== "active" || !pd.insured_salary) continue;
    const got = data.pension_contributions.some((c) => c.account_id === acc.id && c.month === prevM && (c.kind === "actual" || c.kind === "auto"));
    if (!got) out.push({ id: `contrib-${acc.id}`, level: "info", title: "הפקדה צפויה לא נרשמה", body: `לא נרשמה הפקדה ל${acc.name} עבור ${prevM}.`, href: "/pension" });
  }
  for (const l of data.liabilities) {
    if (l.status !== "active" || !l.end_date) continue;
    const d = daysBetween(today, l.end_date);
    if (d >= 0 && d <= 90) out.push({ id: `liab-${l.id}`, level: "positive", title: "התחייבות מתקרבת לסיום", body: `${l.name} מסתיימת בעוד ${d} ימים.`, href: "/liabilities" });
    if (l.rate_type === "prime" && boiRate !== null) {
      const r = effectiveRate(l, boiRate, data.settings.prime_spread);
      if (r !== null && r > 7) out.push({ id: `rate-${l.id}`, level: "info", title: "ריבית גבוהה בהלוואה", body: `${l.name}: ריבית אפקטיבית ${r.toFixed(2)}%.`, href: "/liabilities" });
    }
  }
  const milestones = [250_000, 500_000, 750_000, 1_000_000, 1_500_000, 2_000_000, 3_000_000, 5_000_000, 10_000_000];
  if (cur) {
    const crossed = milestones.filter((m) => cur.startNW < m && cur.endNW >= m).pop();
    if (crossed) out.push({ id: `ms-${crossed}`, level: "milestone", title: "אבן דרך חדשה בהון!", body: `השווי הנקי חצה את ${fmt(crossed)}.`, href: "/net-worth" });
  }
  for (const g of data.goals.filter((g) => g.status === "active")) {
    const p = goalProgress(g, data, k.nw, today);
    if (p.onTrack === false) out.push({ id: `goal-${g.id}`, level: "warning", title: "קצב החיסכון ליעד אינו מספיק", body: `${g.name}: נדרשים ${fmt(p.requiredMonthly ?? 0)} בחודש, מתוכננים ${fmt(g.monthly_plan ?? 0)}.`, href: "/goals" });
    if (p.progress >= 1) out.push({ id: `goalok-${g.id}`, level: "milestone", title: "הגעתם ליעד!", body: `${g.name} הושלם.`, href: "/goals" });
  }
  if (data.settings.last_backup_at) {
    const d = daysBetween(data.settings.last_backup_at.slice(0, 10), today);
    if (d > a.backup_days) out.push({ id: "backup", level: "warning", title: "לא בוצע גיבוי לאחרונה", body: `הגיבוי האחרון בוצע לפני ${d} ימים.`, href: "/settings" });
  } else if (data.accounts.length) out.push({ id: "backup", level: "info", title: "טרם בוצע גיבוי", body: "מומלץ לייצא גיבוי JSON מלא מעת לעת.", href: "/settings" });
  const order = { critical: 0, milestone: 1, warning: 2, positive: 3, info: 4 };
  return out.sort((x, y) => order[x.level] - order[y.level]);
}

/** Liability-weighted helper for views. */
export function ownerShareOfLiability(data: HouseholdData, id: string, view: OwnerView) {
  const l = data.liabilities.find((x) => x.id === id);
  return l ? shareOf(l.ownership, view) : 0;
}
