begin;
create table public.coaching_invites (
 token uuid primary key default gen_random_uuid(),
 business_id uuid not null references public.coaching_businesses(id) on delete cascade,
 expires_at timestamptz not null default (now() + interval '7 days')
);
alter table public.coaching_invites enable row level security;
revoke all on public.coaching_invites from anon, authenticated;
create function public.create_coaching_invite(p_business uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_token uuid;
begin
 if not exists(select 1 from public.coaching_businesses where id=p_business and owner_id=auth.uid()) then raise exception 'not authorized'; end if;
 insert into public.coaching_invites(business_id) values(p_business) returning token into v_token;
 return v_token;
end $$;
create function public.coaching_invite_name(p_token uuid) returns text
language sql stable security definer set search_path = '' as $$
 select b.name from public.coaching_invites i join public.coaching_businesses b on b.id=i.business_id
 where i.token=p_token and i.expires_at>now() and auth.uid() is not null
$$;
create function public.accept_coaching_invite(p_token uuid,p_player uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_business uuid;
begin
 if auth.uid() is null or not public.is_player_parent(p_player) then raise exception 'not authorized'; end if;
 select business_id into v_business from public.coaching_invites where token=p_token and expires_at>now();
 if v_business is null then raise exception 'invalid invite'; end if;
 insert into public.coaching_player_links(business_id,player_id,approved_by) values(v_business,p_player,auth.uid()) on conflict do nothing;
end $$;
create function public.coaching_roster(p_business uuid)
returns table(player_id uuid,first_name text,last_name text)
language sql stable security definer set search_path = '' as $$
 select p.id,p.first_name::text,p.last_name::text from public.coaching_player_links l join public.players p on p.id=l.player_id
 join public.coaching_businesses b on b.id=l.business_id
 where b.id=p_business and b.owner_id=auth.uid() order by p.first_name,p.last_name
$$;
-- Require a valid invitation rather than direct client-side insertion.
revoke insert on public.coaching_player_links from authenticated;
revoke all on function public.create_coaching_invite(uuid), public.coaching_invite_name(uuid), public.accept_coaching_invite(uuid,uuid), public.coaching_roster(uuid) from public, anon;
grant execute on function public.create_coaching_invite(uuid), public.coaching_invite_name(uuid), public.accept_coaching_invite(uuid,uuid), public.coaching_roster(uuid) to authenticated;
commit;
