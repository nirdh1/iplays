-- Rollback for 20261202180000_studio_rides.sql.
-- WARNING: drops the ride requests of coaching sessions.
begin;
drop function if exists public.studio_family_rides();
drop function if exists public.studio_session_rides(uuid);
drop function if exists public.studio_ride_take(uuid, boolean);
drop function if exists public.studio_ride_withdraw(uuid);
drop function if exists public.studio_ride_request(uuid, uuid, text, text, text, text);
drop function if exists public.studio_ride_family_users(uuid);
drop function if exists public.studio_session_family(uuid);
drop table if exists public.coaching_ride_needs;
notify pgrst, 'reload schema';
commit;
