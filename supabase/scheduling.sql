-- ============================================================================
-- FAMILY WEALTH: hourly scheduling (Supabase pg_cron + pg_net, free).
--
-- HOW TO USE: copy this whole file into Supabase → SQL Editor → Run. Nothing needs editing.
-- Then, in the app: Settings → Data & integrations → "הפעלת עדכון שעתי".
-- The app server supplies APP_URL and CRON_SECRET from Vercel's env vars,
-- so no secret is ever typed or pasted anywhere. Safe to run more than once.
-- ============================================================================

create extension if not exists pg_cron;
create extension if not exists pg_net;

-- Calls one of the app's job endpoints. The URL and secret are read from Vault.
create or replace function public.fw_call_job(p_job text)
returns bigint language plpgsql security definer set search_path = public, extensions as $$
declare v_url text; v_secret text;
begin
  select decrypted_secret into v_url from vault.decrypted_secrets where name = 'fw_app_url';
  select decrypted_secret into v_secret from vault.decrypted_secrets where name = 'fw_cron_secret';
  if v_url is null or v_secret is null then raise exception 'scheduling not configured'; end if;
  return net.http_post(
    url := rtrim(v_url, '/') || '/api/cron/' || p_job,
    headers := jsonb_build_object('Authorization', 'Bearer ' || v_secret, 'Content-Type', 'application/json'),
    body := '{}'::jsonb,
    timeout_milliseconds := 55000);
end $$;

-- Called only by the app server (service role). Stores URL+secret in Vault and creates the schedules.
create or replace function public.fw_setup_scheduling(p_url text, p_secret text)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare v_id uuid;
begin
  if p_url !~ '^https://[^\s/]+' then raise exception 'APP_URL must start with https://'; end if;
  if length(coalesce(p_secret, '')) < 16 then raise exception 'CRON_SECRET too short'; end if;

  select id into v_id from vault.secrets where name = 'fw_app_url';
  if v_id is null then perform vault.create_secret(p_url, 'fw_app_url', 'FAMILY WEALTH app URL');
  else perform vault.update_secret(v_id, p_url, 'fw_app_url'); end if;
  v_id := null;
  select id into v_id from vault.secrets where name = 'fw_cron_secret';
  if v_id is null then perform vault.create_secret(p_secret, 'fw_cron_secret', 'FAMILY WEALTH cron secret');
  else perform vault.update_secret(v_id, p_secret, 'fw_cron_secret'); end if;

  perform cron.unschedule(jobname) from cron.job where jobname in ('fw_market', 'fw_overview', 'fw_boi', 'fw_snapshot');
  -- Security prices + FX: hourly, every day (crypto trades on weekends; closes are kept fresh).
  perform cron.schedule('fw_market', '7 * * * *', 'select public.fw_call_job(''market'')');
  -- leading indices: own job, twice an hour, every day (≤ 8 credits a run → ≈ 400 a day, inside the 800 free limit)
  perform cron.schedule('fw_overview', '22,52 * * * *', 'select public.fw_call_job(''overview'')');
  -- Bank of Israel: hourly 08–18 UTC Sun–Fri (representative rates publish ~13:30 Israel time).
  perform cron.schedule('fw_boi', '22 8-18 * * 0-5', 'select public.fw_call_job(''boi'')');
  -- Daily automatic snapshots of advanced portfolios.
  perform cron.schedule('fw_snapshot', '50 22 * * *', 'select public.fw_call_job(''snapshot'')');
  return public.fw_scheduling_status();
end $$;

-- Returns schedules and recent runs. No secrets.
create or replace function public.fw_scheduling_status()
returns jsonb language sql security definer set search_path = public, extensions as $$
  select jsonb_build_object(
    'configured', exists (select 1 from vault.secrets where name = 'fw_cron_secret'),
    'jobs', coalesce((select jsonb_agg(jsonb_build_object('name', jobname, 'schedule', schedule, 'active', active) order by jobname)
                      from cron.job where jobname like 'fw\_%'), '[]'::jsonb),
    'recent', coalesce((select jsonb_agg(r) from (
                select j.jobname as name, d.status, d.start_time
                  from cron.job_run_details d join cron.job j on j.jobid = d.jobid
                 where j.jobname like 'fw\_%' order by d.start_time desc limit 10) r), '[]'::jsonb),
    'responses', coalesce((select jsonb_agg(r) from (
                select status_code, created from net._http_response order by created desc limit 10) r), '[]'::jsonb));
$$;

-- Turns hourly scheduling off again (Vercel's daily cron keeps running).
create or replace function public.fw_disable_scheduling()
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
begin
  perform cron.unschedule(jobname) from cron.job where jobname in ('fw_market', 'fw_overview', 'fw_boi', 'fw_snapshot');
  return public.fw_scheduling_status();
end $$;

revoke all on function public.fw_call_job(text) from public, anon, authenticated;
revoke all on function public.fw_setup_scheduling(text, text) from public, anon, authenticated;
revoke all on function public.fw_scheduling_status() from public, anon, authenticated;
revoke all on function public.fw_disable_scheduling() from public, anon, authenticated;
grant execute on function public.fw_setup_scheduling(text, text) to service_role;
grant execute on function public.fw_scheduling_status() to service_role;
grant execute on function public.fw_disable_scheduling() to service_role;
