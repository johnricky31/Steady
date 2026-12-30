-- every minute, call the function, but only when something is due
select cron.schedule('send-reminders', '* * * * *', $$
  select net.http_post(
    url := 'https://glyihglrfpnpkdgpaeau.supabase.co/functions/v1/push',
    headers := jsonb_build_object('content-type', 'application/json', 'x-cron', c.cron_secret),
    body := '{"action":"tick"}'::jsonb,
    timeout_milliseconds := 20000)
  from public.push_config c
  where exists (select 1 from public.reminders where send_at <= now());
$$);
-- keep the timer's own log small, and forget devices not opened for 60 days
select cron.schedule('tidy-reminders', '17 19 * * *', $$
  delete from cron.job_run_details where end_time < now() - interval '3 days';
  delete from public.devices where updated_at < now() - interval '60 days';
$$);
