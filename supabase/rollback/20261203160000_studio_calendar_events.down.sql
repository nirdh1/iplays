-- Rollback for 20261203160000_studio_calendar_events.sql.
-- Removes the functions. The table studio_player_events and its rows stay (they belong to the
-- families); nothing reads them once the functions are gone.
begin;
drop function if exists public.studio_delete_session(uuid);
drop function if exists public.studio_remove_event(uuid);
drop function if exists public.studio_save_event(uuid, uuid, text, text, timestamptz, int, text, text);
drop function if exists public.studio_family_events(timestamptz, timestamptz);
notify pgrst, 'reload schema';
commit;
