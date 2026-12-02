-- Rollback for 20261203185500_studio_peer_rhythm.sql. Removes the one function; no data involved.
begin;
drop function if exists public.studio_peer_rhythm(uuid);
notify pgrst, 'reload schema';
commit;
