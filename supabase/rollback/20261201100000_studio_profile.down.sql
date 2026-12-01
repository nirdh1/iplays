-- Rollback for 20261201100000_studio_profile.sql.
-- Drops the new functions. The albums table is dropped only when it is empty,
-- so no album link that a coach saved is ever lost by a rollback.
begin;
drop function if exists public.studio_set_player_profile(uuid, int, text, text);
drop function if exists public.studio_child_profile(uuid);
drop function if exists public.studio_roster_profile(uuid);
drop function if exists public.studio_roster_games(uuid, int);
drop function if exists public.studio_session_albums(uuid);
drop function if exists public.studio_player_albums(uuid);
drop function if exists public.studio_add_session_album(uuid, text, text, text, boolean, text);
drop function if exists public.studio_remove_session_album(uuid);
drop function if exists public.studio_can_see_session(uuid);
do $$ begin
  if to_regclass('public.coaching_session_albums') is not null then
    if exists (select 1 from public.coaching_session_albums) then
      raise notice 'coaching_session_albums has rows; table kept';
    else
      drop table public.coaching_session_albums;
    end if;
  end if;
end $$;
commit;
