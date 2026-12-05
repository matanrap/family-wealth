# Data model

All household tables have `household_id` and RLS: `is_household_member(household_id)`. The source of truth is
`supabase/migrations/20261205000001_schema.sql` (tables) and `…000002_security.sql` (RLS, triggers, RPCs).
TypeScript mirrors live in `src/lib/domain/types.ts`.

## Identity & access
| Table | Purpose |
|---|---|
| `households` | One per family |
| `household_members` | `user_id` ↔ household, role `owner`/`member` |
| `owners` | People whose wealth is tracked (Matan, Liron). Optionally linked to a `user_id` |
| `household_invitations` | Partner invites. Only a SHA-256 of the token is stored. Single use, expiring |
| `user_settings` | Per-household settings (FX source, prime spread, alert thresholds, watchlist…) |
| `audit_logs` | Row-level audit written by the `audit_row()` trigger on sensitive tables |

## Assets & history
| Table | Notes |
|---|---|
| `accounts` | Every asset: bank, cash, savings, portfolio, fund, pension, study_fund, crypto, real_estate, vehicle, business, other.<br>`ownership` jsonb `[{owner_id,pct}]` (sums to 100), liquidity, `portfolio_mode` simple/advanced, `includes_severance` |
| `valuation_snapshots` | **Append-only.** `valuation_date` (true-for date) and `entered_at` (typed-at).<br>Original currency + `fx_rate` + `fx_source` + `value_ils`. Portfolio components `cash_ils`/`invested_ils`/`liabilities_ils` + `cash_breakdown`.<br>`update_type` initial/regular/unchanged/correction/daily_auto. `supersedes_id` for corrections. Partial unique index: one `daily_auto` per account per day |
| `transactions` | External & internal flows and trades. `amount` always positive; direction from type + source/target.<br>Loan payments carry `interest_part`; FX conversions carry `to_currency`/`to_amount` |
| `liabilities` / `liability_balances` | Loans with rate type (fixed/prime±spread/custom/none) and amortization. Balances are append-only snapshots |
| `holdings` / `cash_balances` | Advanced portfolios: average-cost positions and per-currency cash. Changed only via the `apply_portfolio_transaction` RPC |
| `monthly_financial_records` | Income, expenses, passive income, gifts, one-offs and open/closed status, per month (household or owner level) |
| `pension_accounts` / `pension_contributions` | Product details (rates, fees) and actual/expected monthly contributions |
| `financial_goals` / `goal_allocations` | Goals; earmarks (% of an account) with a ≤100% trigger across active reserved goals |
| `forecast_scenarios` | Saved projection parameters |

## Market data (read-only for users; written by server jobs using the service role)
| Table | Notes |
|---|---|
| `securities` | Generated `identity_key` (symbol + mic) unique. `quote_currency` vs `currency`, plus `price_divisor` (ILA → ILS) |
| `market_prices` | Latest price per security, `price_time` (provider) vs `fetched_at`, `freshness` |
| `market_price_history` | Daily closes (for sparklines and FX attribution) |
| `exchange_rates` | `(currency, rate_date, source)` unique; sources `boi` / `twelvedata` / `manual` |
| `interest_rate_history`, `interest_rate_state` | BOI policy rate history; current rate + next decision date |
| `market_indices`, `market_quotes` | Configurable market-overview items (FX, indices via ETFs, BTC) |
| `corporate_actions` | Dividends and splits |
| `provider_usage`, `provider_sync_logs`, `scheduled_jobs` | Credit accounting per day/minute, sync log, job locks/schedule |

## RPCs (security definer, membership-checked)
- `bootstrap_household(name, owners)` — first-run setup. The caller becomes owner.
- `accept_invitation(token)` — validates the hashed token, its expiry and the email, then adds the member.
- `save_valuation_batch(household, snapshots, transactions, liability_balances)` — the quick update, written atomically.
- `apply_portfolio_transaction(household, tx, holdings, cash)` — a trade plus the resulting positions, written atomically.

## Cross-household protection
- RLS on every table.
- Triggers `ensure_account_household` / `ensure_liability_household` reject rows that point at another household's account.
- `npm run verify:sql` tests this end-to-end in PGlite.
