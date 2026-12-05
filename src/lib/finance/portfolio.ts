import type { CashBalance, Holding, Security, Transaction } from "@/lib/domain/types";
import { D } from "./money";

export interface PortfolioState {
  holdings: Holding[];
  cash: CashBalance[];
}

export class PortfolioError extends Error {}

const uid = () => (globalThis.crypto?.randomUUID ? globalThis.crypto.randomUUID() : Math.random().toString(36).slice(2));

function cashRow(state: PortfolioState, tx: Transaction, portfolioId: string, currency: string): CashBalance {
  let row = state.cash.find((c) => c.portfolio_id === portfolioId && c.currency === currency);
  if (!row) {
    row = { id: uid(), household_id: tx.household_id, portfolio_id: portfolioId, currency, amount: 0, unsettled: 0, updated_at: tx.created_at };
    state.cash.push(row);
  }
  return row;
}

function holdingRow(state: PortfolioState, tx: Transaction, portfolioId: string, securityId: string): Holding {
  let h = state.holdings.find((x) => x.portfolio_id === portfolioId && x.security_id === securityId);
  if (!h) {
    h = { id: uid(), household_id: tx.household_id, portfolio_id: portfolioId, security_id: securityId, quantity: 0, avg_cost: 0, cost_basis: 0, realized_pnl: 0, dividends: 0, fees: 0, taxes: 0, manual_price: null, manual_price_date: null, benchmark: null, notes: null };
    state.holdings.push(h);
  }
  return h;
}

/**
 * Applies one transaction to a portfolio's holdings and cash (advanced mode).
 * Pure: returns a new state, the input is not mutated. Average-cost method.
 * A buy moves cash into securities — total value is unchanged except fees.
 */
export function applyTransaction(input: PortfolioState, tx: Transaction, portfolioId: string, security?: Security): PortfolioState {
  const state: PortfolioState = { holdings: input.holdings.map((h) => ({ ...h })), cash: input.cash.map((c) => ({ ...c })) };
  const amt = D(tx.amount);
  const fee = D(tx.fee ?? 0);
  const touch = (c: CashBalance, delta: Decimal) => { c.amount = D(c.amount).plus(delta).toNumber(); c.updated_at = tx.created_at; };
  type Decimal = ReturnType<typeof D>;

  switch (tx.type) {
    case "deposit":
      if (tx.source_account_id === portfolioId) touch(cashRow(state, tx, portfolioId, tx.currency), amt.neg());
      else touch(cashRow(state, tx, portfolioId, tx.currency), amt);
      break;
    case "withdrawal":
      touch(cashRow(state, tx, portfolioId, tx.currency), amt.neg());
      break;
    case "transfer":
      if (tx.source_account_id === portfolioId) touch(cashRow(state, tx, portfolioId, tx.currency), amt.neg());
      if (tx.target_account_id === portfolioId) touch(cashRow(state, tx, portfolioId, tx.currency), amt);
      break;
    case "interest":
      touch(cashRow(state, tx, portfolioId, tx.currency), amt);
      break;
    case "dividend": {
      touch(cashRow(state, tx, portfolioId, tx.currency), amt);
      if (tx.security_id) { const h = holdingRow(state, tx, portfolioId, tx.security_id); h.dividends = D(h.dividends).plus(amt).toNumber(); }
      break;
    }
    case "fee":
    case "management_fee":
    case "tax": {
      touch(cashRow(state, tx, portfolioId, tx.currency), amt.neg());
      if (tx.security_id) {
        const h = holdingRow(state, tx, portfolioId, tx.security_id);
        if (tx.type === "tax") h.taxes = D(h.taxes).plus(amt).toNumber(); else h.fees = D(h.fees).plus(amt).toNumber();
      }
      break;
    }
    case "fx_conversion": {
      if (!tx.to_currency || tx.to_amount === null) throw new PortfolioError("חסר מטבע או סכום יעד להמרה");
      touch(cashRow(state, tx, portfolioId, tx.currency), amt.neg());
      touch(cashRow(state, tx, portfolioId, tx.to_currency), D(tx.to_amount));
      break;
    }
    case "buy":
    case "sell":
    case "security_transfer_in":
    case "security_transfer_out": {
      if (!tx.security_id || tx.quantity === null || tx.price === null) throw new PortfolioError("חסרים נייר ערך, כמות או מחיר");
      if (tx.quantity <= 0) throw new PortfolioError("כמות חייבת להיות חיובית");
      const h = holdingRow(state, tx, portfolioId, tx.security_id);
      const q = D(tx.quantity), p = D(tx.price);
      const gross = q.times(p);
      const cur = security?.currency ?? tx.currency;
      if (tx.type === "buy" || tx.type === "security_transfer_in") {
        const cost = tx.type === "buy" ? gross.plus(fee) : gross;
        h.quantity = D(h.quantity).plus(q).toNumber();
        h.cost_basis = D(h.cost_basis).plus(cost).toNumber();
        h.avg_cost = D(h.cost_basis).div(h.quantity).toNumber();
        if (tx.type === "buy") {
          h.fees = D(h.fees).plus(fee).toNumber();
          touch(cashRow(state, tx, portfolioId, cur), gross.plus(fee).neg());
        }
      } else {
        if (q.gt(D(h.quantity).plus(1e-9))) throw new PortfolioError("לא ניתן למכור יותר יחידות מהמוחזק");
        const costOut = D(h.avg_cost).times(q);
        h.quantity = D(h.quantity).minus(q).toNumber();
        h.cost_basis = h.quantity === 0 ? 0 : D(h.cost_basis).minus(costOut).toNumber();
        if (tx.type === "sell") {
          h.realized_pnl = D(h.realized_pnl).plus(gross.minus(fee).minus(costOut)).toNumber();
          h.fees = D(h.fees).plus(fee).toNumber();
          touch(cashRow(state, tx, portfolioId, cur), gross.minus(fee));
        }
      }
      break;
    }
    case "split": {
      if (!tx.security_id || !tx.quantity || tx.quantity <= 0) throw new PortfolioError("יחס פיצול לא תקין");
      const h = holdingRow(state, tx, portfolioId, tx.security_id);
      h.quantity = D(h.quantity).times(tx.quantity).toNumber();
      h.avg_cost = h.quantity ? D(h.cost_basis).div(h.quantity).toNumber() : 0;
      break;
    }
    case "adjustment":
      // amount may be signed for adjustments only
      touch(cashRow(state, tx, portfolioId, tx.currency), D(tx.amount));
      break;
    default:
      break;
  }
  return state;
}
