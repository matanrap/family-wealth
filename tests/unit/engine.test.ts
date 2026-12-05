import { describe, expect, it } from "vitest";
import { buildIndex, accountValueAt, validateOwnership, valuePortfolioLive, withLiveSnapshots } from "@/lib/finance/valuation";
import { netWorthAt, netWorthSeries } from "@/lib/finance/networth";
import { periodPerformance, modifiedDietz, xirr, chainReturns, twrMonthly } from "@/lib/finance/returns";
import { monthlyReconciliation } from "@/lib/finance/monthly";
import { allFlows } from "@/lib/finance/flows";
import { applyTransaction } from "@/lib/finance/portfolio";
import { fxAttribution } from "@/lib/finance/fx";
import { amortizationSchedule, effectiveRate, primeRate, spitzerPayment, earlyRepayment } from "@/lib/finance/loans";
import { project, requiredMonthly } from "@/lib/finance/forecast";
import { allocationErrors } from "@/lib/finance/goals";
import { sum } from "@/lib/finance/money";
import { account, contrib, emptyData, lbal, liability, OWNERS, snap, tx } from "./fixtures";

describe("net worth basics", () => {
  it("assets − liabilities = net worth", () => {
    const d = emptyData();
    const bank = account({ name: "עו״ש", category: "bank" });
    const port = account({ name: "תיק", category: "portfolio" });
    const loan = liability({ name: "הלוואה" });
    d.accounts.push(bank, port);
    d.liabilities.push(loan);
    d.snapshots.push(snap(bank.id, "2026-01-31", 50_000), snap(port.id, "2026-01-31", 200_000));
    d.liability_balances.push(lbal(loan.id, "2026-01-31", 30_000));
    const nw = netWorthAt(d, buildIndex(d), "2026-01-31", "household");
    expect(nw.assets).toBe(250_000);
    expect(nw.liabilities).toBe(30_000);
    expect(nw.netWorth).toBe(220_000);
  });

  it("decimal sums do not drift", () => {
    expect(sum([0.1, 0.2])).toBe(0.3);
  });

  it("shared asset is split in personal views and counted once for the household", () => {
    const d = emptyData();
    const shared = account({ name: "משותף", category: "bank" });
    const mine = account({ name: "של מתן", category: "bank", ownership: [{ owner_id: OWNERS.matan, pct: 100 }] });
    d.accounts.push(shared, mine);
    d.snapshots.push(snap(shared.id, "2026-01-31", 100_000), snap(mine.id, "2026-01-31", 10_000));
    const idx = buildIndex(d);
    const hh = netWorthAt(d, idx, "2026-01-31", "household").netWorth;
    const m = netWorthAt(d, idx, "2026-01-31", OWNERS.matan).netWorth;
    const l = netWorthAt(d, idx, "2026-01-31", OWNERS.liron).netWorth;
    expect(hh).toBe(110_000);
    expect(m).toBe(60_000);
    expect(l).toBe(50_000);
    expect(m + l).toBe(hh);
  });

  it("ownership must add up to 100%", () => {
    expect(validateOwnership([{ owner_id: "a", pct: 60 }, { owner_id: "b", pct: 30 }])).toMatch(/90/);
    expect(validateOwnership([{ owner_id: "a", pct: 60 }, { owner_id: "b", pct: 40 }])).toBeNull();
  });

  it("negative checking balance (overdraft) is a negative asset, not double-counted as a liability", () => {
    const d = emptyData();
    const bank = account({ name: "עו״ש", category: "bank" });
    d.accounts.push(bank);
    d.snapshots.push(snap(bank.id, "2026-01-31", -4_000));
    const nw = netWorthAt(d, buildIndex(d), "2026-01-31", "household");
    expect(nw.assets).toBe(-4_000);
    expect(nw.liabilities).toBe(0);
    expect(nw.netWorth).toBe(-4_000);
  });
});

