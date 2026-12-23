-- =====================================================
-- OPTIONAL — not needed while vercel.json schedules the reminders.
-- Use these pg_cron jobs only if you stop using Vercel Cron.
-- Requires the pg_cron and pg_net extensions
-- (Dashboard → Database → Extensions).
--
-- The secret goes in the Authorization header, never in the URL,
-- so it doesn't end up in request logs.
-- =====================================================

-- 1st of each month at 08:00 ICT (01:00 UTC) — full monthly overview
SELECT cron.schedule(
  'monthly-summary',
  '0 1 1 * *',
  $$
  SELECT net.http_get(
    url := current_setting('app.cron_url') || '/api/reminders?mode=monthly',
    headers := jsonb_build_object('Authorization', 'Bearer ' || current_setting('app.cron_secret'))
  )
  $$
);

-- Daily at 08:00 ICT (01:00 UTC) — advance notices and due/overdue alerts
SELECT cron.schedule(
  'daily-advance-check',
  '0 1 * * *',
  $$
  SELECT net.http_get(
    url := current_setting('app.cron_url') || '/api/reminders?mode=check',
    headers := jsonb_build_object('Authorization', 'Bearer ' || current_setting('app.cron_secret'))
  )
  $$
);

-- Set these first (replace with your values):
-- ALTER DATABASE postgres SET app.cron_url = 'https://your-app.vercel.app';
-- ALTER DATABASE postgres SET app.cron_secret = 'your_cron_secret_here';

-- Check or remove jobs:
-- SELECT * FROM cron.job;
-- SELECT cron.unschedule('monthly-summary');
-- SELECT cron.unschedule('daily-advance-check');
