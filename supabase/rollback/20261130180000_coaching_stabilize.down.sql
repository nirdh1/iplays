-- Rollback of 20261130180000_coaching_stabilize.sql.
-- Restores the functions, policies and ON DELETE CASCADE foreign keys of
-- 20261130120000..170000. The added columns are KEPT (dropping them would lose
-- data): ended relationships, cancelled bookings and 'staff' records stay
-- marked, but the restored functions ignore those marks. WARNING: after this
-- rollback, deleting a coach relationship again deletes the child's history.
begin;

do $$
declare c record;
begin
  for c in
    select con.conname, rel.relname, pg_get_constraintdef(con.oid) as def
    from pg_constraint con
    join pg_class rel on rel.oid = con.conrelid
    join pg_namespace n on n.oid = rel.relnamespace
    where n.nspname = 'public' and con.contype = 'f' and con.confdeltype = 'r'
      and rel.relname in ('coaching_player_links', 'coaching_invites', 'coaching_groups',
        'coaching_group_members', 'coaching_sessions', 'coaching_bookings',
        'coaching_development', 'coaching_home_tasks', 'coaching_home_completions')
  loop
    execute format('alter table public.%I drop constraint %I', c.relname, c.conname);
    execute format('alter table public.%I add constraint %I %s', c.relname, c.conname,
      replace(c.def, 'ON DELETE RESTRICT', 'ON DELETE CASCADE'));
  end loop;
end $$;

drop function if exists public.end_coaching_relationship(uuid, uuid, text);
drop function if exists public.revoke_coaching_invite(uuid);
drop function if exists public.update_coaching_session(uuid, text, timestamptz, timestamptz, text, int);
drop function if exists public.cancel_coaching_session(uuid, text);