describe("history / snapshots", () => {
  it("an update creates a new snapshot and does not overwrite the previous one", () => {
    const d = emptyData();
    const a = account({ name: "עו״ש", category: "bank" });
    d.accounts.push(a);
    d.snapshots.push(snap(a.id, "2026-01-31", 10_000), snap(a.id, "2026-02-28", 12_000));
    const idx = buildIndex(d);
    expect(accountValueAt(a, "2026-01-31", idx).value_ils).toBe(10_000);
    expect(accountValueAt(a, "2026-02-28", idx).value_ils).toBe(12_000);
  });

  it("several updates on the same date: latest entered wins", () => {
    const d = emptyData();
    const a = account({ name: "עו״ש", category: "bank" });
    d.accounts.push(a);
    d.snapshots.push(snap(a.id, "2026-01-31", 10_000, { entered_at: "2026-01-31T08:00:00Z" }), snap(a.id, "2026-01-31", 11_000, { entered_at: "2026-01-31T20:00:00Z" }));
    expect(accountValueAt(a, "2026-01-31", buildIndex(d)).value_ils).toBe(11_000);
  });

  it("a correction supersedes the old value; the old row is kept", () => {
    const d = emptyData();
    const a = account({ name: "עו״ש", category: "bank" });
    d.accounts.push(a);
    const old = snap(a.id, "2026-01-31", 10_000);
    const fix = snap(a.id, "2026-01-31", 9_500, { update_type: "correction", supersedes_id: old.id, entered_at: "2026-03-01T00:00:00Z" });
    d.snapshots.push(old, fix);
    expect(accountValueAt(a, "2026-01-31", buildIndex(d)).value_ils).toBe(9_500);
    expect(d.snapshots).toHaveLength(2);
  });

  it("an account not updated does not become zero — last known value is carried and flagged", () => {
    const d = emptyData();
    const a = account({ name: "עו״ש", category: "bank" });
    d.accounts.push(a);
    d.snapshots.push(snap(a.id, "2026-01-01", 10_000));
    const v = accountValueAt(a, "2026-06-01", buildIndex(d), 45);
    expect(v.value_ils).toBe(10_000);
    expect(v.status).toBe("stale");
  });

  it("never uses a future value for a historical date", () => {
    const d = emptyData();
    const a = account({ name: "עו״ש", category: "bank" });
    d.accounts.push(a);
    d.snapshots.push(snap(a.id, "2026-03-01", 10_000));
    const v = accountValueAt(a, "2026-02-01", buildIndex(d));
    expect(v.value_ils).toBeNull();
    expect(v.status).toBe("missing");
  });

  it("an account opened today does not appear before its opening", () => {
    const d = emptyData();
    const a = account({ name: "חדש", category: "bank", opened_at: "2026-06-01" });
    d.accounts.push(a);
    d.snapshots.push(snap(a.id, "2026-06-01", 5_000));
    const idx = buildIndex(d);
    expect(netWorthAt(d, idx, "2026-05-31", "household").lines).toHaveLength(0);
    expect(netWorthAt(d, idx, "2026-06-01", "household").netWorth).toBe(5_000);
  });

  it("a closed account keeps its history and contributes nothing after closing", () => {
    const d = emptyData();
    const a = account({ name: "ישן", category: "bank", closed_at: "2026-04-01", status: "closed" });
    d.accounts.push(a);
    d.snapshots.push(snap(a.id, "2026-01-31", 7_000));
    const idx = buildIndex(d);
    expect(netWorthAt(d, idx, "2026-02-15", "household").netWorth).toBe(7_000);
    expect(netWorthAt(d, idx, "2026-05-01", "household").netWorth).toBe(0);
  });

  it("series starts at the first recorded date — no invented history", () => {
    const d = emptyData();
    const a = account({ name: "עו״ש", category: "bank" });
    d.accounts.push(a);
    d.snapshots.push(snap(a.id, "2026-03-31", 1_000));
    const s = netWorthSeries(d, buildIndex(d), ["2026-01-31", "2026-02-28", "2026-03-31"], "household");
    expect(s.map((p) => p.date)).toEqual(["2026-03-31"]);
  });
});

