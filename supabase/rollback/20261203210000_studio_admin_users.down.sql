-- Removes the admin user tools. Audit rows they wrote stay (history).
begin;
drop function if exists public.studio_admin_find_users(text);
drop function if exists public.studio_admin_user(uuid);
drop function if exists public.studio_admin_unlink_family(uuid, uuid, text);
drop function if exists public.studio_admin_restore_family(bigint);
drop function if exists public.studio_admin_end_staff(uuid, uuid, text);
drop function if exists public.studio_admin_restore_staff(bigint);
commit;
notify pgrst, 'reload schema';
