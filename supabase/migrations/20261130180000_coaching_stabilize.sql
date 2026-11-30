-- Private coaching, stage 0: stabilize before building the new product.
-- Rollback: supabase/rollback/20261130180000_coaching_stabilize.down.sql
--
-- Additive only. Nothing is deleted; no existing row changes meaning.
--   1. A coach relationship is never deleted. It ends (status='ended'), and the
--      child's development history, attendance and home tasks stay in place.
--      Every ON DELETE CASCADE on coaching_* tables becomes ON DELETE RESTRICT.
--   2. Bookings are cancelled by status, not deleted. Attendance gains 'late'.
--   3. A coach can edit and cancel a session (through RPCs that keep the rules).
--   4. Invites can be revoked and limited to a number of uses; the coach's name
--      is shown on the invite page before sign-in.
--   5. An adult athlete (relation 'self') can join a coach and book, like a parent.
--   6. Development records keep their author and can be internal to the coach
--      (visibility 'staff'); parents see 'family' records only. Home-task
--      completions keep who marked them.
--   7. After a relationship ends, the coach no longer reads or writes that
--      child's development records or home tasks.
-- Requires 20261130120000..20261130170000.

begin;

do $$
begin
  if to_regclass('public.coaching_home_completions') is null or to_regclass('public.coaching_development') is null then
    raise exception 'Run 20261130120000..20261130170000 first (coaching_home_completions / coaching_development missing)';
  end if;
end $$;

-- ------------------------------------------------------------ helpers
create or replace function public.is_player_parent_or_self(p_player uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from player_guardians
    where player_id = p_player and user_id = auth.uid() and relation in ('parent', 'self')
  );
$$;
revoke all on function public.is_player_parent_or_self(uuid) from public, anon;
grant execute on function public.is_player_parent_or_self(uuid) to authenticated;

-- Notification kinds for session changes (same approach as 20261109300000_goal_alerts).
do $$
declare v_def text; v_kinds text[];
begin
  select pg_get_constraintdef(oid) into v_def from pg_constraint
  where conname = 'notification_outbox_kind_check' and conrelid = 'public.notification_outbox'::regclass;
  if v_def is null then return; end if;
  select coalesce(array_agg(distinct m[1]), '{}') into v_kinds
  from regexp_matches(v_def, '([a-z_]+)', 'g') m where m[1] not in ('kind', 'text');
  if 'coaching_session_cancelled' = any (v_kinds) then return; end if;
  v_kinds := v_kinds || array['coaching_session_changed', 'coaching_session_cancelled'];
  select array_agg(distinct k order by k) into v_kinds from unnest(v_kinds) k;
  alter table public.notification_outbox drop constraint notification_outbox_kind_check;
  execute format('alter table public.notification_outbox add constraint notification_outbox_kind_check check (kind = any (%L::text[])) not valid', v_kinds);
end $$;

-- ------------------------------------------------------------ 1. CASCADE -> RESTRICT
do $$
declare c record;
begin
  for c in
    select con.conname, rel.relname, pg_get_constraintdef(con.oid) as def
    from pg_constraint con
    join pg_class rel on rel.oid = con.conrelid
    join pg_namespace n on n.oid = rel.relnamespace
    where n.nspname = 'public' and con.contype = 'f' and con.confdeltype = 'c'
      and rel.relname in ('coaching_player_links', 'coaching_invites', 'coaching_groups',
        'coaching_group_members', 'coaching_sessions', 'coaching_bookings',
        'coaching_development', 'coaching_home_tasks', 'coaching_home_completions')
  loop
    execute format('alter table public.%I drop constraint %I', c.relname, c.conname);
    execute format('alter table public.%I add constraint %I %s', c.relname, c.conname,
      replace(c.def, 'ON DELETE CASCADE', 'ON DELETE RESTRICT'));
  end loop;
end $$;

-- ------------------------------------------------------------ relationships
alter table public.coaching_player_links
  add column if not exists status text not null default 'active',
  add column if not exists ended_at timestamptz,
  add column if not exists ended_by uuid references auth.users (id) on delete set null,
  add column if not exists end_reason text not null default '';
alter table public.coaching_player_links drop constraint if exists coaching_player_links_status_check;
alter table public.coaching_player_links add constraint coaching_player_links_status_check
  check (status in ('active', 'ended') and (status = 'active') = (ended_at is null) and char_length(end_reason) <= 300);