describe("scenario 1 – transfer from checking to portfolio", () => {
  it("does not change net worth, is not savings, is not return", () => {
    const d = emptyData();
    const bank = account({ name: "עו״ש", category: "bank" });
    const port = account({ name: "תיק", category: "portfolio" });
    d.accounts.push(bank, port);
    d.snapshots.push(snap(bank.id, "2026-01-31", 30_000), snap(port.id, "2026-01-31", 100_000));
    d.transactions.push(tx({ type: "transfer", date: "2026-02-10", amount: 10_000, source_account_id: bank.id, target_account_id: port.id }));
    d.snapshots.push(snap(bank.id, "2026-02-28", 20_000), snap(port.id, "2026-02-28", 110_000));
    const idx = buildIndex(d);
    const r = monthlyReconciliation(d, idx, "2026-02", "household");
    expect(r.change).toBe(0);
    expect(r.investmentGain).toBe(0);
    expect(r.savings).toBeNull();
    const p = periodPerformance(port, "2026-01-31", "2026-02-28", idx, d.transactions);
    expect(p.netFlow).toBe(10_000);
    expect(p.gain).toBe(0);
  });
});

describe("scenario 2 – buying shares", () => {
  it("cash moves into invested; portfolio value unchanged (except fees)", () => {
    const d = emptyData();
    const port = account({ name: "תיק", category: "portfolio", portfolio_mode: "advanced" });
    d.accounts.push(port);
    d.securities.push({ id: "sec1", symbol: "X", name: "X", exchange: null, mic_code: null, isin: null, local_id: null, type: "stock", quote_currency: "ILS", currency: "ILS", price_divisor: 1, sector: null, country: null, region: null, provider: "manual" });
    let st = applyTransaction({ holdings: [], cash: [] }, tx({ type: "deposit", date: "2026-01-01", amount: 20_000, account_id: port.id }), port.id);
    st = applyTransaction(st, tx({ type: "buy", date: "2026-01-02", amount: 15_000, security_id: "sec1", quantity: 150, price: 100, account_id: port.id }), port.id, d.securities[0]);
    expect(st.cash[0].amount).toBe(5_000);
    expect(st.holdings[0].quantity).toBe(150);
    expect(st.holdings[0].cost_basis).toBe(15_000);
    d.holdings = st.holdings; d.cash_balances = st.cash;
    d.prices.push({ security_id: "sec1", price: 100, change: 0, change_pct: 0, previous_close: 100, price_time: "2026-01-02T15:00:00Z", fetched_at: "2026-01-02T15:00:00Z", is_market_open: false, freshness: "close", source: "manual" });
    const live = valuePortfolioLive(port.id, d, "2026-01-02");
    expect(live.cash_ils).toBe(5_000);
    expect(live.invested_ils).toBe(15_000);
    expect(live.value_ils).toBe(20_000);
  });

  it("fees reduce value; sell computes realized P&L with average cost", () => {
    let st = applyTransaction({ holdings: [], cash: [] }, tx({ type: "deposit", date: "2026-01-01", amount: 10_000 }), "p");
    st = applyTransaction(st, tx({ type: "buy", date: "2026-01-02", amount: 0, security_id: "s", quantity: 10, price: 100, fee: 10 }), "p");
    st = applyTransaction(st, tx({ type: "buy", date: "2026-01-03", amount: 0, security_id: "s", quantity: 10, price: 120, fee: 10 }), "p");
    expect(st.holdings[0].avg_cost).toBe(111);
    st = applyTransaction(st, tx({ type: "sell", date: "2026-01-04", amount: 0, security_id: "s", quantity: 5, price: 130, fee: 5 }), "p");
    expect(st.holdings[0].quantity).toBe(15);
    expect(st.holdings[0].realized_pnl).toBe(5 * 130 - 5 - 5 * 111);
    expect(st.cash[0].amount).toBe(10_000 - 1010 - 1210 + 645);
    expect(() => applyTransaction(st, tx({ type: "sell", date: "2026-01-05", amount: 0, security_id: "s", quantity: 99, price: 1 }), "p")).toThrow();
  });

  it("fx conversion moves cash between currencies; split keeps cost basis", () => {
    let st = applyTransaction({ holdings: [], cash: [] }, tx({ type: "deposit", date: "2026-01-01", amount: 10_000 }), "p");
    st = applyTransaction(st, tx({ type: "fx_conversion", date: "2026-01-02", amount: 3_300, to_currency: "USD", to_amount: 1_000 }), "p");
    expect(st.cash.find((c) => c.currency === "ILS")!.amount).toBe(6_700);
    expect(st.cash.find((c) => c.currency === "USD")!.amount).toBe(1_000);
    st = applyTransaction(st, tx({ type: "security_transfer_in", date: "2026-01-02", amount: 0, security_id: "s", quantity: 10, price: 50 }), "p");
    st = applyTransaction(st, tx({ type: "split", date: "2026-01-03", amount: 0, security_id: "s", quantity: 4 }), "p");
    expect(st.holdings[0].quantity).toBe(40);
    expect(st.holdings[0].cost_basis).toBe(500);
    expect(st.holdings[0].avg_cost).toBe(12.5);
  });
});

