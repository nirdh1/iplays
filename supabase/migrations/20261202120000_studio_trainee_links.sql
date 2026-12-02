-- iplays studio — separate personal links for the parent and for the child.
--
-- Run after 20261202100000_studio_coach_manage.sql.
-- Rollback: supabase/rollback/20261202120000_studio_trainee_links.down.sql
-- Additive only: one nullable column and new / replaced functions. No row changes.
--
-- A coach who added a child by name can now send two one-use links:
--   * 'parent': the parent takes the child into their family (relation 'parent').
--   * 'self':   the child signs in with their own account and owns their card
--               (relation 'self'). The coach sending the link is the approval
--               (the same rule as staff approving a player's own claim).
-- Each link can be used once, and only while nobody holds that role for the child.
-- Older links (no relation) keep working as before: claimable while the child has no family.

begin;

alter table public.coaching_invites add column if not exists relation text;
alter table public.coaching_invites drop constraint if exists coaching_invites_relation_check;
alter table public.coaching_invites add constraint coaching_invites_relation_check
  check (relation is null or (relation in ('parent', 'self') and player_id is not null));

-- Who already holds each role for a trainee (only that trainee's coach may ask).
create or replace function public.studio_trainee_family(p_business uuid, p_player uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'parent', exists (select 1 from public.player_guardians g where g.player_id = p_player and g.relation in ('parent', 'family')),
    'self', exists (select 1 from public.player_guardians g where g.player_id = p_player and g.relation = 'self'))
  from public.coaching_businesses b
  where b.id = p_business and b.owner_id = auth.uid() and public.coaching_link_active(p_business, p_player)
$$;

create or replace function public.studio_trainee_link(p_business uuid, p_player uuid, p_relation text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_token uuid;
begin
  if p_relation not in ('parent', 'self') then raise exception 'bad relation' using errcode = '22023'; end if;
  if not exists (select 1 from public.coaching_businesses where id = p_business and owner_id = auth.uid())
     or not public.coaching_link_active(p_business, p_player) then
    raise exception 'not authorized' using errcode = '42501';
  end if;
  if exists (select 1 from public.player_guardians g where g.player_id = p_player
             and (case when p_relation = 'self' then g.relation = 'self' else g.relation in ('parent', 'family') end)) then
    raise exception 'already joined' using errcode = '23505';
  end if;
  insert into public.coaching_invites (business_id, max_uses, player_id, relation, expires_at)
  values (p_business, 1, p_player, p_relation, now() + interval '14 days')
  returning token into v_token;
  return v_token;
end $$;

-- Is this link still claimable by its role?
create or replace function public.studio_link_open(p_player uuid, p_relation text)
returns boolean language sql stable security definer set search_path = '' as $$
  select case
    when p_relation = 'self' then not exists (select 1 from public.player_guardians g where g.player_id = p_player and g.relation = 'self')
    when p_relation = 'parent' then not exists (select 1 from public.player_guardians g where g.player_id = p_player and g.relation in ('parent', 'family'))
    else not exists (select 1 from public.player_guardians g where g.player_id = p_player)
  end
$$;

create or replace function public.studio_invite_trainee(p_token uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('player_id', p.id, 'first_name', p.first_name, 'birth_year', p.birth_year, 'relation', i.relation)
  from public.coaching_invites i join public.players p on p.id = i.player_id
  where i.token = p_token and i.expires_at > now() and i.revoked_at is null
    and (i.max_uses is null or i.uses < i.max_uses)
    and auth.uid() is not null
    and public.studio_link_open(p.id, i.relation)
$$;

create or replace function public.studio_claim_trainee(p_token uuid, p_self boolean default false)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_inv public.coaching_invites%rowtype; v_rel text;
begin
  if auth.uid() is null then raise exception 'not authorized' using errcode = '42501'; end if;
  select * into v_inv from public.coaching_invites where token = p_token for update;
  if not found or v_inv.player_id is null or v_inv.expires_at <= now() or v_inv.revoked_at is not null
     or (v_inv.max_uses is not null and v_inv.uses >= v_inv.max_uses) then
    raise exception 'invalid invite' using errcode = '22023';
  end if;
  perform 1 from public.players where id = v_inv.player_id for update;
  if not public.studio_link_open(v_inv.player_id, v_inv.relation) then
    raise exception 'already has a family' using errcode = '23505';
  end if;
  if exists (select 1 from public.player_guardians where player_id = v_inv.player_id and user_id = auth.uid()) then
    raise exception 'already linked' using errcode = '23505';
  end if;
  v_rel := coalesce(v_inv.relation, case when p_self then 'self' else 'parent' end);
  insert into public.player_guardians (player_id, user_id, relation) values (v_inv.player_id, auth.uid(), v_rel);
  update public.coaching_invites set uses = uses + 1 where token = p_token;
  return v_inv.player_id;
end $$;

revoke all on function public.studio_trainee_family(uuid, uuid), public.studio_trainee_link(uuid, uuid, text),
  public.studio_link_open(uuid, text) from public, anon;
grant execute on function public.studio_trainee_family(uuid, uuid), public.studio_trainee_link(uuid, uuid, text) to authenticated;
-- studio_link_open is internal (used by the functions above)
revoke all on function public.studio_link_open(uuid, text) from authenticated;

notify pgrst, 'reload schema';
commit;
