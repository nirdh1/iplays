-- iplays studio — coaches on a club's staff (user decision 2026-12-02).
--
-- Run after 20261203160000_studio_calendar_events.sql.
-- Rollback: supabase/rollback/20261203170000_studio_club_staff.down.sql
-- Additive: two new tables, one nullable column on coaching_sessions (the session's coach), new
-- functions, two policies added, and seven session functions widened from "the owner" to "the owner
-- or the staff coach assigned to that session". No row is changed or deleted.
--
-- Who does what:
--   * the club owner (coaching_businesses.owner_id) invites a coach by link, sees the staff,
--     removes a coach, and assigns a staff coach to a session. Only the owner creates, edits,
--     cancels and deletes sessions (unchanged).
--   * a staff coach sees only the sessions assigned to them and the players booked to those
--     sessions: marks attendance, writes the note to participants, picks a club plan, runs the
--     training and writes the training report for those players.
--   * a staff coach never sees money (prices, payments, expenses), body metrics, or club players
--     outside their sessions. Their own private business stays separate.

begin;

-- 1. staff and invites ----------------------------------------------------------------------------
create table if not exists public.coaching_staff (
  business_id uuid not null references public.coaching_businesses (id) on delete restrict,
  user_id uuid not null references auth.users (id) on delete restrict,
  status text not null default 'active' check (status in ('active', 'removed')),
  joined_at timestamptz not null default now(),
  removed_at timestamptz,
  removed_by uuid references auth.users (id) on delete set null,
  primary key (business_id, user_id),
  check ((status = 'removed') = (removed_at is not null))
);
alter table public.coaching_staff enable row level security;
revoke all on public.coaching_staff from anon, authenticated;

create table if not exists public.coaching_staff_invites (
  token uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.coaching_businesses (id) on delete restrict,
  created_by uuid references auth.users (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '14 days',
  used_by uuid references auth.users (id) on delete set null,
  used_at timestamptz,
  revoked_at timestamptz
);
create index if not exists coaching_staff_invites_business_idx on public.coaching_staff_invites (business_id);
alter table public.coaching_staff_invites enable row level security;
revoke all on public.coaching_staff_invites from anon, authenticated;

-- the session's coach (null = the owner runs it)
alter table public.coaching_sessions add column if not exists coach_user_id uuid references auth.users (id) on delete set null;
create index if not exists coaching_sessions_coach_idx on public.coaching_sessions (coach_user_id, starts_at) where coach_user_id is not null;

-- 2. helpers ----------------------------------------------------------------------------------------
create or replace function public.studio_is_staff(p_business uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select auth.uid() is not null and exists (select 1 from public.coaching_staff s
    where s.business_id = p_business and s.user_id = auth.uid() and s.status = 'active')
$$;

-- The owner, or the active staff coach assigned to this session.
create or replace function public.studio_runs_session(p_session uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select auth.uid() is not null and exists (select 1 from public.coaching_sessions s where s.id = p_session
    and (public.studio_is_owner(s.business_id) or (s.coach_user_id = auth.uid() and public.studio_is_staff(s.business_id))))
$$;

-- A staff coach and a player: the player is booked to a session that coach runs in that business,
-- and the family's link with the club is active.
create or replace function public.studio_staff_sees_player(p_business uuid, p_player uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select public.studio_is_staff(p_business) and public.coaching_link_active(p_business, p_player) and exists (
    select 1 from public.coaching_bookings x join public.coaching_sessions s on s.id = x.session_id
    where x.business_id = p_business and x.player_id = p_player and x.status = 'booked' and s.coach_user_id = auth.uid())
$$;
revoke all on function public.studio_is_staff(uuid), public.studio_runs_session(uuid), public.studio_staff_sees_player(uuid, uuid)
  from public, anon, authenticated;

-- 3. the owner: invite, list, remove, assign ----------------------------------------------------------
create or replace function public.studio_staff_invite(p_business uuid)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v uuid;
begin
  if not public.studio_is_owner(p_business) then raise exception 'not authorized' using errcode = '42501'; end if;
  if (select count(*) from public.coaching_staff_invites where business_id = p_business and created_at > now() - interval '1 day') >= 20 then
    raise exception 'too many invites' using errcode = '54000';
  end if;
  insert into public.coaching_staff_invites (business_id) values (p_business) returning token into v;
  return v;
end $$;

create or replace function public.studio_staff(p_business uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select case when not public.studio_is_owner(p_business) then null else jsonb_build_object(
    'staff', coalesce((select jsonb_agg(jsonb_build_object('user_id', s.user_id,
               'name', coalesce(nullif(p.full_name, ''), split_part(coalesce(p.email, ''), '@', 1), 'מאמן'),
               'joined_at', s.joined_at,
               'sessions_ahead', (select count(*) from public.coaching_sessions x where x.business_id = p_business
                                  and x.coach_user_id = s.user_id and x.status = 'scheduled' and x.starts_at > now())) order by s.joined_at)
             from public.coaching_staff s left join public.profiles p on p.id = s.user_id
             where s.business_id = p_business and s.status = 'active'), '[]'::jsonb),
    'invites', coalesce((select jsonb_agg(jsonb_build_object('token', i.token, 'created_at', i.created_at, 'expires_at', i.expires_at) order by i.created_at desc)
             from public.coaching_staff_invites i
             where i.business_id = p_business and i.used_at is null and i.revoked_at is null and i.expires_at > now()), '[]'::jsonb)) end
$$;

create or replace function public.studio_staff_revoke_invite(p_token uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare v uuid;
begin
  select business_id into v from public.coaching_staff_invites where token = p_token;
  if v is null or not public.studio_is_owner(v) then raise exception 'not authorized' using errcode = '42501'; end if;
  update public.coaching_staff_invites set revoked_at = now() where token = p_token and revoked_at is null;
end $$;

-- Remove a coach: their coming sessions go back to the owner (the sessions themselves stay).
create or replace function public.studio_staff_remove(p_business uuid, p_user uuid)
returns int language plpgsql security definer set search_path = '' as $$
declare v_n int;
begin
  if not public.studio_is_owner(p_business) then raise exception 'not authorized' using errcode = '42501'; end if;
  update public.coaching_staff set status = 'removed', removed_at = now(), removed_by = auth.uid()
   where business_id = p_business and user_id = p_user and status = 'active';
  if not found then raise exception 'not found' using errcode = 'P0002'; end if;
  update public.coaching_sessions set coach_user_id = null
   where business_id = p_business and coach_user_id = p_user and starts_at > now();
  get diagnostics v_n = row_count;
  return v_n;
end $$;

-- Assign a staff coach to a session (null: the owner runs it). The coach is told.
create or replace function public.studio_assign_coach(p_session uuid, p_user uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare s public.coaching_sessions%rowtype;
begin
  select * into s from public.coaching_sessions where id = p_session for update;
  if not found or not public.studio_is_owner(s.business_id) then raise exception 'not authorized' using errcode = '42501'; end if;
  if p_user is not null and not exists (select 1 from public.coaching_staff where business_id = s.business_id and user_id = p_user and status = 'active') then
    raise exception 'not on staff' using errcode = '22023';
  end if;
  if s.coach_user_id is not distinct from p_user then return; end if;
  update public.coaching_sessions set coach_user_id = p_user where id = p_session;
  if p_user is not null and s.status = 'scheduled' and s.starts_at > now() then
    perform public.notify_users(array[p_user], null, 'coaching_message', 'שובצת לאימון: ' || s.title,
      public.studio_when(s.starts_at) || ' · ' || s.venue, '#studio/club/' || s.business_id || '/calendar', s.id, null);
  end if;
end $$;

-- 4. the coach: join, clubs, sessions ------------------------------------------------------------------
create or replace function public.studio_staff_invite_name(p_token uuid)
returns text language sql stable security definer set search_path = '' as $$
  select b.name from public.coaching_staff_invites i join public.coaching_businesses b on b.id = i.business_id
  where i.token = p_token and i.used_at is null and i.revoked_at is null and i.expires_at > now() and auth.uid() is not null
$$;

create or replace function public.studio_staff_accept(p_token uuid)
returns uuid language plpgsql security definer set search_path = '' as $$
declare i public.coaching_staff_invites%rowtype;
begin
  if auth.uid() is null then raise exception 'not authorized' using errcode = '42501'; end if;
  select * into i from public.coaching_staff_invites where token = p_token for update;
  if not found or i.used_at is not null or i.revoked_at is not null or i.expires_at <= now() then
    raise exception 'invite unavailable' using errcode = '22023';
  end if;
  if public.studio_is_owner(i.business_id) then raise exception 'own club' using errcode = '22023'; end if;
  insert into public.coaching_staff (business_id, user_id) values (i.business_id, auth.uid())
  on conflict (business_id, user_id) do update set status = 'active', joined_at = now(), removed_at = null, removed_by = null;
  update public.coaching_staff_invites set used_by = auth.uid(), used_at = now() where token = p_token;
  return i.business_id;
end $$;

-- The clubs the caller coaches at.
create or replace function public.studio_my_clubs()
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', b.id, 'name', b.name, 'sport', b.sport) order by b.name), '[]'::jsonb)
  from public.coaching_staff s join public.coaching_businesses b on b.id = s.business_id
  where s.user_id = auth.uid() and s.status = 'active'
$$;

-- The caller's sessions at clubs (one club, or all with p_business null), at most 62 days. No price.
create or replace function public.studio_staff_sessions(p_business uuid, p_from timestamptz, p_to timestamptz)
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'business_id', s.business_id, 'business_name', b.name,
           'title', s.title, 'starts_at', s.starts_at, 'ends_at', s.ends_at, 'venue', s.venue, 'capacity', s.capacity,
           'status', s.status, 'group_id', s.group_id, 'series_id', s.series_id, 'note', s.note,
           'booked', (select count(*) from public.coaching_bookings x where x.session_id = s.id and x.status = 'booked'))
         order by s.starts_at), '[]'::jsonb)
  from public.coaching_sessions s
  join public.coaching_businesses b on b.id = s.business_id
  join public.coaching_staff st on st.business_id = s.business_id and st.user_id = auth.uid() and st.status = 'active'
  where s.coach_user_id = auth.uid() and (p_business is null or s.business_id = p_business)
    and s.starts_at >= p_from and s.starts_at < p_to and p_to > p_from and p_to <= p_from + interval '62 days'
$$;

-- One session the caller runs (owner or assigned staff). No price.
create or replace function public.studio_run_session(p_session uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', s.id, 'business_id', s.business_id, 'title', s.title, 'starts_at', s.starts_at, 'ends_at', s.ends_at,
           'venue', s.venue, 'capacity', s.capacity, 'status', s.status, 'group_id', s.group_id, 'series_id', s.series_id, 'note', s.note)
  from public.coaching_sessions s where s.id = p_session and public.studio_runs_session(p_session)
$$;

-- 5. widened: the owner or the session's staff coach ----------------------------------------------------
create or replace function public.coaching_attendance(p_session uuid)
returns table(player_id uuid, player_name text, attendance text)
language sql stable security definer set search_path = '' as $$
  select x.player_id, concat(p.first_name, ' ', p.last_name), x.attendance
  from public.coaching_bookings x
  join public.players p on p.id = x.player_id
  where x.session_id = p_session and public.studio_runs_session(p_session) and x.status = 'booked'
  order by p.first_name, p.last_name
$$;

create or replace function public.set_coaching_attendance(p_session uuid, p_player uuid, p_status text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if p_status not in ('pending', 'present', 'late', 'absent') then raise exception 'invalid status'; end if;
  if not public.studio_runs_session(p_session) then raise exception 'not authorized'; end if;
  update public.coaching_bookings x set attendance = p_status
   where x.session_id = p_session and x.player_id = p_player and x.status = 'booked';
  if not found then raise exception 'not authorized'; end if;
end $$;

create or replace function public.studio_set_session_note(p_session uuid, p_note text)
returns int language plpgsql security definer set search_path = '' as $$
declare s public.coaching_sessions%rowtype; v_note text := left(trim(coalesce(p_note, '')), 300); v_users uuid[];
begin
  select * into s from public.coaching_sessions where id = p_session for update;
  if not found or not public.studio_runs_session(p_session) then raise exception 'not authorized' using errcode = '42501'; end if;
  if s.status <> 'scheduled' then raise exception 'session unavailable' using errcode = '22023'; end if;
  if v_note = s.note then return 0; end if;
  update public.coaching_sessions set note = v_note where id = p_session;
  if v_note = '' or s.starts_at <= now() then return 0; end if;
  v_users := public.studio_family_of(array(select b.player_id from public.coaching_bookings b where b.session_id = p_session and b.status = 'booked'));
  perform public.notify_users(v_users, null, 'coaching_message', 'הערה לאימון: ' || s.title,
    public.studio_when(s.starts_at) || ': ' || v_note, '#studio/family/calendar', s.id, null);
  return cardinality(v_users);
end $$;

-- club plans: the staff read them (to pick one and run it), only the owner writes them
create or replace function public.studio_plan(p_plan uuid)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object('id', p.id, 'team_id', p.business_id, 'title', p.title, 'goal', p.goal, 'notes', p.notes,
           'status', 'ready', 'updated_at', p.updated_at,
           'total_min', coalesce((select sum(studio_block_minutes(b)) from jsonb_array_elements(p.blocks) b), 0),
           'blocks', coalesce((select jsonb_agg(
               (b - 'exercise_id' - 'stations') || jsonb_build_object(
                 'minutes', studio_block_minutes(b),
                 'exercise', case when b ->> 'exercise_id' is not null then studio_plan_exercise((b ->> 'exercise_id')::uuid) end,
                 'stations', coalesce((select jsonb_agg((s - 'exercise_id') || jsonb_build_object(
                                 'exercise', case when s ->> 'exercise_id' is not null then studio_plan_exercise((s ->> 'exercise_id')::uuid) end)
                               order by si) from jsonb_array_elements(b -> 'stations') with ordinality x(s, si)), '[]'::jsonb))
             order by bi) from jsonb_array_elements(p.blocks) with ordinality y(b, bi)), '[]'::jsonb))
  from coaching_plans p
  where p.id = p_plan and (studio_is_owner(p.business_id) or studio_is_staff(p.business_id))
$$;

create or replace function public.studio_plans(p_business uuid)
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', p.id, 'title', p.title, 'goal', p.goal, 'status', 'ready', 'updated_at', p.updated_at,
           'blocks', jsonb_array_length(p.blocks),
           'total_min', coalesce((select sum(studio_block_minutes(b)) from jsonb_array_elements(p.blocks) b), 0),
           'assigned', (select count(*) from coaching_plan_assignments a where a.plan_id = p.id))
         order by p.updated_at desc), '[]'::jsonb)
  from coaching_plans p
  where p.business_id = p_business and p.archived_at is null and (studio_is_owner(p_business) or studio_is_staff(p_business))
$$;

create or replace function public.studio_assign_plan(p_session uuid, p_plan uuid)
returns void language plpgsql security definer set search_path = public as $$
declare v_business uuid;
begin
  select s.business_id into v_business from coaching_sessions s where s.id = p_session;
  if v_business is null or not studio_runs_session(p_session)
     or not exists (select 1 from coaching_plans p where p.id = p_plan and p.business_id = v_business and p.archived_at is null) then
    raise exception 'not authorized' using errcode = '42501';
  end if;
  insert into coaching_plan_assignments (session_id, business_id, plan_id, snapshot)
  values (p_session, v_business, p_plan, studio_plan(p_plan))
  on conflict (session_id) do update set plan_id = excluded.plan_id, snapshot = excluded.snapshot,
                                         assigned_by = auth.uid(), assigned_at = now();
end $$;

create or replace function public.studio_unassign_plan(p_session uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from coaching_sessions s where s.id = p_session) or not studio_runs_session(p_session) then
    raise exception 'not authorized' using errcode = '42501';
  end if;
  delete from coaching_plan_assignments where session_id = p_session;
end $$;

-- the owner sees every session's plan; a staff coach only the sessions they run
create or replace function public.studio_session_plans(p_business uuid, p_from timestamptz, p_to timestamptz)
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('session_id', a.session_id, 'plan_id', a.plan_id,
                                               'assigned_at', a.assigned_at, 'snapshot', a.snapshot)), '[]'::jsonb)
  from coaching_plan_assignments a
  join coaching_sessions s on s.id = a.session_id and s.business_id = a.business_id
  where a.business_id = p_business
    and (studio_is_owner(p_business) or (studio_is_staff(p_business) and s.coach_user_id = auth.uid()))
    and s.starts_at >= p_from and s.starts_at < p_to and p_to <= p_from + interval '62 days'
$$;

-- 6. the training report: the staff coach reads and writes development and home tasks for the
--    players of their sessions (policies are added next to the owner's; the owner's stay).
drop policy if exists development_staff_read on public.coaching_development;
create policy development_staff_read on public.coaching_development for select to authenticated using (
  public.studio_staff_sees_player(business_id, player_id)
);
drop policy if exists development_staff_write on public.coaching_development;
create policy development_staff_write on public.coaching_development for insert to authenticated with check (
  public.studio_staff_sees_player(business_id, player_id)
  and recorded_by = auth.uid()
);
drop policy if exists task_staff_read on public.coaching_home_tasks;
create policy task_staff_read on public.coaching_home_tasks for select to authenticated using (
  public.studio_staff_sees_player(business_id, player_id)
);
drop policy if exists task_staff_create on public.coaching_home_tasks;
create policy task_staff_create on public.coaching_home_tasks for insert to authenticated with check (
  public.studio_staff_sees_player(business_id, player_id)
);
-- policies call these as the querying user
grant execute on function public.studio_staff_sees_player(uuid, uuid), public.studio_is_staff(uuid) to authenticated;

revoke all on function public.studio_staff_invite(uuid), public.studio_staff(uuid), public.studio_staff_revoke_invite(uuid),
  public.studio_staff_remove(uuid, uuid), public.studio_assign_coach(uuid, uuid), public.studio_staff_invite_name(uuid),
  public.studio_staff_accept(uuid), public.studio_my_clubs(), public.studio_staff_sessions(uuid, timestamptz, timestamptz),
  public.studio_run_session(uuid) from public, anon, authenticated;
grant execute on function public.studio_staff_invite(uuid), public.studio_staff(uuid), public.studio_staff_revoke_invite(uuid),
  public.studio_staff_remove(uuid, uuid), public.studio_assign_coach(uuid, uuid), public.studio_staff_invite_name(uuid),
  public.studio_staff_accept(uuid), public.studio_my_clubs(), public.studio_staff_sessions(uuid, timestamptz, timestamptz),
  public.studio_run_session(uuid) to authenticated;

notify pgrst, 'reload schema';
commit;