describe("scenario 3 – separating deposits from return", () => {
  it("100k → +8k deposit → 110k = 2k gain, not 10%", () => {
    const d = emptyData();
    const port = account({ name: "תיק", category: "portfolio" });
    d.accounts.push(port);
    d.snapshots.push(snap(port.id, "2026-01-31", 100_000), snap(port.id, "2026-02-28", 110_000));
    d.transactions.push(tx({ type: "deposit", date: "2026-02-01", amount: 8_000, account_id: port.id }));
    const p = periodPerformance(port, "2026-01-31", "2026-02-28", buildIndex(d), d.transactions);
    expect(p.end! - p.start!).toBe(10_000);
    expect(p.netFlow).toBe(8_000);
    expect(p.gain).toBe(2_000);
    expect(p.md.value!).toBeGreaterThan(0.0185);
    expect(p.md.value!).toBeLessThan(0.0186);
  });

  it("withdrawal is not a loss", () => {
    const d = emptyData();
    const port = account({ name: "תיק", category: "portfolio" });
    d.accounts.push(port);
    d.snapshots.push(snap(port.id, "2026-01-31", 100_000), snap(port.id, "2026-02-28", 70_500));
    d.transactions.push(tx({ type: "withdrawal", date: "2026-02-15", amount: 30_000, account_id: port.id }));
    expect(periodPerformance(port, "2026-01-31", "2026-02-28", buildIndex(d), d.transactions).gain).toBe(500);
  });
});

describe("scenario 4 – buying a car", () => {
  it("cash down, vehicle up, net worth changes only by the difference", () => {
    const d = emptyData();
    const bank = account({ name: "עו״ש", category: "bank" });
    const car = account({ name: "רכב", category: "vehicle", opened_at: "2026-02-10", liquidity: "illiquid" });
    d.accounts.push(bank, car);
    d.snapshots.push(snap(bank.id, "2026-01-31", 100_000), snap(bank.id, "2026-02-28", 40_000), snap(car.id, "2026-02-10", 57_000));
    d.transactions.push(tx({ type: "asset_purchase", date: "2026-02-10", amount: 60_000, source_account_id: bank.id, target_account_id: car.id }));
    const r = monthlyReconciliation(d, buildIndex(d), "2026-02", "household");
    expect(r.change).toBe(-3_000);
    expect(r.revaluation).toBe(-3_000); // value 57k vs price 60k: transaction cost / immediate depreciation
    expect(r.investmentGain).toBe(0);
  });
});

