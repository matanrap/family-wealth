import { D } from "./money";

/**
 * Currency attribution of the ILS change of a foreign-currency position.
 *
 *   V₀, V₁ — value in the original currency at start / end
 *   F      — net external flows in the original currency during the period
 *   r₀, r₁ — ILS per unit at start / end
 *
 *   local performance (in currency)  P = V₁ − V₀ − F
 *   price effect      (ILS)          = P · r₀
 *   currency effect   (ILS)          = V₀ · (r₁ − r₀)
 *   interaction       (ILS)          = P · (r₁ − r₀)
 *   flows             (ILS)          = F · r₁      (flows converted at end rate)
 *
 *   Check: price + currency + interaction + flows = V₁·r₁ − V₀·r₀  (exact).
 */
export function fxAttribution(V0: number, V1: number, F: number, r0: number, r1: number) {
  const P = D(V1).minus(V0).minus(F);
  const dr = D(r1).minus(r0);
  const price = P.times(r0);
  const currency = D(V0).times(dr);
  const interaction = P.times(dr);
  const flows = D(F).times(r1);
  const totalIls = D(V1).times(r1).minus(D(V0).times(r0));
  return {
    localPerformance: P.toNumber(),
    priceEffect: price.toNumber(),
    currencyEffect: currency.toNumber(),
    interaction: interaction.toNumber(),
    flowsIls: flows.toNumber(),
    totalChangeIls: totalIls.toNumber(),
    returnLocal: D(V0).isZero() ? null : P.div(V0).toNumber(),
    returnIls: D(V0).isZero() ? null : price.plus(currency).plus(interaction).div(D(V0).times(r0)).toNumber(),
  };
}

/** Effect of a uniform FX move (e.g. +10%) on exposures {currency: ILS value}. */
export function fxShock(exposureIls: Record<string, number>, shockPct: number) {
  const rows = Object.entries(exposureIls)
    .filter(([c]) => c !== "ILS")
    .map(([currency, ils]) => ({ currency, ils, delta: D(ils).times(shockPct / 100).toNumber() }));
  return { rows, total: rows.reduce((a, r) => a.plus(r.delta), D(0)).toNumber() };
}
