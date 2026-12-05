-- FAMILY WEALTH — Row Level Security, integrity triggers, atomic RPCs.
-- Principle: every household row is visible only to members of that household.
-- Market data tables hold public data only; clients may read, only the server
-- (service role, used by cron routes) may write.

-- ---------------------------------------------------------------- helpers
create or replace function public.is_household_member(hid uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.household_members m where m.household_id = hid and m.user_id = auth.uid());
$$;

create or replace function public.is_household_owner(hid uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.household_members m where m.household_id = hid and m.user_id = auth.uid() and m.role = 'owner');
$$;

revoke all on function public.is_household_member(uuid) from public;
grant execute on function public.is_household_member(uuid) to authenticated;
revoke all on function public.is_household_owner(uuid) from public;
grant execute on function public.is_household_owner(uuid) to authenticated;

-- ---------------------------------------------------------------- RLS: household-scoped tables
do $$
declare t text;
begin
  foreach t in array array[
    'owners','accounts','liabilities','liability_balances','holdings','cash_balances','transactions','watchlists',
    'monthly_financial_records','pension_accounts','pension_contributions','financial_goals','goal_allocations',
    'forecast_scenarios','user_settings'
  ] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy %I on public.%I for select to authenticated using (public.is_household_member(household_id))', t || '_select', t);
    execute format('create policy %I on public.%I for insert to authenticated with check (public.is_household_member(household_id))', t || '_insert', t);
    execute format('create policy %I on public.%I for update to authenticated using (public.is_household_member(household_id)) with check (public.is_household_member(household_id))', t || '_update', t);
    execute format('create policy %I on public.%I for delete to authenticated using (public.is_household_member(household_id))', t || '_delete', t);
  end loop;
end $$;

-- Snapshots are append-only: no UPDATE policy (corrections are new rows that supersede).
alter table public.valuation_snapshots enable row level security;
create policy valuation_snapshots_select on public.valuation_snapshots for select to authenticated using (public.is_household_member(household_id));
create policy valuation_snapshots_insert on public.valuation_snapshots for insert to authenticated with check (public.is_household_member(household_id));
create policy valuation_snapshots_delete on public.valuation_snapshots for delete to authenticated using (public.is_household_member(household_id));

alter table public.households enable row level security;
create policy households_select on public.households for select to authenticated using (public.is_household_member(id));
create policy households_update on public.households for update to authenticated using (public.is_household_owner(id)) with check (public.is_household_owner(id));

alter table public.household_members enable row level security;
create policy members_select on public.household_members for select to authenticated using (public.is_household_member(household_id));

alter table public.household_invitations enable row level security;
create policy invitations_select on public.household_invitations for select to authenticated using (public.is_household_owner(household_id));

alter table public.audit_logs enable row level security;
create policy audit_select on public.audit_logs for select to authenticated using (public.is_household_member(household_id));

-- ---------------------------------------------------------------- RLS: public market data (read-only for users)
do $$
declare t text;
begin
  foreach t in array array[
    'securities','market_prices','market_price_history','exchange_rates','interest_rate_history','interest_rate_state',
    'market_indices','market_quotes','corporate_actions','provider_usage','provider_sync_logs','scheduled_jobs'
  ] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy %I on public.%I for select to authenticated using (true)', t || '_read', t);
  end loop;
end $$;
-- users may add a security they found through the server search route
create policy securities_insert on public.securities for insert to authenticated with check (true);

-- ---------------------------------------------------------------- cross-household integrity
create or replace function public.ensure_account_household()
returns trigger language plpgsql security definer set search_path = public as $$
declare cols text[] := tg_argv; c text; v uuid;
begin
  foreach c in array cols loop
    execute format('select ($1).%I', c) into v using new;
    if v is not null and not exists (select 1 from public.accounts a where a.id = v and a.household_id = new.household_id) then
      raise exception 'account % does not belong to household', v using errcode = '42501';
    end if;
  end loop;
  return new;
end $$;

create trigger snapshots_household before insert or update on public.valuation_snapshots for each row execute function public.ensure_account_household('account_id');
create trigger tx_household before insert or update on public.transactions for each row execute function public.ensure_account_household('account_id','source_account_id','target_account_id');
create trigger holdings_household before insert or update on public.holdings for each row execute function public.ensure_account_household('portfolio_id');
create trigger cash_household before insert or update on public.cash_balances for each row execute function public.ensure_account_household('portfolio_id');
create trigger pension_acc_household before insert or update on public.pension_accounts for each row execute function public.ensure_account_household('account_id');
create trigger pension_contrib_household before insert or update on public.pension_contributions for each row execute function public.ensure_account_household('account_id');
create trigger goal_alloc_household before insert or update on public.goal_allocations for each row execute function public.ensure_account_household('account_id');

create or replace function public.ensure_liability_household()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from public.liabilities l where l.id = new.liability_id and l.household_id = new.household_id) then
    raise exception 'liability does not belong to household' using errcode = '42501';
  end if;
  return new;
end $$;
create trigger liab_bal_household before insert or update on public.liability_balances for each row execute function public.ensure_liability_household();