describe("scenario 5 – loan repayment", () => {
  it("principal repayment lowers cash and debt — no net worth change, not a return", () => {
    const d = emptyData();
    const bank = account({ name: "עו״ש", category: "bank" });
    const loan = liability({ name: "הלוואה" });
    d.accounts.push(bank); d.liabilities.push(loan);
    d.snapshots.push(snap(bank.id, "2026-01-31", 50_000), snap(bank.id, "2026-02-28", 47_900));
    d.liability_balances.push(lbal(loan.id, "2026-01-31", 100_000), lbal(loan.id, "2026-02-28", 98_000));
    d.transactions.push(tx({ type: "loan_payment", date: "2026-02-15", amount: 2_100, interest_part: 100, source_account_id: bank.id, liability_id: loan.id }));
    // household also reports income 0 / expenses 100 (the interest)
    d.monthly_records.push({ id: "m", household_id: "h1", month: "2026-02", owner_id: null, net_income: 0, other_income: 0, expenses: 100, savings_override: null, passive_income: 0, gifts: 0, other_external: 0, one_off: 0, notes: null, status: "open", closed_at: null });
    const r = monthlyReconciliation(d, buildIndex(d), "2026-02", "household");
    expect(r.change).toBe(-100); // only the interest
    expect(r.investmentGain).toBe(0);
    expect(r.unexplained).toBe(0);
  });

  it("amortization: Spitzer payment and schedule", () => {
    const pmt = spitzerPayment(100_000, 6, 120);
    expect(pmt).toBeCloseTo(1110.21, 1);
    const rows = amortizationSchedule(100_000, 6, 120);
    expect(rows).toHaveLength(120);
    expect(rows[0].interest).toBe(500);
    expect(rows[rows.length - 1].balance).toBe(0);
  });

  it("early repayment saves interest", () => {
    const r = earlyRepayment(100_000, 6, 120, 20_000, "payment");
    expect(r.interestSaved).toBeGreaterThan(0);
    expect(r.monthsSaved).toBeGreaterThan(0);
  });

  it("prime = BOI + 1.5; prime-based loan rate follows the spread and shocks", () => {
    expect(primeRate(3.25)).toBe(4.75);
    expect(effectiveRate({ rate_type: "prime", fixed_rate: null, prime_spread: -0.5 }, 3.25)).toBe(4.25);
    expect(effectiveRate({ rate_type: "prime", fixed_rate: null, prime_spread: 1 }, 3.25, 1.5, 0.5)).toBe(6.25);
    expect(effectiveRate({ rate_type: "prime", fixed_rate: null, prime_spread: 0 }, null)).toBeNull();
  });
});

describe("scenario 6 – pension and severance", () => {
  it("severance inside the pension balance is not added again; contributions are not gains", () => {
    const d = emptyData();
    const pen = account({ name: "פנסיה", category: "pension", includes_severance: true, liquidity: "pension", ownership: [{ owner_id: OWNERS.matan, pct: 100 }] });
    d.accounts.push(pen);
    d.snapshots.push(snap(pen.id, "2026-01-31", 200_000), snap(pen.id, "2026-02-28", 205_000));
    d.pension_contributions.push(contrib(pen.id, "2026-02", 1_200, 1_300, 1_660));
    const r = monthlyReconciliation(d, buildIndex(d), "2026-02", "household");
    expect(r.contributions.total).toBe(4_160);
    expect(r.investmentGain).toBe(840);
    expect(r.endNW).toBe(205_000);
    expect(r.unexplained).toBeNull(); // no income record → savings unknown → no gap is invented
  });
});

