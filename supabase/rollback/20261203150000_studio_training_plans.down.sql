-- Rollback for 20261203150000_studio_training_plans.sql.
-- Removes the functions and puts is_any_staff() back (private coaches lose the library). The two
-- tables and the coaches' plans and personal exercises STAY (no data is deleted); drop them by
-- hand only after a separate decision.
begin;
drop function if exists public.studio_family_plan_summaries();
drop function if exists public.studio_session_plans(uuid, timestamptz, timestamptz);
drop function if exists public.studio_unassign_plan(uuid);
drop function if exists public.studio_assign_plan(uuid, uuid);
drop function if exists public.studio_archive_plan(uuid);
drop function if exists public.studio_save_plan(uuid, uuid, jsonb);
drop function if exists public.studio_plans(uuid);
drop function if exists public.studio_plan(uuid);
drop function if exists public.studio_block_minutes(jsonb);
drop function if exists public.studio_clean_blocks(jsonb);
drop function if exists public.studio_plan_exercise(uuid);
create or replace function public.is_any_staff()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from team_members where user_id = auth.uid() and role <> 'parent')
      or exists (select 1 from club_staff where user_id = auth.uid());
$$;
notify pgrst, 'reload schema';
commit;