-- goal allocations: one account cannot be earmarked >100% across reserved goals
create or replace function public.check_goal_allocation()
returns trigger language plpgsql as $$
declare total numeric;
begin
  select coalesce(sum(ga.pct), 0) into total
  from public.goal_allocations ga join public.financial_goals g on g.id = ga.goal_id
  where ga.account_id = new.account_id and g.kind = 'reserved' and g.status <> 'achieved' and ga.id <> new.id;
  if total + new.pct > 100.0001 then
    raise exception 'ההקצאה לחשבון חורגת מ-100%% (הוקצו כבר %)', total using errcode = '23514';
  end if;
  return new;
end $$;
create trigger goal_alloc_limit before insert or update on public.goal_allocations for each row execute function public.check_goal_allocation();

-- ---------------------------------------------------------------- audit (no amounts in summaries)
create or replace function public.audit_row()
returns trigger language plpgsql security definer set search_path = public as $$
declare r record; hid uuid; eid uuid;
begin
  if tg_op = 'DELETE' then r := old; else r := new; end if;
  hid := r.household_id;
  begin eid := r.id; exception when others then eid := null; end;
  insert into public.audit_logs(household_id, action, entity, entity_id, summary)
  values (hid, lower(tg_op), tg_table_name, eid, tg_table_name || ' ' || lower(tg_op));
  return null;
end $$;

do $$
declare t text;
begin
  foreach t in array array['accounts','valuation_snapshots','liabilities','liability_balances','transactions','holdings','monthly_financial_records','financial_goals','pension_contributions'] loop
    execute format('create trigger %I after insert or update or delete on public.%I for each row execute function public.audit_row()', t || '_audit', t);
  end loop;
end $$;

-- ---------------------------------------------------------------- RPCs (atomic operations)

-- First-run: creates the household for the signed-in user (only if they have none).
create or replace function public.bootstrap_household(p_name text, p_owners jsonb)
returns uuid language plpgsql security definer set search_path = public as $$
declare hid uuid; o jsonb; i int := 0; first_owner boolean := true;
begin
  if auth.uid() is null then raise exception 'not authenticated' using errcode = '42501'; end if;
  if exists (select 1 from public.household_members where user_id = auth.uid()) then
    raise exception 'user already belongs to a household' using errcode = '23505';
  end if;
  insert into public.households(name) values (p_name) returning id into hid;
  insert into public.household_members(household_id, user_id, role) values (hid, auth.uid(), 'owner');
  for o in select * from jsonb_array_elements(p_owners) loop
    insert into public.owners(household_id, display_name, color, user_id, sort_order)
    values (hid, o->>'display_name', coalesce(o->>'color', '#3B82F6'), case when first_owner then auth.uid() else null end, i);
    first_owner := false; i := i + 1;
  end loop;
  insert into public.user_settings(household_id, settings) values (hid, '{}'::jsonb);
  return hid;
end $$;

-- Accepts an invitation (token sent by email); joins the household and links the owner profile.
create or replace function public.accept_invitation(p_token text)
returns uuid language plpgsql security definer set search_path = public as $$
declare inv public.household_invitations;
begin
  if auth.uid() is null then raise exception 'not authenticated' using errcode = '42501'; end if;
  select * into inv from public.household_invitations
   where token_hash = encode(digest(p_token, 'sha256'), 'hex') and accepted_at is null and expires_at > now();
  if inv.id is null then raise exception 'invalid or expired invitation' using errcode = '42501'; end if;
  if lower(inv.email) <> lower((select email from auth.users where id = auth.uid())) then
    raise exception 'invitation was sent to another email' using errcode = '42501';
  end if;
  insert into public.household_members(household_id, user_id, role) values (inv.household_id, auth.uid(), 'member') on conflict do nothing;
  if inv.owner_id is not null then update public.owners set user_id = auth.uid() where id = inv.owner_id and household_id = inv.household_id; end if;
  update public.household_invitations set accepted_at = now() where id = inv.id;
  return inv.household_id;
end $$;

