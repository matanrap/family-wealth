/**
 * Israeli pension/study-fund defaults (2026). Public rules only — no personal data.
 * - Mandatory pension (general extension order, since 2017): 18.5% of the salary =
 *   employee 6% + employer 6.5% (benefits) + employer 6% (severance). Employers using
 *   full section 14 deposit 8.33% severance. Better personal/collective agreements may pay more.
 * - Base: the regular salary (no overtime). Collective agreements can define a higher base.
 * - Study fund (not mandatory by law; by contract/agreement): typically employee 2.5% +
 *   employer 7.5%. Employer deposits are tax-exempt up to a salary of ₪15,712/month (2026,
 *   unchanged from 2025 while indexation is frozen); above it the excess is taxed.
 * - Deposits: the employer must transfer each month's contributions shortly after paying
 *   the salary (by the 15th of the following month); the app records them on the 10th by default.
 */
export const IL_PENSION_PRESETS = {
  mandatory: { label: "חובה לפי חוק", employee: 6, employer: 6.5, severance: 6 },
  section14: { label: "סעיף 14 מלא", employee: 6, employer: 6.5, severance: 8.33 },
} as const;
export const IL_STUDY_FUND = { employee: 2.5, employer: 7.5, ceiling: 15_712 } as const;
export const IL_DEFAULT_DEPOSIT_DAY = 10;
export const IL_RULES_YEAR = 2026;
