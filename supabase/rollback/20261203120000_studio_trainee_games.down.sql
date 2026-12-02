-- Rollback for 20261203120000_studio_trainee_games.sql.
-- Removes the functions. The share_games column stays (harmless, default off); games loaded into
-- team schedules stay where they are (they belong to the team).
begin;
drop function if exists public.studio_trainee_games(uuid, timestamptz, timestamptz);
drop function if exists public.studio_set_share_games(uuid, uuid, boolean);
drop function if exists public.studio_family_game_setup();
notify pgrst, 'reload schema';
commit;