create or replace function public.coaching_link_active(p_business uuid, p_player uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from coaching_player_links
    where business_id = p_business and player_id = p_player and status = 'active');
$$;
revoke all on function public.coaching_link_active(uuid, uuid) from public, anon;
grant execute on function public.coaching_link_active(uuid, uuid) to authenticated;

-- No more deleting a relationship from the client.
drop policy if exists coaching_link_revoke on public.coaching_player_links;
revoke delete on public.coaching_player_links from authenticated;
drop policy if exists coaching_link_read on public.coaching_player_links;
create policy coaching_link_read on public.coaching_player_links
for select to authenticated using (
  public.is_player_parent_or_self(player_id) or exists (
    select 1 from public.coaching_businesses b where b.id = business_id and b.owner_id = auth.uid()
  )
);

-- Ends a relationship. Parent/self or the business owner. History stays.
-- Future bookings are cancelled and the child leaves the business's groups.
create or replace function public.end_coaching_relationship(p_business uuid, p_player uuid, p_reason text default '')
returns void language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null or not (
    public.is_player_parent_or_self(p_player)
    or exists (select 1 from public.coaching_businesses where id = p_business and owner_id = auth.uid())
  ) then raise exception 'not authorized'; end if;
  update public.coaching_player_links
     set status = 'ended', ended_at = now(), ended_by = auth.uid(), end_reason = left(coalesce(p_reason, ''), 300)
   where business_id = p_business and player_id = p_player and status = 'active';
  if not found then raise exception 'no active relationship'; end if;
  update public.coaching_bookings x
     set status = 'cancelled', cancelled_at = now(), cancelled_by = auth.uid()
    from public.coaching_sessions s
   where s.id = x.session_id and x.business_id = p_business and x.player_id = p_player
     and x.status = 'booked' and s.starts_at > now();
  update public.coaching_group_members set left_at = now()
   where business_id = p_business and player_id = p_player and left_at is null;
end $$;

-- ------------------------------------------------------------ invites
alter table public.coaching_invites
  add column if not exists created_by uuid references auth.users (id) on delete set null default auth.uid(),
  add column if not exists created_at timestamptz not null default now(),
  add column if not exists max_uses int check (max_uses is null or max_uses between 1 and 500),
  add column if not exists uses int not null default 0,
  add column if not exists revoked_at timestamptz;