create or replace function public.create_coaching_invite(p_business uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_token uuid;
begin
 if not exists(select 1 from public.coaching_businesses where id=p_business and owner_id=auth.uid()) then raise exception 'not authorized'; end if;
 insert into public.coaching_invites(business_id) values(p_business) returning token into v_token;
 return v_token;
end $$;
create or replace function public.coaching_invite_name(p_token uuid) returns text
language sql stable security definer set search_path = '' as $$
 select b.name from public.coaching_invites i join public.coaching_businesses b on b.id=i.business_id
 where i.token=p_token and i.expires_at>now() and auth.uid() is not null
$$;
create or replace function public.accept_coaching_invite(p_token uuid,p_player uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_business uuid;
begin
 if auth.uid() is null or not public.is_player_parent(p_player) then raise exception 'not authorized'; end if;
 select business_id into v_business from public.coaching_invites where token=p_token and expires_at>now();
 if v_business is null then raise exception 'invalid invite'; end if;
 insert into public.coaching_player_links(business_id,player_id,approved_by) values(v_business,p_player,auth.uid()) on conflict do nothing;
end $$;
create or replace function public.coaching_roster(p_business uuid)
returns table(player_id uuid,first_name text,last_name text)
language sql stable security definer set search_path = '' as $$
 select p.id,p.first_name::text,p.last_name::text from public.coaching_player_links l join public.players p on p.id=l.player_id
 join public.coaching_businesses b on b.id=l.business_id
 where b.id=p_business and b.owner_id=auth.uid() order by p.first_name,p.last_name
$$;
create or replace function public.parent_coaching_sessions()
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
create or replace function public.set_coaching_booking(p_session uuid,p_player uuid,p_book boolean) returns void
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
create or replace function public.coaching_attendance(p_session uuid)
returns table(player_id uuid,player_name text,attendance text)
language sql stable security definer set search_path='' as $$
 select x.player_id,concat(p.first_name,' ',p.last_name),x.attendance from public.coaching_bookings x
 join public.players p on p.id=x.player_id join public.coaching_businesses b on b.id=x.business_id
 where x.session_id=p_session and b.owner_id=auth.uid()
$$;
create or replace function public.set_coaching_attendance(p_session uuid,p_player uuid,p_status text) returns void
language plpgsql security definer set search_path='' as $$
begin
 if p_status not in ('pending','present','absent') then raise exception 'invalid status'; end if;
 update public.coaching_bookings x set attendance=p_status where x.session_id=p_session and x.player_id=p_player
 and exists(select 1 from public.coaching_businesses b where b.id=x.business_id and b.owner_id=auth.uid());
 if not found then raise exception 'not authorized'; end if;
end $$;

drop function if exists public.create_coaching_invite_v2(uuid, int);
revoke execute on function public.coaching_invite_name(uuid) from anon;

alter table public.coaching_bookings drop constraint if exists coaching_bookings_status_check;
alter table public.coaching_bookings drop constraint if exists coaching_bookings_attendance_check;
alter table public.coaching_bookings add constraint coaching_bookings_attendance_check
  check (attendance in ('pending', 'present', 'absent')) not valid;
alter table public.coaching_sessions drop constraint if exists coaching_sessions_status_check;
alter table public.coaching_player_links drop constraint if exists coaching_player_links_status_check;
alter table public.coaching_development drop constraint if exists coaching_development_visibility_check;

drop policy if exists coaching_link_read on public.coaching_player_links;
create policy coaching_link_read on public.coaching_player_links
for select to authenticated using (
  public.is_player_parent(player_id) or exists (
    select 1 from public.coaching_businesses b where b.id = business_id and b.owner_id = auth.uid()
  )
);
create policy coaching_link_revoke on public.coaching_player_links
for delete to authenticated using (
  public.is_player_parent(player_id) or exists (
    select 1 from public.coaching_businesses b where b.id = business_id and b.owner_id = auth.uid()
  )
);
grant delete on public.coaching_player_links to authenticated;

drop policy if exists owner_insert on public.coaching_group_members;
create policy owner_insert on public.coaching_group_members for insert to authenticated with check (
  exists (select 1 from public.coaching_businesses b where b.id = business_id and b.owner_id = auth.uid()));

drop policy if exists development_owner_read on public.coaching_development;
drop policy if exists development_owner_write on public.coaching_development;
drop policy if exists development_parent_read on public.coaching_development;
create policy development_owner_read on public.coaching_development for select to authenticated using (
 exists(select 1 from public.coaching_businesses b where b.id=business_id and b.owner_id=auth.uid()));
create policy development_owner_write on public.coaching_development for insert to authenticated with check (
 exists(select 1 from public.coaching_businesses b where b.id=business_id and b.owner_id=auth.uid()));
create policy development_parent_read on public.coaching_development for select to authenticated using(public.is_player_parent(player_id));

drop policy if exists task_read on public.coaching_home_tasks;
drop policy if exists task_create on public.coaching_home_tasks;
create policy task_read on public.coaching_home_tasks for select to authenticated using (
 public.is_player_parent(player_id) or exists(select 1 from public.coaching_businesses b where b.id=business_id and b.owner_id=auth.uid()));
create policy task_create on public.coaching_home_tasks for insert to authenticated with check (
 exists(select 1 from public.coaching_businesses b where b.id=business_id and b.owner_id=auth.uid()));
drop policy if exists completion_create on public.coaching_home_completions;
drop policy if exists completion_delete on public.coaching_home_completions;
create policy completion_create on public.coaching_home_completions for insert to authenticated with check (
 exists(select 1 from public.coaching_home_tasks t where t.id=task_id and public.is_player_parent(t.player_id)));
create policy completion_delete on public.coaching_home_completions for delete to authenticated using (
 exists(select 1 from public.coaching_home_tasks t where t.id=task_id and public.is_player_parent(t.player_id)));

drop function if exists public.coaching_link_active(uuid, uuid);
drop function if exists public.is_player_parent_or_self(uuid);
commit;
