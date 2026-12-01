-- Rollback for 20261201120000_studio_team_schedule.sql. Drops the two functions; absence rows stay.
begin;
drop function if exists public.studio_family_team_events(int);
drop function if exists public.studio_set_team_attendance(uuid, text, uuid, boolean);
commit;
