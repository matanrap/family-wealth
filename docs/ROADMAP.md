# Roadmap

## Done (v1)
- [x] Financial engine:
  - net worth, flows, gains, MD/TWR/XIRR, reconciliation, FX attribution, loans, forecasts, goals, average-cost portfolios.
  - 59 unit tests.
- [x] Supabase schema, RLS, cross-household triggers, atomic RPCs and audit. PGlite verification script.
- [x] Twelve Data provider:
  - key sent in a header and redacted from errors.
  - batching, dedupe, caching, quota/credit manager with reserve, backoff, TASE calendar, ILA handling.
- [x] Bank of Israel provider: policy rate, representative rates (unit-normalized) and SDMX history. Tested against recorded real responses.
- [x] Scheduled jobs (`/api/cron/[job]`) with locks and sync logs. Idempotent daily auto-snapshots.
- [x] All screens:
  - overview, net worth, accounts and account history, investments and portfolio management.
  - pension, liabilities, monthly savings, goals, forecasts and simulators.
  - reports, markets, settings (backup/restore/encrypted, data & integrations, invite, audit).
- [x] Quick update: common or per-asset date, flows, portfolio components, FX, liabilities, draft, CSV import, preview, undo.
- [x] Demo mode with a consistent 35-month simulation. Live public BOI data appears in demo too.
- [x] Auth: login, password reset, partner invite. No public signup.
- [x] Playwright E2E on desktop and mobile, in demo mode.

## Next — needs the owner's accounts and keys
- [ ] Create the Supabase project, run the migrations and disable public signup (docs/SETUP_HE.md).
- [ ] Set the Vercel env vars, including `TWELVE_DATA_API_KEY`, and deploy.
- [ ] With a real key, verify:
  - what the free plan covers for TASE (XTAE).
  - the real credit weights per endpoint.
  - US symbols.
- [ ] Turn on hourly scheduling with Supabase pg_cron + pg_net (`supabase/scheduling.sql`, then the button in Settings → Data).
- [ ] Run a security pass on the deployed instance (RLS via the REST API using two test users) before real data goes in.

## Later
- [ ] Rename the household from settings (cloud).
- [ ] Per-owner monthly records UI (the engine already supports them).
- [ ] Benchmarks per holding (compare to an index ETF).
- [ ] CPI-indexed loans (indexation field already stored).
- [ ] Dividend and split sync from Twelve Data into `corporate_actions`, with automatic split transactions.
- [ ] PWA / offline read-only cache.
- [ ] Real XLSX export (CSV with BOM is used today and opens in Excel).
