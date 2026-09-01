create extension if not exists pg_cron with schema extensions;
create extension if not exists pg_net with schema extensions;

select cron.schedule(
  'automation-tick',
  '* * * * *',
  $$
  select net.http_post(
    url := current_setting('app.settings.automation_tick_url', true),
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-automation-secret', current_setting('app.settings.automation_tick_secret', true)
    )
  );
  $$
);
