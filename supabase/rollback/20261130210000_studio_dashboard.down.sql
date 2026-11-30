-- Rollback for 20261130210000_studio_dashboard.sql.
-- WARNING: drops the coach ledger and goal achievement dates. Back up first.
begin;
drop function if exists public.studio_set_goal_achieved(uuid, boolean);
alter table public.coaching_development drop column if exists achieved_at;
drop table if exists public.coaching_ledger;
commit;
notify pgrst, 'reload schema';
