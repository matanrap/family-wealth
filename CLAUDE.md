# FAMILY WEALTH — guide for working on this codebase

Private family-wealth web app for one household (two partners). Hebrew-only, RTL, dark mode by default.
Stack: Next.js 15 (App Router) + TypeScript, Tailwind v4, Motion, ECharts (SVG renderer), Lucide,
Supabase (Postgres + Auth + RLS), Vercel. Unit tests use Vitest; E2E uses Playwright.

## Commands
- `npm run dev` — local dev server (demo mode works without any keys)
- `npm run typecheck` — `tsc --noEmit`
- `npm test` — Vitest unit tests (financial engine, market layer)
- `npm run verify:sql` — runs all migrations in PGlite (with no extra grants, like a new Supabase project) and checks RLS/RPC rules
- `node scripts/live-security-check.mjs` — the same checks against the live Supabase with two temporary users (cleans up after itself)
- `node scripts/live-e2e.mjs [outDir] [--resume]` and `node scripts/live-auth-check.mjs` — browser checks of the live site: onboarding, password reset and partner invite. All `live-*` scripts need `NODE_USE_ENV_PROXY=1` and a Supabase access token for api.supabase.com
- `npm run build && PW_CHROMIUM=/opt/pw-browsers/chromium npm run e2e` — Playwright against the production build, in demo mode (the env var is needed in the cloud container)
- `node scripts/shot-all.mjs <outDir> [dark|light] [width] [paths]` — screenshot pages (demo mode)

In the cloud dev container Node's fetch needs `NODE_USE_ENV_PROXY=1` to reach boi.org.il.

## Layout
- `src/lib/domain` — types that mirror the DB (snake_case), plus labels/colors (`meta.ts`)
- `src/lib/finance` — **pure** financial engine (no I/O). Decimal.js for money. Every rule is in docs/FINANCIAL_LOGIC.md
- `src/lib/market` — providers: `TwelveDataProvider`, `BankOfIsraelProvider`, plus quota manager, trading calendar and sync jobs
- `src/lib/data` — `Repository` interface: `LocalRepository` (demo, localStorage) and `CloudRepository` (Supabase); backup/CSV/encryption
- `src/lib/server` — server-only code: env, Supabase-backed stores, auth guards, daily snapshots
- `src/app/(app)/*` — pages. They all read from `useWealth()` (`components/providers/store.tsx`)
- `src/app/api/*` — API routes: cron jobs, market search/refresh, integration status, invites
- `supabase/migrations` — schema plus security (RLS, triggers, RPCs)
- `supabase/scheduling.sql` — optional hourly pg_cron setup, run once by hand. It is not a migration because PGlite has no pg_cron. It is turned on via `/api/admin/scheduling`

## Non-negotiable rules
1. **Secrets stay on the server.** `TWELVE_DATA_API_KEY` and `SUPABASE_SERVICE_ROLE_KEY` are read only in `src/lib/server/env.ts` (`server-only`).
   - Never prefix them `NEXT_PUBLIC_`, never log them, and never put them in an error message. Twelve Data errors are redacted.
2. **Providers receive only public parameters:** symbols, currency codes, date ranges. Never names, balances or account details.
3. **History is append-only.** Valuation snapshots have no UPDATE policy. A correction is a new row with `supersedes_id`.
4. **Missing data is never zero.** Use `null` plus a reason (`ReturnResult.reason`, `AccountValue.status`). Don't invent history before the first snapshot.
5. **No double counting.**
   - Internal transfers are not income.
   - A buy or sell is not a deposit or withdrawal.
   - Pension contributions come only from `pension_contributions`.
   - Shared assets count once in the household view.
6. **Honest freshness.** Never label a price "live" unless the provider says so. Show delayed, close or stale.
7. **Demo mode is fully separate** (cookie `fw_demo=1` + localStorage). It never touches Supabase.
8. **Permissions are enforced in the DB** (`is_household_member`) and re-checked in API routes (`requireMember`). Never rely on UI checks.
9. No paid services, plan upgrades or unofficial scraping without explicit approval from the owner.

## Automation (salary-based contributions, standing orders)
- `src/lib/finance/automation.ts` `planAutomation()` is pure; the store runs it after load and whenever salaries, rules or pension settings change.
- Generated rows have deterministic ids (`detUuid`), so two tabs or two partners never create duplicates.
- Auto contributions use kind `auto`. An `actual` entry for the same month replaces them; `bookedContributions()` is what every flow calculation reads.
- Estimated balances are snapshots with `source: "estimate"` and `update_type: "auto_deposit"`. They are only added on top of real history, and never after a real update.
- Partially owned assets: `accounts.holding_pct` is the household's share; snapshots store the share in `value_*` and the full market value in `gross_value_original`.
- US benchmarks on the free plan come from ETFs (SPY/QQQ/DIA/IWM) and are labelled as such.

## Supabase gotchas (learned on the live project)
- New projects don't grant API roles access to tables created in SQL; migration 0003 grants them explicitly.
- pgcrypto lives in the `extensions` schema. Use built-in `sha256()` or schema-qualify.
- The built-in mailer only sends to team addresses, so partner invites are one-time links (`/api/household/invite`).
- Admin-generated links use the implicit flow (session in the URL hash); `/auth/accept` handles that.

## Conventions
- Money is in ILS unless stated otherwise. `fx_rate` means ILS per 1 unit of the currency. ILA (agorot) has `price_divisor = 100`.
- Wrap numbers in `.num` (LTR-isolated). Show gains and losses with arrow + sign + color, never color alone.
- Charts: use `Chart` + the presets in `components/charts/presets.ts`. Time axes run oldest→newest left-to-right; values sit on the right axis.
- Page files may export only the default component (Next.js rule). Put shared UI in `components/features/widgets.tsx`.
