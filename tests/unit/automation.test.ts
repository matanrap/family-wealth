import { describe, expect, it } from "vitest";
import { planAutomation, depositDate, contributionFor, currentSalary, detUuid } from "@/lib/finance/automation";
import { grossOf, holdingFrac, isPartial, shareOf, shareLabel } from "@/lib/domain/meta";
import { buildIndex, accountValueAt } from "@/lib/finance/valuation";
import { periodPerformance } from "@/lib/finance/returns";
import { netWorthAt } from "@/lib/finance/networth";
import { allFlows } from "@/lib/finance/flows";
import type { PensionDetails, RecurringRule, SalaryProfile } from "@/lib/domain/types";
import { account, emptyData, OWNERS, snap } from "./fixtures";

const pension = (account_id: string, p: Partial<PensionDetails> = {}): PensionDetails => ({
  account_id, household_id: "h1", product_type: "pension", track: null, tracks: [], owner_id: OWNERS.matan, auto_contributions: true, auto_start_month: "2026-09", auto_deposit_day: 10,
  base_salary: null, insured_salary: null, employee_pct: 6, employer_pct: 6.5, severance_pct: 8.33, fee_deposit_pct: null, fee_balance_pct: null, insurance_cost: null, expected_return_pct: null, ...p,
});
const salary = (owner_id: string, gross_monthly: number, effective_from: string): SalaryProfile => ({ id: detUuid(`${owner_id}${effective_from}`), household_id: "h1", owner_id, gross_monthly, effective_from, notes: null, created_at: "2026-01-01T00:00:00Z" });

describe("partial ownership of an asset", () => {
  it("household holds 1/3 of an apartment: net worth counts only its share", () => {
    const d = emptyData();
    const apt = account({ name: "דירה", category: "real_estate", holding_pct: 33.333 });
    d.accounts.push(apt);
    d.snapshots.push(snap(apt.id, "2026-06-30", shareOf(1_800_000, apt), { gross_value_original: 1_800_000 }));
    const idx = buildIndex(d);
    expect(isPartial(apt)).toBe(true);
    expect(holdingFrac(apt)).toBeCloseTo(0.33333, 4);
    expect(accountValueAt(apt, "2026-07-01", idx).value_ils).toBeCloseTo(599_994, 0);
    expect(netWorthAt(d, idx, "2026-07-01", "household").netWorth).toBeCloseTo(599_994, 0);
    expect(grossOf(d.snapshots[0], apt)).toBe(1_800_000);
    expect(shareLabel(33.333)).toBe("⅓");
  });
  it("full ownership is unchanged", () => {
    const a = account({ name: "דירה", category: "real_estate" });
    expect(isPartial(a)).toBe(false);
    expect(shareOf(1_000_000, a)).toBe(1_000_000);
  });
});

describe("automatic pension contributions from salary", () => {
  it("computes contributions with an optional salary cap", () => {
    expect(contributionFor({ employee_pct: 6, employer_pct: 6.5, severance_pct: 8.33, insured_salary: null }, 20_000)).toEqual({ base: 20_000, employee: 1200, employer: 1300, severance: 1666 });
    expect(contributionFor({ employee_pct: 2.5, employer_pct: 7.5, severance_pct: 0, insured_salary: 15_712 }, 30_000).base).toBe(15_712);
  });
  it("uses the salary in effect each month", () => {
    const ps = [salary(OWNERS.matan, 20_000, "2026-01"), salary(OWNERS.matan, 22_000, "2026-10")];
    expect(currentSalary(ps, OWNERS.matan, "2026-09")).toBe(20_000);
    expect(currentSalary(ps, OWNERS.matan, "2026-11")).toBe(22_000);
    expect(currentSalary(ps, OWNERS.matan, "2025-12")).toBeNull();
  });
  it("creates one contribution per completed month + estimated balance; idempotent", () => {
    const d = emptyData();
    const p = account({ name: "פנסיה", category: "pension", ownership: [{ owner_id: OWNERS.matan, pct: 100 }] });
    d.accounts.push(p);
    d.snapshots.push(snap(p.id, "2026-08-31", 100_000));
    d.pension_details.push(pension(p.id));
    d.salary_profiles.push(salary(OWNERS.matan, 20_000, "2026-01"));
    const plan = planAutomation(d, "2026-11-15"); // Sep, Oct completed; Nov not yet
    expect(plan.contributions.map((c) => c.month)).toEqual(["2026-09", "2026-10"]);
    expect(plan.contributions[0]).toMatchObject({ employee: 1200, employer: 1300, severance: 1666, kind: "auto" });
    expect(plan.snapshots.map((s) => s.value_ils)).toEqual([104_166, 108_332]);
    expect(plan.snapshots.every((s) => s.source === "estimate" && s.update_type === "auto_deposit")).toBe(true);
    // salary month X is deposited on the 10th of month X+1
    expect(plan.snapshots.map((s) => s.valuation_date)).toEqual(["2026-10-10", "2026-11-10"]);
    expect(planAutomation(d, "2026-11-09").contributions.map((c) => c.month)).toEqual(["2026-09"]);
    expect(depositDate("2026-12", 10)).toBe("2027-01-10");
    // contributions are flows → estimated growth is not counted as investment return
    d.pension_contributions.push(...plan.contributions); d.snapshots.push(...plan.snapshots);
    expect(periodPerformance(p, "2026-08-31", "2026-11-10", buildIndex(d), allFlows(d)).gain).toBeCloseTo(0, 2);
    // second run: nothing new
    const again = planAutomation(d, "2026-11-15");
    expect(again.contributions.length + again.snapshots.length).toBe(0);
  });
  it("does not add a month that already has an actual contribution, nor estimate before a later real statement", () => {
    const d = emptyData();
    const p = account({ name: "פנסיה", category: "pension" });
    d.accounts.push(p);
    d.snapshots.push(snap(p.id, "2026-08-31", 100_000), snap(p.id, "2026-11-12", 109_000));
    d.pension_details.push(pension(p.id));
    d.salary_profiles.push(salary(OWNERS.matan, 20_000, "2026-01"));
    d.pension_contributions.push({ id: "x", household_id: "h1", account_id: p.id, month: "2026-09", salary: 20_000, employee: 1200, employer: 1300, severance: 1666, kind: "actual", notes: null });
    const plan = planAutomation(d, "2026-11-15");
    expect(plan.contributions.map((c) => c.month)).toEqual(["2026-10"]);
    expect(plan.snapshots).toHaveLength(0); // a real statement from Nov 12 already covers the Nov 10 deposit
  });
  it("never invents a balance for an account with no history", () => {
    const d = emptyData();
    const p = account({ name: "פנסיה", category: "pension" });
    d.accounts.push(p); d.pension_details.push(pension(p.id)); d.salary_profiles.push(salary(OWNERS.matan, 20_000, "2026-01"));
    const plan = planAutomation(d, "2026-11-15");
    expect(plan.contributions).toHaveLength(2);
    expect(plan.snapshots).toHaveLength(0);
  });
});

