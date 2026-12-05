-- Explicit table privileges. New Supabase projects no longer grant the API roles
-- access to tables created in SQL, so without this every request is
-- "permission denied". Row Level Security (migration 2) still decides WHICH rows
-- a user sees or changes. `anon` (not signed in) gets nothing at all.

grant usage on schema public to authenticated, service_role;

-- Signed-in users: CRUD privileges; RLS limits them to their own household,
-- makes snapshots append-only (no UPDATE policy) and market data read-only.
grant select, insert, update, delete on all tables in schema public to authenticated;
grant usage, select on all sequences in schema public to authenticated;

-- Server jobs (service role key, server-only): full access.
grant all on all tables in schema public to service_role;
grant all on all sequences in schema public to service_role;
grant execute on all functions in schema public to service_role;

-- Not signed in: no access to any table.
revoke all on all tables in schema public from anon;
revoke all on all sequences in schema public from anon;

-- Same rules for tables added later.
alter default privileges in schema public grant select, insert, update, delete on tables to authenticated;
alter default privileges in schema public grant usage, select on sequences to authenticated;
alter default privileges in schema public grant all on tables to service_role;
alter default privileges in schema public grant all on sequences to service_role;
alter default privileges in schema public revoke all on tables from anon;

-- Audit trigger: when a whole household is deleted (cascade), skip writing audit
-- rows for it. Otherwise the insert hits the FK and the delete fails.
create or replace function public.audit_row()
returns trigger language plpgsql security definer set search_path = public as $$
declare r record; hid uuid; eid uuid;
begin
  if tg_op = 'DELETE' then r := old; else r := new; end if;
  hid := r.household_id;
  if tg_op = 'DELETE' and not exists (select 1 from public.households where id = hid) then return null; end if;
  begin eid := r.id; exception when others then eid := null; end;
  insert into public.audit_logs(household_id, action, entity, entity_id, summary)
  values (hid, lower(tg_op), tg_table_name, eid, tg_table_name || ' ' || lower(tg_op));
  return null;
end $$;
