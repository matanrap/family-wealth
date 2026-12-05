import type { HouseholdData, ID, ISODate, PensionContribution, Transaction } from "@/lib/domain/types";
import { monthEnd } from "@/lib/utils/dates";
import { D } from "./money";

/**
 * CALCULATION BOUNDARIES
 *
 * Account level (one portfolio / fund / pension):
 *   An *external flow* is money or securities crossing the account boundary:
 *   deposit, withdrawal, transfer in/out, securities transferred in/out,
 *   pension contributions, asset purchase/sale. Everything that happens
 *   inside the account (buy, sell, dividend, interest, fees, tax, FX
 *   conversion, split) is performance, not a flow.
 *
 * Household level:
 *   A transfer whose source and target are both household accounts is
 *   *internal*: it moves money between pockets and never changes net worth,
 *   savings or returns. Money is *new* to the household only when it comes
 *   from outside: income (reported in monthly records), employer/employee
 *   pension contributions, gifts.
 */

/** Direction of an external flow for one account: +1 in, −1 out, 0 not an external flow for it. */
export function flowSign(tx: Transaction, accountId: ID): number {
  const isMain = tx.account_id === accountId;
  const isSrc = tx.source_account_id === accountId;
  const isTgt = tx.target_account_id === accountId;
  switch (tx.type) {
    case "deposit":
      if (isSrc) return -1;
      return isMain || isTgt ? 1 : 0;
    case "withdrawal":
      if (isTgt) return 1;
      return isMain || isSrc ? -1 : 0;
    case "transfer":
      if (isSrc) return -1;
      if (isTgt) return 1;
      return 0;
    case "contribution_employee":
    case "contribution_employer":
    case "contribution_severance":
      return isMain || isTgt ? 1 : 0;
    case "security_transfer_in":
      if (isSrc) return -1;
      return isMain || isTgt ? 1 : 0;
    case "security_transfer_out":
      if (isTgt) return 1;
      return isMain || isSrc ? -1 : 0;
    case "asset_purchase":
      if (isSrc) return -1;
      return isTgt || isMain ? 1 : 0;
    case "asset_sale":
      if (isTgt) return 1;
      return isSrc || isMain ? -1 : 0;
    case "loan_payment":
      return isSrc || isMain ? -1 : 0;
    default:
      return 0;
  }
}

/**
 * Contributions that really happened: "actual" ones, plus "auto" ones (generated from
 * salary) for months that have no actual record. "expected" never counts.
 */
export function bookedContributions(contribs: PensionContribution[]): PensionContribution[] {
  const actual = new Set(contribs.filter((c) => c.kind === "actual").map((c) => `${c.account_id}|${c.month}`));
  return contribs.filter((c) => c.kind === "actual" || (c.kind === "auto" && !actual.has(`${c.account_id}|${c.month}`)));
}

/** Automatic contributions land on the deposit day of the month after the salary month (matches automation.depositDate). */
function autoDate(m: string, day: number | undefined): string {
  const [y, mo] = m.split("-").map(Number);
  const n = new Date(Date.UTC(y, mo, 1));
  return `${n.getUTCFullYear()}-${String(n.getUTCMonth() + 1).padStart(2, "0")}-${String(Math.min(28, Math.max(1, day ?? 10))).padStart(2, "0")}`;
}

/** Booked pension contributions as flows into the pension account, dated at month end. */
export function contributionFlows(contribs: PensionContribution[], depositDay?: Map<string, number>): Transaction[] {
  const out: Transaction[] = [];
  for (const c of bookedContributions(contribs)) {
    const total = D(c.employee).plus(c.employer).plus(c.severance).toNumber();
    if (total === 0) continue;
    out.push({
      id: `pc-${c.id}`, household_id: c.household_id, date: c.kind === "auto" ? autoDate(c.month, depositDay?.get(c.account_id)) : monthEnd(c.month), type: "contribution_employer", amount: total, currency: "ILS",
      fx_rate: 1, amount_ils: total, account_id: c.account_id, source_account_id: null, target_account_id: null, liability_id: null,
      security_id: null, quantity: null, price: null, fee: null, interest_part: null, to_currency: null, to_amount: null, notes: null, created_at: "",
    });
  }
  return out;
}

/** Every flow the engine uses: recorded transactions + pension contributions. */
export function allFlows(data: Pick<HouseholdData, "transactions" | "pension_contributions"> & { pension_details?: HouseholdData["pension_details"] }): Transaction[] {
  return [...data.transactions, ...contributionFlows(data.pension_contributions, new Map((data.pension_details ?? []).map((d) => [d.account_id, d.auto_deposit_day ?? 10])))];
}

export interface DatedFlow {
  date: ISODate;
  amount: number; // ILS, + into account
}

/** External flows for an account in the window (from, to] — from exclusive, to inclusive. */
export function accountFlows(flows: Transaction[], accountId: ID, from: ISODate, to: ISODate): DatedFlow[] {
  const out: DatedFlow[] = [];
  for (const tx of flows) {
    if (tx.date <= from || tx.date > to) continue;
    const s = flowSign(tx, accountId);
    if (s !== 0) out.push({ date: tx.date, amount: s * tx.amount_ils });
  }
  return out;
}

export function netFlow(flows: DatedFlow[]): number {
  return flows.reduce((acc, f) => acc.plus(f.amount), D(0)).toNumber();
}

/** True when a transfer only moves money between two household accounts. */
export function isInternal(tx: Transaction, householdAccountIds: Set<ID>): boolean {
  const src = tx.source_account_id;
  const tgt = tx.target_account_id ?? tx.account_id;
  return !!src && !!tgt && householdAccountIds.has(src) && householdAccountIds.has(tgt);
}
