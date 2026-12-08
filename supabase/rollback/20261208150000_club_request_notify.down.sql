begin;
drop trigger if exists clubs_notify_request on public.clubs;
drop function if exists public.notify_club_request();
commit;
