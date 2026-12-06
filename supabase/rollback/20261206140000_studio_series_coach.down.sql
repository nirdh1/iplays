-- Rollback of 20261206140000_studio_series_coach.sql. Sessions keep the coach they already have.
begin;
drop function if exists public.studio_assign_coach_series(uuid, uuid);
drop trigger if exists coaching_sessions_series_coach on public.coaching_sessions;
drop function if exists public.studio_series_session_coach();
alter table public.coaching_series drop column if exists coach_user_id;
commit;
notify pgrst, 'reload schema';
