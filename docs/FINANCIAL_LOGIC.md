# Financial logic

Code: `src/lib/finance/*` (pure functions, Decimal.js). Tests: `tests/unit/engine.test.ts`.

## 1. Value at a date
- The value of an account on date D is its **last non-superseded snapshot with `valuation_date ≤ D`**. Future snapshots are never used.
- Status:
  - `actual`: a snapshot exists on D.
  - `carried`: the snapshot is ≤ 45 days old (configurable).
  - `stale`: the snapshot is older than that.
  - `missing`: there was never a snapshot.
  - `not_open`: D is before `opened_at`.
  - `closed`: D is on or after `closed_at`.
- `missing` is excluded from totals and reported. It is **never zero**. Stale values are included and flagged.
- Advanced portfolios get a computed (not stored) snapshot for today, from holdings × latest price × FX (`withLiveSnapshots`). It goes through the same path.

## 2. Net worth
- Net worth = Σ asset values − Σ liability balances.
  - Portfolio margin (`liabilities_ils`) is already netted inside the portfolio.
  - An overdraft is a negative bank balance, not a liability.
- **Views:** household share = 1, so shared assets count once. Personal share = ownership pct / 100.
- **Breakdowns:**
  - financial: excludes real estate, vehicles, business and other.
  - liquid: `include_in_liquid` and liquidity in immediate/days/month.
  - cash: bank + cash + savings + portfolio cash.
  - invested: portfolio invested + funds + crypto.
  - pension: pension + study funds.
  - home equity.

## 3. Flows
- **External flows** (change ownership of money relative to an account):
  - deposit, withdrawal and transfer, per side.
  - pension contributions (from `pension_contributions` only; never also as transactions).
  - security transfers in/out.
  - asset purchase/sale.
  - loan payment (from the paying account).
- **Internal events that are NOT flows:**
  - buy/sell: cash ↔ securities inside a portfolio.
  - dividend, interest, fees, tax, FX conversion: these are return.
- A transfer between two household accounts is a flow for each account, but nets to 0 for the household.

## 4. Gain
- **Return-bearing accounts** (savings, portfolio, fund, pension, study fund, crypto): gain = V₁ − V₀ − net external flows.
- **Revalued assets** (real estate, vehicle, business, other): the same formula, labelled "revaluation".
- **Foreign-currency cash** (bank/cash/savings in a currency other than ILS): the change in ILS from the rate is the **FX effect**, computed as V₀·(r₁ − r₀).

## 5. Returns (each with its method label; `null` + reason when not computable)
- **Modified Dietz:**

  `(V₁ − V₀ − ΣF) / (V₀ + Σ wᵢFᵢ)`, where wᵢ is the fraction of the period remaining after the flow.
- **TWR:** monthly Modified Dietz returns, chained.

  It requires a valuation in **every** month of the window; otherwise it returns "cannot compute".
- **XIRR:** Newton's method with a bisection fallback. Start value counts as a deposit and end value as a withdrawal. Annualized.
- **Real return:** (1+n)/(1+i) − 1.

## 6. Monthly reconciliation
```
ΔNW = savings + contributions(employee+employer+severance) + investment gain + revaluation + FX effect + gifts + one-off + UNEXPLAINED
```
- Savings come from the monthly record: income + other + passive − expenses, or the manual override.
- **Unexplained is `null` when there is no monthly record.** It is never relabelled as return.
- Months can be closed and reopened.

## 7. FX attribution (foreign positions)
- **Inputs:**
  - V₀, V₁: values in the original currency.
  - F: flows in that currency.
  - r₀, r₁: ILS per unit at the start and end.
- **Components:**
  - local performance: P = V₁ − V₀ − F
  - price effect: P·r₀
  - currency effect: V₀·(r₁ − r₀)
  - interaction: P·(r₁ − r₀)
  - flows: F·r₁
- The components sum exactly to V₁r₁ − V₀r₀. In the UI the per-position table assumes constant quantity and says so.

## 8. Loans
- Prime = BOI rate + `prime_spread` (default 1.5, configurable). The effective rate is prime + the loan's spread.
- Schedules run from the **current balance forward**: Spitzer (annuity), equal principal, or bullet. Past payments are never recomputed.
- Early repayment: keep the term (lower payment) or keep the payment (shorter term).
- Rate shock: ±pp applied to prime loans.

## 9. Portfolio engine (average cost)
- **Buy:** qty += q; cost += q·p + fee; cash −= q·p + fee.
- **Sell:** realized += q·p − fee − avg·q; cost −= avg·q; cash += q·p − fee. Selling more than is held is an error.
- **Split:** qty × ratio, cost unchanged.
- **Dividend/interest:** cash +. **Fees/tax:** cash −. **FX conversion:** moves cash between currencies.

## 10. Forecasts (estimates, not promises)
- Monthly compounding at (return − fee). Tax applies to each month's positive gain, as a simplification stated in the UI.
- Deposits grow yearly; real values are deflated by inflation.
- Scenario presets: conservative / base / optimistic.

## 11. Goals
- **Reserved goals:** earmark a % of account values. The total per account across active reserved goals must be ≤ 100%. This is checked in the UI and by a DB trigger.
- **Net-worth and liquid goals:** track totals and allocate nothing.
- Required monthly deposit uses the annuity formula at an expected return of 4%.

## 12. Market data rules
- Prices are stored with `price_time` (from the provider) and `fetched_at`.
- Freshness is `delayed` while the market is open, `close` after the close, and `stale` after 3+ trading days.
- If a fetch fails, the last known price is kept with its age shown.
- ILA quotes are divided by 100. GBp/GBX quotes are divided by 100 into GBP.
- FX: BOI representative rates are normalized by their unit (JPY per 100). The default source is BOI; if the preferred rate is more than 5 days older, the fallback source is used.
- Twelve Data credits are counted per symbol × endpoint weight, against a minute and a daily limit, with a reserve kept for manual refresh. Requests are deduped and cached, and failures back off.
