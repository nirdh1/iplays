begin;
create function public.parent_coaching_sessions()
returns table(session_id uuid,player_id uuid,player_name text,business_name text,title text,starts_at timestamptz,ends_at timestamptz,venue text,capacity integer,booked bigint,is_booked boolean)
language sql stable security definer set search_path='' as $$
 select s.id,l.player_id,concat(p.first_name,' ',p.last_name),b.name,s.title,s.starts_at,s.ends_at,s.venue,s.capacity,
 (select count(*) from public.coaching_bookings x where x.session_id=s.id),
 exists(select 1 from public.coaching_bookings x where x.session_id=s.id and x.player_id=l.player_id)
 from public.coaching_player_links l join public.coaching_sessions s on s.business_id=l.business_id
 join public.players p on p.id=l.player_id join public.coaching_businesses b on b.id=l.business_id
 where auth.uid() is not null and public.is_player_parent(l.player_id) and s.starts_at>now()
 and (s.group_id is null or exists(select 1 from public.coaching_group_members m where m.group_id=s.group_id and m.player_id=l.player_id))
 order by s.starts_at
$$;
create function public.set_coaching_booking(p_session uuid,p_player uuid,p_book boolean) returns void
language plpgsql security definer set search_path='' as $$
declare s public.coaching_sessions%rowtype;
begin
 if auth.uid() is null or not public.is_player_parent(p_player) then raise exception 'not authorized'; end if;
 select * into s from public.coaching_sessions where id=p_session for update;
 if not found or s.starts_at<=now() then raise exception 'session unavailable'; end if;
 if not p_book then delete from public.coaching_bookings where session_id=p_session and player_id=p_player; return; end if;
 if not exists(select 1 from public.coaching_player_links where business_id=s.business_id and player_id=p_player) then raise exception 'not linked'; end if;
 if s.group_id is not null and not exists(select 1 from public.coaching_group_members where group_id=s.group_id and player_id=p_player) then raise exception 'not in group'; end if;
 if exists(select 1 from public.coaching_bookings where session_id=p_session and player_id=p_player) then return; end if;
 if (select count(*) from public.coaching_bookings where session_id=p_session)>=s.capacity then raise exception 'session full'; end if;
 insert into public.coaching_bookings(session_id,business_id,player_id) values(s.id,s.business_id,p_player);
end $$;
create function public.coaching_attendance(p_session uuid)
returns table(player_id uuid,player_name text,attendance text)
language sql stable security definer set search_path='' as $$
 select x.player_id,concat(p.first_name,' ',p.last_name),x.attendance from public.coaching_bookings x
 join public.players p on p.id=x.player_id join public.coaching_businesses b on b.id=x.business_id
 where x.session_id=p_session and b.owner_id=auth.uid()
$$;
create function public.set_coaching_attendance(p_session uuid,p_player uuid,p_status text) returns void
language plpgsql security definer set search_path='' as $$
begin
 if p_status not in ('pending','present','absent') then raise exception 'invalid status'; end if;
 update public.coaching_bookings x set attendance=p_status where x.session_id=p_session and x.player_id=p_player
 and exists(select 1 from public.coaching_businesses b where b.id=x.business_id and b.owner_id=auth.uid());
 if not found then raise exception 'not authorized'; end if;
end $$;
revoke all on function public.parent_coaching_sessions(),public.set_coaching_booking(uuid,uuid,boolean),public.coaching_attendance(uuid),public.set_coaching_attendance(uuid,uuid,text) from public,anon;
grant execute on function public.parent_coaching_sessions(),public.set_coaching_booking(uuid,uuid,boolean),public.coaching_attendance(uuid),public.set_coaching_attendance(uuid,uuid,text) to authenticated;
commit;