-- Quick balance update: all snapshots + flows in one transaction (all or nothing).
create or replace function public.save_valuation_batch(p_household uuid, p_snapshots jsonb, p_transactions jsonb, p_liability_balances jsonb default '[]'::jsonb)
returns int language plpgsql security invoker set search_path = public as $$
declare n int := 0;
begin
  if not public.is_household_member(p_household) then raise exception 'forbidden' using errcode = '42501'; end if;
  insert into public.valuation_snapshots(id, household_id, account_id, valuation_date, currency, value_original, fx_rate, fx_source, value_ils,
    cash_ils, invested_ils, liabilities_ils, cash_breakdown, source, update_type, supersedes_id, notes)
  select coalesce((s->>'id')::uuid, gen_random_uuid()), p_household, (s->>'account_id')::uuid, (s->>'valuation_date')::date, s->>'currency',
    (s->>'value_original')::numeric, (s->>'fx_rate')::numeric, coalesce(s->>'fx_source','manual'), (s->>'value_ils')::numeric,
    (s->>'cash_ils')::numeric, (s->>'invested_ils')::numeric, (s->>'liabilities_ils')::numeric, s->'cash_breakdown',
    coalesce(s->>'source','manual'), coalesce(s->>'update_type','regular'), (s->>'supersedes_id')::uuid, s->>'notes'
  from jsonb_array_elements(p_snapshots) s;
  get diagnostics n = row_count;

  insert into public.transactions(id, household_id, date, type, amount, currency, fx_rate, amount_ils, account_id, source_account_id, target_account_id, notes)
  select coalesce((t->>'id')::uuid, gen_random_uuid()), p_household, (t->>'date')::date, t->>'type', (t->>'amount')::numeric, coalesce(t->>'currency','ILS'),
    coalesce((t->>'fx_rate')::numeric, 1), (t->>'amount_ils')::numeric, (t->>'account_id')::uuid, (t->>'source_account_id')::uuid, (t->>'target_account_id')::uuid, t->>'notes'
  from jsonb_array_elements(p_transactions) t;

  insert into public.liability_balances(id, household_id, liability_id, balance_date, balance, fx_rate, balance_ils, source, supersedes_id, notes)
  select coalesce((b->>'id')::uuid, gen_random_uuid()), p_household, (b->>'liability_id')::uuid, (b->>'balance_date')::date, (b->>'balance')::numeric,
    coalesce((b->>'fx_rate')::numeric, 1), (b->>'balance_ils')::numeric, coalesce(b->>'source','manual'), (b->>'supersedes_id')::uuid, b->>'notes'
  from jsonb_array_elements(p_liability_balances) b;
  return n;
end $$;

-- Portfolio transaction (advanced mode): the transaction row and the resulting
-- holdings / cash rows (computed by the shared engine) are written atomically.
create or replace function public.apply_portfolio_transaction(p_household uuid, p_tx jsonb, p_holdings jsonb, p_cash jsonb)
returns void language plpgsql security invoker set search_path = public as $$
begin
  if not public.is_household_member(p_household) then raise exception 'forbidden' using errcode = '42501'; end if;

  insert into public.transactions(id, household_id, date, type, amount, currency, fx_rate, amount_ils, account_id, source_account_id, target_account_id,
    security_id, quantity, price, fee, to_currency, to_amount, notes)
  values ((p_tx->>'id')::uuid, p_household, (p_tx->>'date')::date, p_tx->>'type', (p_tx->>'amount')::numeric, p_tx->>'currency', (p_tx->>'fx_rate')::numeric,
    (p_tx->>'amount_ils')::numeric, (p_tx->>'account_id')::uuid, (p_tx->>'source_account_id')::uuid, (p_tx->>'target_account_id')::uuid,
    (p_tx->>'security_id')::uuid, (p_tx->>'quantity')::numeric, (p_tx->>'price')::numeric, (p_tx->>'fee')::numeric, p_tx->>'to_currency',
    (p_tx->>'to_amount')::numeric, p_tx->>'notes');

  insert into public.holdings(id, household_id, portfolio_id, security_id, quantity, avg_cost, cost_basis, realized_pnl, dividends, fees, taxes)
  select (h->>'id')::uuid, p_household, (h->>'portfolio_id')::uuid, (h->>'security_id')::uuid, (h->>'quantity')::numeric, (h->>'avg_cost')::numeric,
    (h->>'cost_basis')::numeric, (h->>'realized_pnl')::numeric, (h->>'dividends')::numeric, (h->>'fees')::numeric, (h->>'taxes')::numeric
  from jsonb_array_elements(p_holdings) h
  on conflict (portfolio_id, security_id) do update set quantity = excluded.quantity, avg_cost = excluded.avg_cost, cost_basis = excluded.cost_basis,
    realized_pnl = excluded.realized_pnl, dividends = excluded.dividends, fees = excluded.fees, taxes = excluded.taxes;

  insert into public.cash_balances(id, household_id, portfolio_id, currency, amount, unsettled, updated_at)
  select (c->>'id')::uuid, p_household, (c->>'portfolio_id')::uuid, c->>'currency', (c->>'amount')::numeric, coalesce((c->>'unsettled')::numeric, 0), now()
  from jsonb_array_elements(p_cash) c
  on conflict (portfolio_id, currency) do update set amount = excluded.amount, unsettled = excluded.unsettled, updated_at = now();
end $$;

grant execute on function public.bootstrap_household(text, jsonb) to authenticated;
grant execute on function public.accept_invitation(text) to authenticated;
grant execute on function public.save_valuation_batch(uuid, jsonb, jsonb, jsonb) to authenticated;
grant execute on function public.apply_portfolio_transaction(uuid, jsonb, jsonb, jsonb) to authenticated;

-- Securities actually held or watched by any household (the only symbols the cron job fetches).
create or replace view public.tracked_securities with (security_invoker = true) as
  select distinct s.* from public.securities s
  where exists (select 1 from public.holdings h where h.security_id = s.id and h.quantity <> 0)
     or exists (select 1 from public.watchlists w where w.security_id = s.id);
