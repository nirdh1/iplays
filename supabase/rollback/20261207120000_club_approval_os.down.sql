-- Rollback of 20261207120000_club_approval_os.sql. Club statuses already changed are kept.
begin;
drop function if exists public.admin_pending_clubs();
create or replace function public.os_pilot_enabled()
returns boolean language sql stable security definer set search_path = public as $$
  select auth.uid() is not null and exists (select 1 from os_pilot_users where user_id = auth.uid());
$$;
revoke all on function public.os_pilot_enabled() from public, anon;
grant execute on function public.os_pilot_enabled() to authenticated;
commit;
-- create_club_manual: re-apply its definition from 20261102400000_club_signup_roles_notes.sql if needed
-- (new clubs would then start as 'draft' again).
notify pgrst, 'reload schema';
