-- Rollback for 20261203100000_studio_admin_business.sql: drops the read-only business card function.
begin;
drop function if exists public.studio_admin_business(uuid);
commit;
notify pgrst, 'reload schema';
