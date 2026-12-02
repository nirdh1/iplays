-- Rollback for 20261202140000_studio_admin_overview.sql: drops the read-only report function.
begin;
drop function if exists public.studio_admin_overview(int);
commit;
notify pgrst, 'reload schema';
