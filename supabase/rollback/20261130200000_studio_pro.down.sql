-- Rollback of 20261130200000_studio_pro.sql. Positions and shirt numbers already saved stay.
begin;
drop function if exists public.studio_team_private_count(uuid);
drop function if exists public.studio_cohort_bands(uuid);
drop function if exists public.studio_player_summary(uuid);
drop function if exists public.studio_set_player_card(uuid, int, text);
drop function if exists public.studio_children();
drop function if exists public.studio_roster(uuid);
alter table public.coaching_businesses drop constraint if exists coaching_businesses_sport_check;
alter table public.coaching_businesses drop column if exists sport;
notify pgrst, 'reload schema';
commit;
