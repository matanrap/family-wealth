-- Day of the month on which the employer deposits (Israel: by the 15th of the following month; default 10).
alter table public.pension_accounts add column if not exists auto_deposit_day smallint not null default 10 check (auto_deposit_day between 1 and 28);