describe("scenario 7 – income and savings", () => {
  it("salary 15k, spend 10k → saving 5k; moving 3k to the portfolio adds no savings", () => {
    const d = emptyData();
    const bank = account({ name: "עו״ש", category: "bank" });
    const port = account({ name: "תיק", category: "portfolio" });
    d.accounts.push(bank, port);
    d.snapshots.push(snap(bank.id, "2026-01-31", 10_000), snap(port.id, "2026-01-31", 50_000));
    d.transactions.push(tx({ type: "transfer", date: "2026-02-20", amount: 3_000, source_account_id: bank.id, target_account_id: port.id }));
    d.snapshots.push(snap(bank.id, "2026-02-28", 12_000), snap(port.id, "2026-02-28", 53_000));
    d.monthly_records.push({ id: "m", household_id: "h1", month: "2026-02", owner_id: null, net_income: 15_000, other_income: 0, expenses: 10_000, savings_override: null, passive_income: 0, gifts: 0, other_external: 0, one_off: 0, notes: null, status: "open", closed_at: null });
    const r = monthlyReconciliation(d, buildIndex(d), "2026-02", "household");
    expect(r.savings).toBe(5_000);
    expect(r.change).toBe(5_000);
    expect(r.investmentGain).toBe(0);
    expect(r.unexplained).toBe(0);
    expect(r.savingsRate).toBeCloseTo(1 / 3);
  });

  it("an unexplained gap is shown, not re-labelled as return", () => {
    const d = emptyData();
    const bank = account({ name: "עו״ש", category: "bank" });
    d.accounts.push(bank);
    d.snapshots.push(snap(bank.id, "2026-01-31", 10_000), snap(bank.id, "2026-02-28", 16_000));
    d.monthly_records.push({ id: "m", household_id: "h1", month: "2026-02", owner_id: null, net_income: 15_000, other_income: 0, expenses: 10_000, savings_override: null, passive_income: 0, gifts: 0, other_external: 0, one_off: 0, notes: null, status: "open", closed_at: null });
    const r = monthlyReconciliation(d, buildIndex(d), "2026-02", "household");
    expect(r.unexplained).toBe(1_000);
    expect(r.investmentGain).toBe(0);
  });
});

describe("scenario 8 – dividends", () => {
  it("dividend inside the portfolio is part of the value change, counted once", () => {
    const d = emptyData();
    const port = account({ name: "תיק", category: "portfolio" });
    d.accounts.push(port);
    d.snapshots.push(snap(port.id, "2026-01-31", 100_000), snap(port.id, "2026-02-28", 101_500));
    d.transactions.push(tx({ type: "dividend", date: "2026-02-10", amount: 500, account_id: port.id }));
    d.transactions.push(tx({ type: "management_fee", date: "2026-02-11", amount: 50, account_id: port.id }));
    const p = periodPerformance(port, "2026-01-31", "2026-02-28", buildIndex(d), allFlows(d));
    expect(p.netFlow).toBe(0);
    expect(p.gain).toBe(1_500);
  });
});