create or replace function public.create_coaching_invite(p_business uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
begin
  return public.create_coaching_invite_v2(p_business, null);
end $$;

create or replace function public.create_coaching_invite_v2(p_business uuid, p_max_uses int default null) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_token uuid;
begin
  if not exists (select 1 from public.coaching_businesses where id = p_business and owner_id = auth.uid()) then
    raise exception 'not authorized';
  end if;
  insert into public.coaching_invites (business_id, max_uses) values (p_business, p_max_uses) returning token into v_token;
  return v_token;
end $$;

create or replace function public.revoke_coaching_invite(p_token uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.coaching_invites i set revoked_at = now()
   where i.token = p_token and i.revoked_at is null
     and exists (select 1 from public.coaching_businesses b where b.id = i.business_id and b.owner_id = auth.uid());
  if not found then raise exception 'not authorized'; end if;
end $$;

-- The coach's name for a valid invite. Readable before sign-in: the token is the secret.
create or replace function public.coaching_invite_name(p_token uuid) returns text
language sql stable security definer set search_path = '' as $$
  select b.name from public.coaching_invites i join public.coaching_businesses b on b.id = i.business_id
  where i.token = p_token and i.expires_at > now() and i.revoked_at is null
    and (i.max_uses is null or i.uses < i.max_uses)
$$;

create or replace function public.accept_coaching_invite(p_token uuid, p_player uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_inv public.coaching_invites%rowtype;
begin
  if auth.uid() is null or not public.is_player_parent_or_self(p_player) then raise exception 'not authorized'; end if;
  select * into v_inv from public.coaching_invites where token = p_token for update;
  if not found or v_inv.expires_at <= now() or v_inv.revoked_at is not null
     or (v_inv.max_uses is not null and v_inv.uses >= v_inv.max_uses) then
    raise exception 'invalid invite';
  end if;
  if public.coaching_link_active(v_inv.business_id, p_player) then return; end if;
  insert into public.coaching_player_links (business_id, player_id, approved_by)
  values (v_inv.business_id, p_player, auth.uid())
  on conflict (business_id, player_id) do update
    set status = 'active', ended_at = null, ended_by = null, end_reason = '', approved_by = auth.uid();
  update public.coaching_invites set uses = uses + 1 where token = p_token;
end $$;

-- Roster: active relationships only.
create or replace function public.coaching_roster(p_business uuid)
returns table(player_id uuid, first_name text, last_name text)
language sql stable security definer set search_path = '' as $$
  select p.id, p.first_name::text, p.last_name::text
  from public.coaching_player_links l
  join public.players p on p.id = l.player_id
  join public.coaching_businesses b on b.id = l.business_id
  where b.id = p_business and b.owner_id = auth.uid() and l.status = 'active'
  order by p.first_name, p.last_name
$$;

-- ------------------------------------------------------------ groups
alter table public.coaching_group_members
  add column if not exists joined_at timestamptz not null default now(),
  add column if not exists left_at timestamptz;
drop policy if exists owner_insert on public.coaching_group_members;
create policy owner_insert on public.coaching_group_members for insert to authenticated with check (
  exists (select 1 from public.coaching_businesses b where b.id = business_id and b.owner_id = auth.uid())
  and public.coaching_link_active(business_id, player_id)
);

-- ------------------------------------------------------------ sessions
alter table public.coaching_sessions
  add column if not exists status text not null default 'scheduled',
  add column if not exists cancelled_at timestamptz,
  add column if not exists cancel_reason text not null default '',
  add column if not exists created_at timestamptz not null default now();
alter table public.coaching_sessions drop constraint if exists coaching_sessions_status_check;
alter table public.coaching_sessions add constraint coaching_sessions_status_check
  check (status in ('scheduled', 'cancelled') and (status = 'cancelled') = (cancelled_at is not null) and char_length(cancel_reason) <= 300);

create or replace function public.update_coaching_session(
  p_session uuid, p_title text, p_starts timestamptz, p_ends timestamptz, p_venue text, p_capacity int
) returns void language plpgsql security definer set search_path = '' as $$
declare s public.coaching_sessions%rowtype; v_booked int;
begin
  select * into s from public.coaching_sessions where id = p_session for update;
  if not found or not exists (select 1 from public.coaching_businesses b where b.id = s.business_id and b.owner_id = auth.uid()) then
    raise exception 'not authorized';
  end if;
  if s.status <> 'scheduled' then raise exception 'session cancelled'; end if;
  select count(*) into v_booked from public.coaching_bookings where session_id = p_session and status = 'booked';
  if p_capacity < v_booked then raise exception 'capacity below bookings'; end if;
  update public.coaching_sessions
     set title = trim(p_title), starts_at = p_starts, ends_at = p_ends, venue = trim(p_venue), capacity = p_capacity
   where id = p_session;
  if v_booked > 0 and (p_starts <> s.starts_at or trim(p_venue) <> s.venue) then
    perform public.notify_users(
      array(select distinct g.user_id from public.coaching_bookings x
            join public.player_guardians g on g.player_id = x.player_id and g.relation in ('parent', 'self')
            where x.session_id = p_session and x.status = 'booked'),
      null, 'coaching_session_changed', 'שינוי באימון', trim(p_title) || ': עודכנו המועד או המקום',
      '#private-coach/parent', p_session, null);
  end if;
end $$;

create or replace function public.cancel_coaching_session(p_session uuid, p_reason text default '') returns int
language plpgsql security definer set search_path = '' as $$
declare s public.coaching_sessions%rowtype; v_users uuid[]; v_n int;
begin
  select * into s from public.coaching_sessions where id = p_session for update;
  if not found or not exists (select 1 from public.coaching_businesses b where b.id = s.business_id and b.owner_id = auth.uid()) then
    raise exception 'not authorized';
  end if;
  if s.status = 'cancelled' then return 0; end if;
  v_users := array(select distinct g.user_id from public.coaching_bookings x
    join public.player_guardians g on g.player_id = x.player_id and g.relation in ('parent', 'self')
    where x.session_id = p_session and x.status = 'booked');
  update public.coaching_sessions set status = 'cancelled', cancelled_at = now(), cancel_reason = left(coalesce(p_reason, ''), 300)
   where id = p_session;
  get diagnostics v_n = row_count;
  if cardinality(v_users) > 0 then
    perform public.notify_users(v_users, null, 'coaching_session_cancelled', 'אימון בוטל',
      s.title || coalesce(nullif(': ' || left(coalesce(p_reason, ''), 120), ': '), ''), '#private-coach/parent', p_session, null);
  end if;
  return cardinality(v_users);
end $$;

-- ------------------------------------------------------------ bookings
alter table public.coaching_bookings
  add column if not exists status text not null default 'booked',
  add column if not exists booked_at timestamptz not null default now(),
  add column if not exists booked_by uuid references auth.users (id) on delete set null default auth.uid(),
  add column if not exists cancelled_at timestamptz,
  add column if not exists cancelled_by uuid references auth.users (id) on delete set null;
alter table public.coaching_bookings drop constraint if exists coaching_bookings_status_check;
alter table public.coaching_bookings add constraint coaching_bookings_status_check
  check (status in ('booked', 'cancelled') and (status = 'cancelled') = (cancelled_at is not null));
alter table public.coaching_bookings drop constraint if exists coaching_bookings_attendance_check;
alter table public.coaching_bookings add constraint coaching_bookings_attendance_check
  check (attendance in ('pending', 'present', 'late', 'absent'));
create index if not exists coaching_bookings_active_idx on public.coaching_bookings (session_id) where status = 'booked';

create or replace function public.parent_coaching_sessions()
returns table(session_id uuid, player_id uuid, player_name text, business_name text, title text,
  starts_at timestamptz, ends_at timestamptz, venue text, capacity integer, booked bigint, is_booked boolean)
language sql stable security definer set search_path = '' as $$
  select s.id, l.player_id, concat(p.first_name, ' ', p.last_name), b.name, s.title, s.starts_at, s.ends_at, s.venue, s.capacity,
    (select count(*) from public.coaching_bookings x where x.session_id = s.id and x.status = 'booked'),
    exists (select 1 from public.coaching_bookings x where x.session_id = s.id and x.player_id = l.player_id and x.status = 'booked')
  from public.coaching_player_links l
  join public.coaching_sessions s on s.business_id = l.business_id
  join public.players p on p.id = l.player_id
  join public.coaching_businesses b on b.id = l.business_id
  where auth.uid() is not null and public.is_player_parent_or_self(l.player_id)
    and l.status = 'active' and s.status = 'scheduled' and s.starts_at > now()
    and (s.group_id is null or exists (select 1 from public.coaching_group_members m
      where m.group_id = s.group_id and m.player_id = l.player_id and m.left_at is null))
  order by s.starts_at
$$;

-- Same lock as before (row lock on the session serializes bookings for it), now with
-- statuses instead of deletes.
create or replace function public.set_coaching_booking(p_session uuid, p_player uuid, p_book boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare s public.coaching_sessions%rowtype; v_status text;
begin
  if auth.uid() is null or not public.is_player_parent_or_self(p_player) then raise exception 'not authorized'; end if;
  select * into s from public.coaching_sessions where id = p_session for update;
  if not found or s.starts_at <= now() or s.status <> 'scheduled' then raise exception 'session unavailable'; end if;
  select status into v_status from public.coaching_bookings where session_id = p_session and player_id = p_player;
  if not p_book then
    update public.coaching_bookings set status = 'cancelled', cancelled_at = now(), cancelled_by = auth.uid()
     where session_id = p_session and player_id = p_player and status = 'booked';
    return;
  end if;
  if v_status = 'booked' then return; end if;
  if not public.coaching_link_active(s.business_id, p_player) then raise exception 'not linked'; end if;
  if s.group_id is not null and not exists (select 1 from public.coaching_group_members
     where group_id = s.group_id and player_id = p_player and left_at is null) then raise exception 'not in group'; end if;
  if (select count(*) from public.coaching_bookings where session_id = p_session and status = 'booked') >= s.capacity then
    raise exception 'session full';
  end if;
  if v_status = 'cancelled' then
    update public.coaching_bookings
       set status = 'booked', cancelled_at = null, cancelled_by = null, booked_at = now(), booked_by = auth.uid(), attendance = 'pending'
     where session_id = p_session and player_id = p_player;
  else
    insert into public.coaching_bookings (session_id, business_id, player_id) values (s.id, s.business_id, p_player);
  end if;
end $$;

create or replace function public.coaching_attendance(p_session uuid)
returns table(player_id uuid, player_name text, attendance text)
language sql stable security definer set search_path = '' as $$
  select x.player_id, concat(p.first_name, ' ', p.last_name), x.attendance
  from public.coaching_bookings x
  join public.players p on p.id = x.player_id
  join public.coaching_businesses b on b.id = x.business_id
  where x.session_id = p_session and b.owner_id = auth.uid() and x.status = 'booked'
  order by p.first_name, p.last_name
$$;

create or replace function public.set_coaching_attendance(p_session uuid, p_player uuid, p_status text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if p_status not in ('pending', 'present', 'late', 'absent') then raise exception 'invalid status'; end if;
  update public.coaching_bookings x set attendance = p_status
   where x.session_id = p_session and x.player_id = p_player and x.status = 'booked'
     and exists (select 1 from public.coaching_businesses b where b.id = x.business_id and b.owner_id = auth.uid());
  if not found then raise exception 'not authorized'; end if;
end $$;

-- ------------------------------------------------------------ development
alter table public.coaching_development
  add column if not exists recorded_by uuid references auth.users (id) on delete set null default auth.uid(),
  add column if not exists visibility text not null default 'family';
alter table public.coaching_development drop constraint if exists coaching_development_visibility_check;
alter table public.coaching_development add constraint coaching_development_visibility_check
  check (visibility in ('family', 'staff'));

drop policy if exists development_owner_read on public.coaching_development;
drop policy if exists development_owner_write on public.coaching_development;
drop policy if exists development_parent_read on public.coaching_development;
create policy development_owner_read on public.coaching_development for select to authenticated using (
  exists (select 1 from public.coaching_businesses b where b.id = business_id and b.owner_id = auth.uid())
  and public.coaching_link_active(business_id, player_id)
);
create policy development_owner_write on public.coaching_development for insert to authenticated with check (
  exists (select 1 from public.coaching_businesses b where b.id = business_id and b.owner_id = auth.uid())
  and public.coaching_link_active(business_id, player_id)
  and recorded_by = auth.uid()
);
create policy development_parent_read on public.coaching_development for select to authenticated using (
  visibility = 'family' and public.is_player_parent_or_self(player_id)
);

-- ------------------------------------------------------------ home tasks
alter table public.coaching_home_completions
  add column if not exists completed_by uuid references auth.users (id) on delete set null default auth.uid();
drop policy if exists task_read on public.coaching_home_tasks;
drop policy if exists task_create on public.coaching_home_tasks;
create policy task_read on public.coaching_home_tasks for select to authenticated using (
  public.is_player_parent_or_self(player_id) or (
    exists (select 1 from public.coaching_businesses b where b.id = business_id and b.owner_id = auth.uid())
    and public.coaching_link_active(business_id, player_id)
  )
);
create policy task_create on public.coaching_home_tasks for insert to authenticated with check (
  exists (select 1 from public.coaching_businesses b where b.id = business_id and b.owner_id = auth.uid())
  and public.coaching_link_active(business_id, player_id)
);
drop policy if exists completion_create on public.coaching_home_completions;
drop policy if exists completion_delete on public.coaching_home_completions;
create policy completion_create on public.coaching_home_completions for insert to authenticated with check (
  completed_by = auth.uid()
  and exists (select 1 from public.coaching_home_tasks t where t.id = task_id and public.is_player_parent_or_self(t.player_id))
);
create policy completion_delete on public.coaching_home_completions for delete to authenticated using (
  exists (select 1 from public.coaching_home_tasks t where t.id = task_id and public.is_player_parent_or_self(t.player_id))
);

-- ------------------------------------------------------------ grants
revoke all on function public.end_coaching_relationship(uuid, uuid, text), public.create_coaching_invite_v2(uuid, int),
  public.revoke_coaching_invite(uuid), public.update_coaching_session(uuid, text, timestamptz, timestamptz, text, int),
  public.cancel_coaching_session(uuid, text) from public, anon;
grant execute on function public.end_coaching_relationship(uuid, uuid, text), public.create_coaching_invite_v2(uuid, int),
  public.revoke_coaching_invite(uuid), public.update_coaching_session(uuid, text, timestamptz, timestamptz, text, int),
  public.cancel_coaching_session(uuid, text) to authenticated;
grant execute on function public.coaching_invite_name(uuid) to anon, authenticated;

commit;