describe("recurring deposits", () => {
  const rule = (p: Partial<RecurringRule>): RecurringRule => ({ id: "rule-1", household_id: "h1", name: "הפקדה לתיק", account_id: "", source_account_id: null, amount: 2000, day_of_month: 10, start_month: "2026-09", end_month: null, update_balance: true, active: true, notes: null, created_at: "2026-09-01T00:00:00Z", ...p });
  it("transfer from checking moves both estimated balances and is a flow, not a gain", () => {
    const d = emptyData();
    const bank = account({ name: "עו״ש", category: "bank" }), port = account({ name: "תיק", category: "portfolio" });
    d.accounts.push(bank, port);
    d.snapshots.push(snap(bank.id, "2026-08-31", 30_000), snap(port.id, "2026-08-31", 50_000, { cash_ils: 1_000, invested_ils: 49_000, liabilities_ils: 0 }));
    d.recurring_rules.push(rule({ account_id: port.id, source_account_id: bank.id }));
    const plan = planAutomation(d, "2026-11-09"); // Sep 10, Oct 10 (Nov 10 not yet)
    expect(plan.transactions.map((t) => [t.date, t.type, t.amount])).toEqual([["2026-09-10", "transfer", 2000], ["2026-10-10", "transfer", 2000]]);
    const portSnaps = plan.snapshots.filter((s) => s.account_id === port.id);
    expect(portSnaps.map((s) => s.value_ils)).toEqual([52_000, 54_000]);
    expect(portSnaps[1].cash_ils).toBe(5_000);
    expect(plan.snapshots.filter((s) => s.account_id === bank.id).map((s) => s.value_ils)).toEqual([28_000, 26_000]);
    d.transactions.push(...plan.transactions); d.snapshots.push(...plan.snapshots);
    const idx = buildIndex(d);
    expect(netWorthAt(d, idx, "2026-10-31", "household").netWorth).toBe(80_000); // transfers net to zero
    expect(periodPerformance(port, "2026-08-31", "2026-10-31", idx, allFlows(d)).gain).toBeCloseTo(0, 2);
    expect(planAutomation(d, "2026-11-09").transactions).toHaveLength(0);
  });
  it("respects end month and inactive rules", () => {
    const d = emptyData();
    const sav = account({ name: "חיסכון", category: "savings" });
    d.accounts.push(sav); d.snapshots.push(snap(sav.id, "2026-08-31", 10_000));
    d.recurring_rules.push(rule({ id: "r-a", account_id: sav.id, end_month: "2026-09" }), rule({ id: "r-b", account_id: sav.id, active: false }));
    expect(planAutomation(d, "2026-12-01").transactions.map((t) => t.date)).toEqual(["2026-09-10"]);
  });
  it("deterministic ids look like UUIDs and differ per key", () => {
    const a = detUuid("rr:x:2026-09"), b = detUuid("rr:x:2026-10");
    expect(a).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(a).not.toBe(b);
    expect(detUuid("rr:x:2026-09")).toBe(a);
  });
});