describe("portfolio cash vs invested", () => {
  it("cash + invested − liabilities = portfolio value (spec example)", () => {
    const d = emptyData();
    const port = account({ name: "תיק", category: "portfolio" });
    d.accounts.push(port);
    d.snapshots.push(snap(port.id, "2026-01-31", 215_000, { cash_ils: 25_000, invested_ils: 190_000, liabilities_ils: 0, cash_breakdown: [{ currency: "ILS", amount: 10_000, fx_rate: 1 }, { currency: "USD", amount: 15_000 / 3.3, fx_rate: 3.3 }] }));
    const nw = netWorthAt(d, buildIndex(d), "2026-01-31", "household");
    expect(nw.cash).toBe(25_000);
    expect(nw.invested).toBe(190_000);
    expect(nw.netWorth).toBe(215_000); // not 215k + 25k + 190k
    expect(((25_000 / 215_000) * 100).toFixed(2)).toBe("11.63");
  });

  it("advanced mode: live snapshot from holdings, not added to a manual invested value", () => {
    const d = emptyData();
    const port = account({ name: "תיק", category: "portfolio", portfolio_mode: "advanced" });
    d.accounts.push(port);
    d.snapshots.push(snap(port.id, "2026-01-31", 999_999));
    d.securities.push({ id: "aapl", symbol: "AAPL", name: "Apple", exchange: "NASDAQ", mic_code: null, isin: null, local_id: null, type: "stock", quote_currency: "USD", currency: "USD", price_divisor: 1, sector: null, country: null, region: null, provider: "twelvedata" });
    d.holdings.push({ id: "h", household_id: "h1", portfolio_id: port.id, security_id: "aapl", quantity: 10, avg_cost: 200, cost_basis: 2000, realized_pnl: 0, dividends: 0, fees: 0, taxes: 0, manual_price: null, manual_price_date: null, benchmark: null, notes: null });
    d.cash_balances.push({ id: "c", household_id: "h1", portfolio_id: port.id, currency: "USD", amount: 100, unsettled: 0, updated_at: "" });
    d.prices.push({ security_id: "aapl", price: 300, change: 3, change_pct: 1, previous_close: 297, price_time: "2026-02-01T21:00:00Z", fetched_at: "", is_market_open: false, freshness: "close", source: "twelvedata" });
    d.fx_rates.push({ currency: "USD", rate_date: "2026-02-01", rate: 3.5, source: "boi", fetched_at: "" });
    const withLive = withLiveSnapshots(d, "2026-02-02");
    const nw = netWorthAt(withLive, buildIndex(withLive), "2026-02-02", "household");
    expect(nw.netWorth).toBe((10 * 300 + 100) * 3.5);
    expect(nw.invested).toBe(10_500);
    expect(nw.cash).toBe(350);
    // history before today is untouched (no recomputation with today's quantities)
    expect(netWorthAt(withLive, buildIndex(withLive), "2026-01-31", "household").netWorth).toBe(999_999);
  });

  it("missing price is not zero-filled", () => {
    const d = emptyData();
    d.securities.push({ id: "x", symbol: "X", name: "X", exchange: null, mic_code: null, isin: null, local_id: null, type: "stock", quote_currency: "ILS", currency: "ILS", price_divisor: 1, sector: null, country: null, region: null, provider: "twelvedata" });
    d.holdings.push({ id: "h", household_id: "h1", portfolio_id: "p", security_id: "x", quantity: 10, avg_cost: 1, cost_basis: 10, realized_pnl: 0, dividends: 0, fees: 0, taxes: 0, manual_price: null, manual_price_date: null, benchmark: null, notes: null });
    const live = valuePortfolioLive("p", d, "2026-01-01");
    expect(live.missing_prices).toBe(1);
    expect(live.positions[0].value_ils).toBeNull();
  });
});

describe("FX", () => {
  it("historical snapshots keep the rate used at the time", () => {
    const d = emptyData();
    const usd = account({ name: "USD", category: "bank", currency: "USD" });
    d.accounts.push(usd);
    d.snapshots.push(snap(usd.id, "2026-01-31", 3_700, { currency: "USD", value_original: 1_000, fx_rate: 3.7 }));
    d.fx_rates.push({ currency: "USD", rate_date: "2026-12-01", rate: 3.2, source: "boi", fetched_at: "" });
    expect(netWorthAt(d, buildIndex(d), "2026-01-31", "household").netWorth).toBe(3_700);
  });

  it("attribution: price + currency + interaction + flows = total ILS change", () => {
    const a = fxAttribution(1_000, 1_150, 50, 3.5, 3.3);
    expect(a.localPerformance).toBe(100);
    expect(a.priceEffect).toBe(350);
    expect(a.currencyEffect).toBeCloseTo(-200);
    expect(a.interaction).toBeCloseTo(-20);
    expect(a.priceEffect + a.currencyEffect + a.interaction + a.flowsIls).toBeCloseTo(a.totalChangeIls, 6);
  });
});

