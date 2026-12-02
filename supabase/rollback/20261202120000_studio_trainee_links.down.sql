-- Rollback for 20261202120000_studio_trainee_links.sql.
-- Restores the one-link versions of studio_invite_trainee / studio_claim_trainee and drops
-- the new functions. The relation column stays (nullable); links made with it stop working.
begin;
drop function if exists public.studio_trainee_family(uuid, uuid);
drop function if exists public.studio_trainee_link(uuid, uuid, text);
create or replace function public.studio_invite_trainee(p_token uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('player_id', p.id, 'first_name', p.first_name, 'birth_year', p.birth_year)
  from public.coaching_invites i join public.players p on p.id = i.player_id
  where i.token = p_token and i.expires_at > now() and i.revoked_at is null
    and (i.max_uses is null or i.uses < i.max_uses)
    and auth.uid() is not null
    and not exists (select 1 from public.player_guardians g where g.player_id = p.id)
$$;

create or replace function public.studio_claim_trainee(p_token uuid, p_self boolean default false)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_inv public.coaching_invites%rowtype;
begin
  if auth.uid() is null then raise exception 'not authorized' using errcode = '42501'; end if;
  select * into v_inv from public.coaching_invites where token = p_token for update;
  if not found or v_inv.player_id is null or v_inv.expires_at <= now() or v_inv.revoked_at is not null
     or (v_inv.max_uses is not null and v_inv.uses >= v_inv.max_uses) then
    raise exception 'invalid invite' using errcode = '22023';
  end if;
  perform 1 from public.players where id = v_inv.player_id for update;
  if exists (select 1 from public.player_guardians where player_id = v_inv.player_id) then
    raise exception 'already has a family' using errcode = '23505';
  end if;
  insert into public.player_guardians (player_id, user_id, relation)
  values (v_inv.player_id, auth.uid(), case when p_self then 'self' else 'parent' end);
  update public.coaching_invites set uses = uses + 1 where token = p_token;
  return v_inv.player_id;
end $$;
drop function if exists public.studio_link_open(uuid, text);
alter table public.coaching_invites drop constraint if exists coaching_invites_relation_check;
notify pgrst, 'reload schema';
commit;
