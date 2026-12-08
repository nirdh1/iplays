-- Coach upgrade: the coach manages training groups (rename, remove a trainee softly).
-- Additive only: column-level UPDATE grants + owner-only policies. Nothing is deleted.
begin;

grant update (name) on public.coaching_groups to authenticated;
drop policy if exists owner_update on public.coaching_groups;
create policy owner_update on public.coaching_groups for update to authenticated
  using (exists (select 1 from public.coaching_businesses b where b.id = business_id and b.owner_id = auth.uid()))
  with check (exists (select 1 from public.coaching_businesses b where b.id = business_id and b.owner_id = auth.uid()));

grant update (left_at) on public.coaching_group_members to authenticated;
drop policy if exists owner_update on public.coaching_group_members;
create policy owner_update on public.coaching_group_members for update to authenticated
  using (exists (select 1 from public.coaching_businesses b where b.id = business_id and b.owner_id = auth.uid()))
  with check (
    exists (select 1 from public.coaching_businesses b where b.id = business_id and b.owner_id = auth.uid())
    and (left_at is not null or exists (select 1 from public.coaching_player_links l
                                       where l.business_id = coaching_group_members.business_id
                                         and l.player_id = coaching_group_members.player_id and l.status = 'active'))
  );

commit;
