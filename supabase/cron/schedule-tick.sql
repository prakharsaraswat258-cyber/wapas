-- Schedules the alerts tick (phase 08): Supabase Cron calls the deployed
-- /api/cron/tick every 5 minutes. Not a migration, because it needs the
-- production URL and secret. Apply it by hand in phase 13 (SQL editor of the
-- production project), after the site is deployed.
--
-- Why not Vercel cron: the free (Hobby) plan only runs cron jobs once a day.
-- Docs: https://supabase.com/docs/guides/cron/quickstart
--       https://supabase.com/docs/guides/functions/schedule-functions
--
-- Before running: replace the two placeholders below. The secret must equal
-- CRON_SECRET in the host's environment. Never commit the real values.

create extension if not exists pg_cron with schema pg_catalog;
create extension if not exists pg_net with schema extensions;

-- The URL and secret live in Supabase Vault, not in the job's SQL. Run these two
-- once only (secret names are unique); to change them later see vault.update_secret below.
select vault.create_secret('https://REPLACE-WITH-SITE/api/cron/tick', 'wapas_tick_url', 'Alerts tick endpoint');
select vault.create_secret('REPLACE-WITH-CRON_SECRET', 'wapas_cron_secret', 'Bearer secret for the alerts tick');

-- Every 5 minutes. Re-running just this statement replaces the job of the same name.
select cron.schedule(
  'wapas-alerts-tick',
  '*/5 * * * *',
  $$
  select net.http_post(
    url := (select decrypted_secret from vault.decrypted_secrets where name = 'wapas_tick_url'),
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'wapas_cron_secret')
    ),
    body := '{}'::jsonb,
    timeout_milliseconds := 30000
  ) as request_id;
  $$
);

-- Check it ran:
--   select * from cron.job_run_details where jobid = (select jobid from cron.job where jobname = 'wapas-alerts-tick') order by start_time desc limit 5;
--   select id, status_code, content from net._http_response order by created desc limit 5;
-- Change the URL later:
--   select vault.update_secret((select id from vault.secrets where name = 'wapas_tick_url'), 'https://new-site/api/cron/tick');
-- Stop it:
--   select cron.unschedule('wapas-alerts-tick');
