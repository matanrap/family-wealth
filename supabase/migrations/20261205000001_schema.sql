-- FAMILY WEALTH — core schema (schema_version 1)
-- Money: numeric(20,4). Prices / rates / quantities: numeric(28,10). Never float.

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------- households
create table public.households (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(name) between 1 and 120),
  base_currency char(3) not null default 'ILS',
  schema_version int not null default 1,
  created_at timestamptz not null default now()
);

create table public.household_members (
  household_id uuid not null references public.households(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null default 'member' check (role in ('owner','member')),
  created_at timestamptz not null default now(),
  primary key (household_id, user_id)
);
create index on public.household_members(user_id);

create table public.owners (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  display_name text not null,
  color text not null default '#3B82F6',
  user_id uuid references auth.users(id) on delete set null,
  birth_year int check (birth_year between 1900 and 2100),
  retirement_age int check (retirement_age between 40 and 90),
  sort_order int not null default 0
);
create index on public.owners(household_id);

create table public.household_invitations (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  email text not null,
  owner_id uuid references public.owners(id) on delete set null,
  invited_by uuid not null references auth.users(id),
  token_hash text not null unique,
  expires_at timestamptz not null default now() + interval '7 days',
  accepted_at timestamptz,
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------- accounts / assets
create table public.accounts (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  name text not null check (length(name) between 1 and 120),
  category text not null check (category in ('bank','cash','savings','portfolio','fund','pension','study_fund','real_estate','vehicle','business','crypto','other')),
  subtype text,
  institution text,
  currency char(3) not null default 'ILS',
  ownership jsonb not null default '[]'::jsonb,
  liquidity text not null default 'immediate' check (liquidity in ('immediate','days','month','future_date','illiquid','pension')),
  liquidity_date date,
  opened_at date,
  closed_at date,
  status text not null default 'active' check (status in ('active','closed')),
  include_in_net_worth boolean not null default true,
  include_in_liquid boolean not null default true,
  include_in_home_equity boolean not null default false,
  planned_monthly_deposit numeric(20,4),
  includes_severance boolean not null default false,
  portfolio_mode text check (portfolio_mode in ('simple','advanced')),
  cash_target_pct numeric(7,4),
  color text,
  icon text,
  notes text,
  sort_order int not null default 0,
  created_at timestamptz not null default now(),
  check (closed_at is null or opened_at is null or closed_at >= opened_at),
  check (jsonb_typeof(ownership) = 'array')
);
create index on public.accounts(household_id);

create table public.valuation_snapshots (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  account_id uuid not null references public.accounts(id) on delete cascade,
  valuation_date date not null,
  entered_at timestamptz not null default now(),
  currency char(3) not null,
  value_original numeric(20,4) not null,
  fx_rate numeric(28,10) not null check (fx_rate > 0),
  fx_source text not null default 'manual' check (fx_source in ('boi','twelvedata','manual','base')),
  value_ils numeric(20,4) not null,
  cash_ils numeric(20,4),
  invested_ils numeric(20,4),
  liabilities_ils numeric(20,4),
  cash_breakdown jsonb,
  source text not null default 'manual' check (source in ('manual','auto','import','computed','estimate')),
  update_type text not null default 'regular' check (update_type in ('initial','regular','unchanged','correction','daily_auto')),
  supersedes_id uuid references public.valuation_snapshots(id) on delete set null,
  notes text,
  created_by uuid default auth.uid()
);
create index on public.valuation_snapshots(account_id, valuation_date);
create index on public.valuation_snapshots(household_id, valuation_date);
-- one automatic daily snapshot per account per day (idempotent cron re-runs)
create unique index valuation_snapshots_daily_auto_uniq on public.valuation_snapshots(account_id, valuation_date) where update_type = 'daily_auto';

create table public.liabilities (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  name text not null,
  type text not null check (type in ('bank_loan','interest_free','mortgage','car_loan','credit','private','other')),
  lender text,
  ownership jsonb not null default '[]'::jsonb,
  currency char(3) not null default 'ILS',
  original_amount numeric(20,4) not null default 0 check (original_amount >= 0),
  start_date date,
  end_date date,
  rate_type text not null default 'fixed' check (rate_type in ('fixed','prime','custom','none')),
  fixed_rate numeric(9,5),
  prime_spread numeric(9,5),
  indexation text not null default 'none' check (indexation in ('none','cpi','usd')),
  amortization text not null default 'spitzer' check (amortization in ('spitzer','equal_principal','bullet')),
  monthly_payment numeric(20,4),
  status text not null default 'active' check (status in ('active','closed')),
  include_in_net_worth boolean not null default true,
  notes text,
  created_at timestamptz not null default now()
);
create index on public.liabilities(household_id);

create table public.liability_balances (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  liability_id uuid not null references public.liabilities(id) on delete cascade,
  balance_date date not null,
  entered_at timestamptz not null default now(),
  balance numeric(20,4) not null check (balance >= 0),
  fx_rate numeric(28,10) not null default 1,
  balance_ils numeric(20,4) not null,
  source text not null default 'manual',
  supersedes_id uuid references public.liability_balances(id) on delete set null,
  notes text
);
create index on public.liability_balances(liability_id, balance_date);

-- ---------------------------------------------------------------- market data (shared, public data only)
create table public.securities (
  id uuid primary key default gen_random_uuid(),
  symbol text not null,
  name text not null,
  exchange text,
  mic_code text,
  isin text,
  local_id text,
  type text not null default 'stock' check (type in ('stock','etf','mutual_fund','bond','money_market','reit','option','crypto','index','other')),
  quote_currency text not null,
  currency char(3) not null,
  price_divisor numeric(12,4) not null default 1 check (price_divisor > 0),
  sector text,
  country text,
  region text,
  provider text not null default 'twelvedata' check (provider in ('twelvedata','manual')),
  created_at timestamptz not null default now(),
  -- identity = symbol + exchange (MIC) + quote currency, never ticker alone
  identity_key text generated always as (upper(symbol) || '|' || coalesce(mic_code, exchange, '') || '|' || quote_currency) stored unique
);
create index on public.securities(isin);

create table public.market_prices (
  security_id uuid primary key references public.securities(id) on delete cascade,
  price numeric(28,10) not null,
  change numeric(28,10),
  change_pct numeric(12,6),
  previous_close numeric(28,10),
  price_time timestamptz not null,
  fetched_at timestamptz not null default now(),
  is_market_open boolean,
  freshness text not null check (freshness in ('live','delayed','close','stale','manual')),
  source text not null default 'twelvedata'
);

create table public.market_price_history (
  security_id uuid not null references public.securities(id) on delete cascade,
  date date not null,
  close numeric(28,10) not null,
  source text not null default 'twelvedata',
  fetched_at timestamptz not null default now(),
  primary key (security_id, date)
);

create table public.exchange_rates (
  currency char(3) not null,
  rate_date date not null,
  rate numeric(28,10) not null check (rate > 0), -- ILS per 1 unit (unit-normalized)
  source text not null check (source in ('boi','twelvedata','manual')),
  fetched_at timestamptz not null default now(),
  primary key (currency, rate_date, source)
);

create table public.interest_rate_history (
  date date not null,
  rate numeric(9,5) not null,
  source text not null default 'boi',
  fetched_at timestamptz not null default now(),
  primary key (date, source)
);

create table public.interest_rate_state (
  id int primary key default 1 check (id = 1),
  current_rate numeric(9,5),
  next_decision_date date,
  last_published timestamptz,
  fetched_at timestamptz
);

create table public.market_indices (
  key text primary key,
  symbol text not null,
  name text not null,
  kind text not null check (kind in ('index','etf','fx','crypto')),
  currency text,
  tracks text,
  enabled boolean not null default true,
  sort_order int not null default 0
);

create table public.market_quotes (
  key text primary key references public.market_indices(key) on delete cascade,
  price numeric(28,10) not null,
  change numeric(28,10),
  change_pct numeric(12,6),
  price_time timestamptz not null,
  fetched_at timestamptz not null default now(),
  is_market_open boolean,
  freshness text not null,
  history jsonb
);

create table public.corporate_actions (
  id uuid primary key default gen_random_uuid(),
  security_id uuid not null references public.securities(id) on delete cascade,
  kind text not null check (kind in ('dividend','split')),
  ex_date date not null,
  amount numeric(28,10),
  ratio_from numeric(18,8),
  ratio_to numeric(18,8),
  source text not null default 'twelvedata',
  fetched_at timestamptz not null default now(),
  unique (security_id, kind, ex_date)
);

-- ---------------------------------------------------------------- portfolios
create table public.holdings (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  portfolio_id uuid not null references public.accounts(id) on delete cascade,
  security_id uuid not null references public.securities(id),
  quantity numeric(28,10) not null default 0,
  avg_cost numeric(28,10) not null default 0,
  cost_basis numeric(20,4) not null default 0,
  realized_pnl numeric(20,4) not null default 0,
  dividends numeric(20,4) not null default 0,
  fees numeric(20,4) not null default 0,
  taxes numeric(20,4) not null default 0,
  manual_price numeric(28,10),
  manual_price_date date,
  benchmark text,
  notes text,
  unique (portfolio_id, security_id)
);
create index on public.holdings(household_id);
create index on public.holdings(security_id);

create table public.cash_balances (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  portfolio_id uuid not null references public.accounts(id) on delete cascade,
  currency char(3) not null,
  amount numeric(20,4) not null default 0,
  unsettled numeric(20,4) not null default 0,
  updated_at timestamptz not null default now(),
  unique (portfolio_id, currency)
);

create table public.transactions (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  date date not null,
  type text not null check (type in ('deposit','withdrawal','transfer','buy','sell','dividend','interest','fee','management_fee','tax','fx_conversion','security_transfer_in','security_transfer_out','adjustment','split','contribution_employee','contribution_employer','contribution_severance','asset_purchase','asset_sale','loan_payment')),
  amount numeric(20,4) not null,
  currency char(3) not null default 'ILS',
  fx_rate numeric(28,10) not null default 1,
  amount_ils numeric(20,4) not null,
  account_id uuid references public.accounts(id) on delete cascade,
  source_account_id uuid references public.accounts(id) on delete set null,
  target_account_id uuid references public.accounts(id) on delete set null,
  liability_id uuid references public.liabilities(id) on delete set null,
  security_id uuid references public.securities(id),
  quantity numeric(28,10),
  price numeric(28,10),
  fee numeric(20,4),
  interest_part numeric(20,4),
  to_currency char(3),
  to_amount numeric(20,4),
  notes text,
  created_at timestamptz not null default now(),
  check (type = 'adjustment' or amount >= 0)
);
create index on public.transactions(household_id, date);
create index on public.transactions(account_id);

create table public.watchlists (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  security_id uuid not null references public.securities(id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (household_id, security_id)
);

-- ---------------------------------------------------------------- monthly / pension / goals
create table public.monthly_financial_records (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  month char(7) not null check (month ~ '^\d{4}-\d{2}$'),
  owner_id uuid references public.owners(id) on delete cascade,
  net_income numeric(20,4),
  other_income numeric(20,4),
  expenses numeric(20,4),
  savings_override numeric(20,4),
  passive_income numeric(20,4),
  gifts numeric(20,4),
  other_external numeric(20,4),
  one_off numeric(20,4),
  notes text,
  status text not null default 'open' check (status in ('open','closed')),
  closed_at timestamptz
);
create unique index monthly_records_uniq on public.monthly_financial_records(household_id, month, coalesce(owner_id, '00000000-0000-0000-0000-000000000000'::uuid));

create table public.pension_accounts (
  account_id uuid primary key references public.accounts(id) on delete cascade,
  household_id uuid not null references public.households(id) on delete cascade,
  product_type text not null check (product_type in ('pension','managers_insurance','provident','study_fund','investment_provident')),
  track text,
  base_salary numeric(20,4),
  insured_salary numeric(20,4),
  employee_pct numeric(7,4),
  employer_pct numeric(7,4),
  severance_pct numeric(7,4),
  fee_deposit_pct numeric(7,4),
  fee_balance_pct numeric(7,4),
  insurance_cost numeric(20,4),
  expected_return_pct numeric(7,4)
);

create table public.pension_contributions (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  account_id uuid not null references public.accounts(id) on delete cascade,
  month char(7) not null check (month ~ '^\d{4}-\d{2}$'),
  salary numeric(20,4),
  employee numeric(20,4) not null default 0,
  employer numeric(20,4) not null default 0,
  severance numeric(20,4) not null default 0,
  kind text not null default 'actual' check (kind in ('actual','expected')),
  notes text,
  unique (account_id, month, kind)
);

create table public.financial_goals (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  name text not null,
  icon text not null default 'Target',
  color text not null default '#F59E0B',
  kind text not null default 'reserved' check (kind in ('reserved','net_worth','liquid_net_worth')),
  target_amount numeric(20,4) not null check (target_amount > 0),
  target_date date,
  monthly_plan numeric(20,4),
  priority int not null default 3,
  owner_id uuid references public.owners(id) on delete set null,
  status text not null default 'active' check (status in ('active','achieved','paused')),
  achieved_at date,
  notes text
);

create table public.goal_allocations (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  goal_id uuid not null references public.financial_goals(id) on delete cascade,
  account_id uuid not null references public.accounts(id) on delete cascade,
  pct numeric(7,4) not null check (pct > 0 and pct <= 100),
  unique (goal_id, account_id)
);

create table public.forecast_scenarios (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  name text not null,
  params jsonb not null
);

create table public.user_settings (
  household_id uuid primary key references public.households(id) on delete cascade,
  settings jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

-- ---------------------------------------------------------------- operations / observability
create table public.provider_usage (
  provider text not null,
  day date not null,
  credits_used int not null default 0,
  requests int not null default 0,
  failures int not null default 0,
  cache_hits int not null default 0,
  last_minute_window timestamptz,
  minute_credits int not null default 0,
  updated_at timestamptz not null default now(),
  primary key (provider, day)
);

create table public.provider_sync_logs (
  id bigserial primary key,
  provider text not null,
  job text not null,
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  status text not null check (status in ('running','ok','partial','error','skipped','rate_limited')),
  credits int not null default 0,
  items int not null default 0,
  message text -- never contains balances or personal data
);
create index on public.provider_sync_logs(provider, started_at desc);

create table public.scheduled_jobs (
  job text primary key,
  enabled boolean not null default true,
  interval_minutes int not null,
  last_run_at timestamptz,
  last_status text,
  locked_until timestamptz,
  settings jsonb not null default '{}'::jsonb
);

create table public.audit_logs (
  id bigserial primary key,
  household_id uuid not null references public.households(id) on delete cascade,
  at timestamptz not null default now(),
  actor uuid default auth.uid(),
  action text not null,
  entity text not null,
  entity_id uuid,
  summary text not null
);
create index on public.audit_logs(household_id, at desc);

-- seeds for the market overview catalog (symbols verified against Twelve Data docs; availability depends on plan)
insert into public.market_indices(key, symbol, name, kind, currency, tracks, sort_order) values
  ('USDILS', 'USD/ILS', 'דולר–שקל', 'fx', 'ILS', null, 1),
  ('EURILS', 'EUR/ILS', 'אירו–שקל', 'fx', 'ILS', null, 2),
  ('GBPILS', 'GBP/ILS', 'ליש״ט–שקל', 'fx', 'ILS', null, 3),
  ('SPX', 'SPX', 'S&P 500', 'index', 'USD', null, 4),
  ('NDX', 'NDX', 'Nasdaq 100', 'index', 'USD', null, 5),
  ('DJI', 'DJI', 'Dow Jones', 'index', 'USD', null, 6),
  ('SPY', 'SPY', 'SPDR S&P 500 ETF', 'etf', 'USD', 'S&P 500', 7),
  ('QQQ', 'QQQ', 'Invesco QQQ ETF', 'etf', 'USD', 'Nasdaq 100', 8),
  ('BTCUSD', 'BTC/USD', 'ביטקוין', 'crypto', 'USD', null, 9)
on conflict do nothing;

insert into public.scheduled_jobs(job, interval_minutes) values
  ('market_prices', 60), ('market_fx', 60), ('boi_rates', 1440), ('boi_interest', 1440), ('daily_snapshot', 1440), ('market_overview', 60)
on conflict do nothing;
