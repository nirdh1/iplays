-- Rollback for 20261202140000_studio_packages.sql.
-- WARNING: drops the punch cards and their punches. Payments in coaching_ledger stay;
-- the payment method column stays too (nullable, harmless).
begin;
drop trigger if exists coaching_bookings_punch on public.coaching_bookings;
drop function if exists public.studio_family_account(uuid);
drop function if exists public.studio_trainee_account(uuid, uuid);
drop function if exists public.studio_accounts(uuid);
drop function if exists public.studio_account_rows(uuid, uuid);
drop function if exists public.studio_close_package(uuid);
drop function if exists public.studio_package_adjust(uuid, boolean);
drop function if exists public.studio_add_package(uuid, uuid, int, numeric, date, date, text);
drop function if exists public.studio_package_booking_trg();
drop function if exists public.studio_punch_session(uuid, uuid, uuid);
drop function if exists public.studio_session_day(uuid);
drop function if exists public.studio_is_owner(uuid);
drop table if exists public.coaching_package_uses;
drop table if exists public.coaching_packages;
notify pgrst, 'reload schema';
commit;
