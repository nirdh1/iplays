-- Rollback of 20261206150000_studio_coach_bookings.sql. Bookings already made stay.
begin;
drop trigger if exists studio_booking_to_coach on public.coaching_bookings;
drop function if exists public.studio_booking_to_coach_trg();
drop function if exists public.studio_coach_book(uuid, uuid, boolean);
commit;
notify pgrst, 'reload schema';
