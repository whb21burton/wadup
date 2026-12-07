-- WADUP-DEV only. Run as the database owner after the rating-eligibility
-- migration. This job runs SQL in Supabase and makes no external requests.
begin;
create extension if not exists pg_cron;
select cron.schedule(
  'wadup-second-home-rating-refresh',
  '* * * * *',
  'select wadup_private.refresh_expired_second_home_ratings();'
);
commit;
