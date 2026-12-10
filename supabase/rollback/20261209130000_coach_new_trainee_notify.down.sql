-- Rollback of 20261209130000_coach_new_trainee_notify.sql: no notification when a trainee joins.
begin;
drop trigger if exists studio_new_trainee_to_coach on public.coaching_player_links;
drop function if exists public.studio_new_trainee_to_coach_trg();
commit;
