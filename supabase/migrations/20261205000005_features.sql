-- Partial asset ownership, pension tracks, salaries and automatic deposits.

-- 1) Partial ownership: the household holds only part of an asset (e.g. 1/3 of an apartment).
--    Snapshots keep the household's value in value_original and the full market value in gross_value_original.
alter table public.accounts add column holding_pct numeric(9,5) not null default 100 check (holding_pct > 0 and holding_pct <= 100);
alter table public.valuation_snapshots add column gross_value_original numeric(20,4);
alter table public.valuation_snapshots drop constraint if exists valuation_snapshots_update_type_check;
alter table public.valuation_snapshots add constraint valuation_snapshots_update_type_check
  check (update_type in ('initial','regular','unchanged','correction','daily_auto','auto_deposit'));

-- 2) Pension: investment tracks with a split (e.g. 40% equities / 60% general), whose salary, and automation.
alter table public.pension_accounts add column tracks jsonb not null default '[]'::jsonb check (jsonb_typeof(tracks) = 'array');
alter table public.pension_accounts add column owner_id uuid references public.owners(id) on delete set null;
alter table public.pension_accounts add column auto_contributions boolean not null default false;
alter table public.pension_accounts add column auto_start_month char(7) check (auto_start_month ~ '^\d{4}-\d{2}$');
alter table public.pension_contributions drop constraint if exists pension_contributions_kind_check;
alter table public.pension_contributions add constraint pension_contributions_kind_check check (kind in ('actual','expected','auto'));

-- 3) Gross monthly salary per person, effective from a month (history kept).
create table public.salary_profiles (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  owner_id uuid not null references public.owners(id) on delete cascade,
  gross_monthly numeric(20,4) not null check (gross_monthly >= 0),
  effective_from char(7) not null check (effective_from ~ '^\d{4}-\d{2}$'),
  notes text,
  created_at timestamptz not null default now(),
  unique (owner_id, effective_from)
);
create index on public.salary_profiles(household_id);

-- 4) Recurring deposits (standing orders) into an account, optionally from another household account.
create table public.recurring_rules (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  name text not null check (length(name) between 1 and 120),
  account_id uuid not null references public.accounts(id) on delete cascade,
  source_account_id uuid references public.accounts(id) on delete set null,
  amount numeric(20,4) not null check (amount > 0),
  day_of_month int not null default 1 check (day_of_month between 1 and 28),
  start_month char(7) not null check (start_month ~ '^\d{4}-\d{2}$'),
  end_month char(7) check (end_month ~ '^\d{4}-\d{2}$'),
  update_balance boolean not null default true,
  active boolean not null default true,
  notes text,
  created_at timestamptz not null default now(),
  check (source_account_id is null or source_account_id <> account_id)
);
create index on public.recurring_rules(household_id);
alter table public.transactions add column recurring_rule_id uuid references public.recurring_rules(id) on delete set null;

-- RLS, cross-household guards, audit, privileges
do $$
declare t text;
begin
  foreach t in array array['salary_profiles','recurring_rules'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy %I on public.%I for select to authenticated using (public.is_household_member(household_id))', t || '_select', t);
    execute format('create policy %I on public.%I for insert to authenticated with check (public.is_household_member(household_id))', t || '_insert', t);
    execute format('create policy %I on public.%I for update to authenticated using (public.is_household_member(household_id)) with check (public.is_household_member(household_id))', t || '_update', t);
    execute format('create policy %I on public.%I for delete to authenticated using (public.is_household_member(household_id))', t || '_delete', t);
    execute format('create trigger %I after insert or update or delete on public.%I for each row execute function public.audit_row()', t || '_audit', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
    execute format('grant all on public.%I to service_role', t);
    execute format('revoke all on public.%I from anon', t);
  end loop;
end $$;

create or replace function public.ensure_owner_household()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from public.owners o where o.id = new.owner_id and o.household_id = new.household_id) then
    raise exception 'owner belongs to another household' using errcode = '42501';
  end if;
  return new;
end $$;
create trigger salary_profiles_owner_household before insert or update on public.salary_profiles for each row execute function public.ensure_owner_household();

create or replace function public.ensure_rule_household()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from public.accounts a where a.id = new.account_id and a.household_id = new.household_id)
     or (new.source_account_id is not null and not exists (select 1 from public.accounts a where a.id = new.source_account_id and a.household_id = new.household_id)) then
    raise exception 'account belongs to another household' using errcode = '42501';
  end if;
  return new;
