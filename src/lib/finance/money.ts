import Decimal from "decimal.js";

/**
 * Money arithmetic. All aggregation goes through Decimal to avoid binary
 * floating-point drift (0.1 + 0.2). Results are returned as numbers rounded
 * to the precision of the quantity (agorot for money, 8 dp for rates/units).
 */
Decimal.set({ precision: 34, rounding: Decimal.ROUND_HALF_EVEN });

export type Num = number | string | Decimal;

export const D = (v: Num | null | undefined) => new Decimal(v ?? 0);

export function sum(values: (Num | null | undefined)[]): number {
  let acc = new Decimal(0);
  for (const v of values) if (v !== null && v !== undefined) acc = acc.plus(v);
  return acc.toNumber();
}

export function money(v: Num): number {
  return D(v).toDecimalPlaces(2).toNumber();
}

export function mul(a: Num, b: Num): number {
  return D(a).times(b).toNumber();
}

export function sub(a: Num, b: Num): number {
  return D(a).minus(b).toNumber();
}

export function add(...v: Num[]): number {
  return sum(v);
}

/** Safe ratio; returns null when the denominator is zero/absent (never invents a value). */
export function ratio(a: Num | null | undefined, b: Num | null | undefined): number | null {
  if (a === null || a === undefined || b === null || b === undefined) return null;
  const db = D(b);
  if (db.isZero()) return null;
  return D(a).div(db).toNumber();
}

export function pct(a: Num | null | undefined, b: Num | null | undefined): number | null {
  const r = ratio(a, b);
  return r === null ? null : r * 100;
}

/** Convert an amount in `currency` to ILS with an explicit rate. */
export function toILS(amount: Num, fxRate: Num): number {
  return D(amount).times(fxRate).toDecimalPlaces(2).toNumber();
}
