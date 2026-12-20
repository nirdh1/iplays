-- Rollback for 20261220100000_studio_admin_activity_list.sql: drops the read-only list function.
begin;
drop function if exists public.studio_admin_activity_list(text, int);
commit;
notify pgrst, 'reload schema';
