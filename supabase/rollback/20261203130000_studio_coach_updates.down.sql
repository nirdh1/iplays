-- Rollback for 20261203130000_studio_coach_updates.sql.
-- Stops the new notices and removes the note functions. Notices already in the bell stay; the
-- note column stays (harmless).
begin;
drop trigger if exists studio_session_created on public.coaching_sessions;
drop trigger if exists studio_booking_by_coach on public.coaching_bookings;
drop trigger if exists studio_development_notify on public.coaching_development;
drop trigger if exists studio_home_task_notify on public.coaching_home_tasks;
drop trigger if exists studio_package_notify on public.coaching_packages;
drop function if exists public.studio_session_created_trg();
drop function if exists public.studio_booking_by_coach_trg();
drop function if exists public.studio_development_trg();
drop function if exists public.studio_home_task_trg();
drop function if exists public.studio_package_trg();
drop function if exists public.studio_set_session_note(uuid, text);
drop function if exists public.studio_family_session_notes();
drop function if exists public.studio_when(timestamptz);
drop function if exists public.studio_is_owner(uuid);
drop function if exists public.studio_family_of(uuid[]);
notify pgrst, 'reload schema';
commit;