end $$;
create trigger recurring_rules_household before insert or update on public.recurring_rules for each row execute function public.ensure_rule_household();

create or replace function public.ensure_pension_owner_household()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.owner_id is not null and not exists (select 1 from public.owners o where o.id = new.owner_id and o.household_id = new.household_id) then
    raise exception 'owner belongs to another household' using errcode = '42501';
  end if;
  return new;
end $$;
create trigger pension_accounts_owner_household before insert or update on public.pension_accounts for each row execute function public.ensure_pension_owner_household();

-- Quick update RPC: now also stores gross_value_original and recurring_rule_id.
create or replace function public.save_valuation_batch(p_household uuid, p_snapshots jsonb, p_transactions jsonb, p_liability_balances jsonb default '[]'::jsonb)
returns int language plpgsql security invoker set search_path = public as $$
declare n int := 0;
begin
  if not public.is_household_member(p_household) then raise exception 'forbidden' using errcode = '42501'; end if;
  insert into public.valuation_snapshots(id, household_id, account_id, valuation_date, currency, value_original, gross_value_original, fx_rate, fx_source, value_ils,
    cash_ils, invested_ils, liabilities_ils, cash_breakdown, source, update_type, supersedes_id, notes)
  select coalesce((s->>'id')::uuid, gen_random_uuid()), p_household, (s->>'account_id')::uuid, (s->>'valuation_date')::date, s->>'currency',
    (s->>'value_original')::numeric, (s->>'gross_value_original')::numeric, (s->>'fx_rate')::numeric, coalesce(s->>'fx_source','manual'), (s->>'value_ils')::numeric,
    (s->>'cash_ils')::numeric, (s->>'invested_ils')::numeric, (s->>'liabilities_ils')::numeric, s->'cash_breakdown',
    coalesce(s->>'source','manual'), coalesce(s->>'update_type','regular'), (s->>'supersedes_id')::uuid, s->>'notes'
  from jsonb_array_elements(p_snapshots) s;
  get diagnostics n = row_count;

  insert into public.transactions(id, household_id, date, type, amount, currency, fx_rate, amount_ils, account_id, source_account_id, target_account_id, notes, recurring_rule_id)
  select coalesce((t->>'id')::uuid, gen_random_uuid()), p_household, (t->>'date')::date, t->>'type', (t->>'amount')::numeric, coalesce(t->>'currency','ILS'),
    coalesce((t->>'fx_rate')::numeric, 1), (t->>'amount_ils')::numeric, (t->>'account_id')::uuid, (t->>'source_account_id')::uuid, (t->>'target_account_id')::uuid, t->>'notes',
    (t->>'recurring_rule_id')::uuid
  from jsonb_array_elements(p_transactions) t;

  insert into public.liability_balances(id, household_id, liability_id, balance_date, balance, fx_rate, balance_ils, source, supersedes_id, notes)
  select coalesce((b->>'id')::uuid, gen_random_uuid()), p_household, (b->>'liability_id')::uuid, (b->>'balance_date')::date, (b->>'balance')::numeric,
    coalesce((b->>'fx_rate')::numeric, 1), (b->>'balance_ils')::numeric, coalesce(b->>'source','manual'), (b->>'supersedes_id')::uuid, b->>'notes'
  from jsonb_array_elements(p_liability_balances) b;
  return n;
end $$;
