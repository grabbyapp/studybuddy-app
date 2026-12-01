-- =====================================================================
-- Keep Study Buddy FREE on Supabase's Free plan
-- Run this once in SQL Editor, AFTER schema.sql.
-- =====================================================================

-- 1) Keep-alive: Free projects pause after about a week with too little activity
--    (for example during semester break). The GitHub Action in
--    .github/workflows/keep-alive.yml calls this every 3 days so it stays awake.
create or replace function public.keep_alive() returns int
language plpgsql security definer set search_path = public as $$
begin
  perform 1 from profiles limit 1;   -- a real database query counts as activity
  return 1;                           -- reveals nothing about your users
end $$;
grant execute on function public.keep_alive() to anon;

-- 2) Stay under the 500 MB free database limit.
--    Old activity-feed rows are the only thing that grows forever, so trim them.
create or replace function public.cleanup_old_data() returns void
language sql security definer set search_path = public as $$
  delete from activity_log   where created_at < now() - interval '180 days';
  delete from alarm_events   where scheduled_for < now() - interval '365 days';
$$;

-- 3) Run the cleanup automatically every Sunday at 3 AM (free).
--    First turn on the extension: Dashboard → Database → Extensions → search "pg_cron" → Enable.
--    Then run these two lines:
-- select cron.schedule('weekly-cleanup', '0 3 * * 0', 'select public.cleanup_old_data()');
-- select * from cron.job;   -- check that it's scheduled

-- To see how much space you use:
-- select pg_size_pretty(pg_database_size(current_database()));
