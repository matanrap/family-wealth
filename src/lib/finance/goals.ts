import type { Goal, GoalAllocation, HouseholdData, ID, ISODate } from "@/lib/domain/types";
import { daysBetween } from "@/lib/utils/dates";
import { D, money } from "./money";
import { monthsToTarget, requiredMonthly } from "./forecast";
import type { NetWorthBreakdown } from "./networth";

export interface GoalProgress {
  goal: Goal;
  saved: number;
  remaining: number;
  progress: number; // 0–1
  monthsLeft: number | null;
  requiredMonthly: number | null;
  expectedMonths: number | null;
  onTrack: boolean | null;
  gap: number | null; // planned − required monthly
  milestones: { pct: number; reached: boolean }[];
}

/**
 * Reserved goals earmark a share of specific accounts; one account can't be
 * earmarked for more than 100% across reserved goals (no double allocation).
 * Net-worth goals ("₪1M") track a total and allocate nothing.
 */
export function allocationErrors(allocs: GoalAllocation[], goals: Goal[]): Map<ID, number> {
  const reserved = new Set(goals.filter((g) => g.kind === "reserved" && g.status !== "achieved").map((g) => g.id));
  const totals = new Map<ID, number>();
  for (const a of allocs) if (reserved.has(a.goal_id)) totals.set(a.account_id, (totals.get(a.account_id) ?? 0) + a.pct);
  const over = new Map<ID, number>();
  for (const [acc, t] of totals) if (t > 100.0001) over.set(acc, t);
  return over;
}

export function goalProgress(goal: Goal, data: HouseholdData, nw: NetWorthBreakdown, today: ISODate, expectedReturnPct = 4): GoalProgress {
  let saved = 0;
  if (goal.kind === "net_worth") saved = nw.netWorth;
  else if (goal.kind === "liquid_net_worth") saved = nw.liquid;
  else {
    const lines = new Map(nw.lines.map((l) => [l.account.id, l]));
    saved = data.goal_allocations
      .filter((a) => a.goal_id === goal.id)
      .reduce((acc, a) => acc.plus(D(lines.get(a.account_id)?.value_ils ?? 0).times(a.pct / 100)), D(0)).toNumber();
  }
  saved = money(saved);
  const remaining = Math.max(0, goal.target_amount - saved);
  const progress = goal.target_amount > 0 ? Math.min(1, Math.max(0, saved / goal.target_amount)) : 0;
  const monthsLeft = goal.target_date ? Math.max(0, Math.round(daysBetween(today, goal.target_date) / 30.44)) : null;
  const req = monthsLeft !== null ? requiredMonthly(saved, goal.target_amount, monthsLeft, expectedReturnPct) : null;
  const expected = goal.monthly_plan ? monthsToTarget(saved, goal.monthly_plan, expectedReturnPct, goal.target_amount) : null;
  const onTrack = req === null || goal.monthly_plan === null ? null : goal.monthly_plan >= req - 0.5;
  return {
    goal, saved, remaining, progress, monthsLeft,
    requiredMonthly: req === null ? null : money(req),
    expectedMonths: expected,
    onTrack,
    gap: req === null || goal.monthly_plan === null ? null : money(goal.monthly_plan - req),
    milestones: [0.25, 0.5, 0.75, 1].map((p) => ({ pct: p, reached: progress >= p })),
  };
}