describe("returns", () => {
  it("Modified Dietz without flows = simple return", () => {
    expect(modifiedDietz(100, 110, [], "2026-01-01", "2026-02-01").value).toBeCloseTo(0.1);
  });
  it("chain returns", () => {
    expect(chainReturns([0.1, -0.1])).toBeCloseTo(-0.01);
  });
  it("XIRR of a 10% one-year investment", () => {
    const r = xirr([{ date: "2025-01-01", amount: -1000 }, { date: "2026-01-01", amount: 1100 }]);
    expect(r.value!).toBeCloseTo(0.1, 4);
  });
  it("XIRR returns 'cannot compute' rather than a number when flows are insufficient", () => {
    expect(xirr([{ date: "2025-01-01", amount: -1000 }]).value).toBeNull();
  });
  it("TWR refuses when a month has no valuation", () => {
    const d = emptyData();
    const p = account({ name: "תיק", category: "portfolio" });
    d.accounts.push(p);
    d.snapshots.push(snap(p.id, "2025-12-31", 100), snap(p.id, "2026-01-31", 110), snap(p.id, "2026-03-31", 120));
    const r = twrMonthly(p, "2025-12-31", "2026-03-31", buildIndex(d), []);
    expect(r.value).toBeNull();
    expect(r.reason).toMatch(/2026-02/);
  });
});

describe("forecast & goals", () => {
  it("projection without return equals initial + deposits", () => {
    const r = project({ initial: 10_000, monthly_deposit: 1_000, annual_deposit: 0, employee_monthly: 0, employer_monthly: 0, salary_growth_pct: 0, savings_growth_pct: 0, return_pct: 0, inflation_pct: 0, fee_pct: 0, tax_pct: 0, years: 1, withdrawals: [], target_amount: 20_000 });
    expect(r.final.balance).toBeCloseTo(22_000);
    expect(r.final.contributions).toBeCloseTo(12_000);
    expect(r.targetReachedMonth).toBe(10);
  });
  it("required monthly with zero return", () => {
    expect(requiredMonthly(0, 12_000, 12, 0)).toBeCloseTo(1_000);
  });
  it("prevents allocating the same money twice to reserved goals", () => {
    const goals = [
      { id: "g1", kind: "reserved", status: "active" }, { id: "g2", kind: "reserved", status: "active" }, { id: "g3", kind: "net_worth", status: "active" },
    ] as never[];
    const over = allocationErrors([
      { id: "1", household_id: "h1", goal_id: "g1", account_id: "a", pct: 70 },
      { id: "2", household_id: "h1", goal_id: "g2", account_id: "a", pct: 40 },
      { id: "3", household_id: "h1", goal_id: "g3", account_id: "b", pct: 100 },
    ], goals);
    expect(over.get("a")).toBe(110);
    expect(over.has("b")).toBe(false);
  });
});

describe("FX effect on foreign cash", () => {
  it("a USD bank balance revalued by the rate is an FX effect, not unexplained", () => {
    const d = emptyData();
    const usd = account({ name: "דולרי", category: "bank", currency: "USD" });
    d.accounts.push(usd);
    d.snapshots.push(snap(usd.id, "2026-01-31", 3_500, { currency: "USD", value_original: 1_000, fx_rate: 3.5 }));
    d.snapshots.push(snap(usd.id, "2026-02-28", 3_300, { currency: "USD", value_original: 1_000, fx_rate: 3.3 }));
    d.monthly_records.push({ id: "m", household_id: "h1", month: "2026-02", owner_id: null, net_income: 0, other_income: 0, expenses: 0, savings_override: null, passive_income: 0, gifts: 0, other_external: 0, one_off: 0, notes: null, status: "open", closed_at: null });
    const r = monthlyReconciliation(d, buildIndex(d), "2026-02", "household");
    expect(r.fxEffect).toBeCloseTo(-200);
    expect(r.unexplained).toBeCloseTo(0);
  });
});
