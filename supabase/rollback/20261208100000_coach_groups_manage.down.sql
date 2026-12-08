begin;
drop policy if exists owner_update on public.coaching_groups;
revoke update (name) on public.coaching_groups from authenticated;
drop policy if exists owner_update on public.coaching_group_members;
revoke update (left_at) on public.coaching_group_members from authenticated;
commit;
