-- Rollback for 20261203170000_studio_club_staff.sql.
-- Back to owner-only session functions (as in 20261130180000, 20261203130000 and 20261203150000),
-- removes the staff policies and functions. The tables coaching_staff / coaching_staff_invites and the
-- column coaching_sessions.coach_user_id stay with their rows (nothing reads them once this runs).
begin;
drop policy if exists development_staff_read on public.coaching_development;
drop policy if exists development_staff_write on public.coaching_development;
drop policy if exists task_staff_read on public.coaching_home_tasks;
drop policy if exists task_staff_create on public.coaching_home_tasks;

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

create or replace function public.studio_set_session_note(p_session uuid, p_note text)
returns int language plpgsql security definer set search_path = '' as $$
declare s public.coaching_sessions%rowtype; v_note text := left(trim(coalesce(p_note, '')), 300); v_users uuid[];
begin
  select * into s from public.coaching_sessions where id = p_session for update;
  if not found or not public.studio_is_owner(s.business_id) then raise exception 'not authorized' using errcode = '42501'; end if;
  if s.status <> 'scheduled' then raise exception 'session unavailable' using errcode = '22023'; end if;
  if v_note = s.note then return 0; end if;
  update public.coaching_sessions set note = v_note where id = p_session;
  if v_note = '' or s.starts_at <= now() then return 0; end if;
  v_users := public.studio_family_of(array(select b.player_id from public.coaching_bookings b where b.session_id = p_session and b.status = 'booked'));
  perform public.notify_users(v_users, null, 'coaching_message', 'הערה לאימון: ' || s.title,
    public.studio_when(s.starts_at) || ': ' || v_note, '#studio/family/calendar', s.id, null);
  return cardinality(v_users);
end $$;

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
  join coaching_businesses c on c.id = p.business_id
  where p.id = p_plan and c.owner_id = auth.uid()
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
  where p.business_id = p_business and p.archived_at is null and studio_is_owner(p_business)
$$;

create or replace function public.studio_assign_plan(p_session uuid, p_plan uuid)
returns void language plpgsql security definer set search_path = public as $$
declare v_business uuid;
begin
  select s.business_id into v_business from coaching_sessions s where s.id = p_session;
  if v_business is null or not studio_is_owner(v_business)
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
declare v_business uuid;
begin
  select s.business_id into v_business from coaching_sessions s where s.id = p_session;
  if v_business is null or not studio_is_owner(v_business) then raise exception 'not authorized' using errcode = '42501'; end if;
  delete from coaching_plan_assignments where session_id = p_session;
end $$;

create or replace function public.studio_session_plans(p_business uuid, p_from timestamptz, p_to timestamptz)
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('session_id', a.session_id, 'plan_id', a.plan_id,
                                               'assigned_at', a.assigned_at, 'snapshot', a.snapshot)), '[]'::jsonb)
  from coaching_plan_assignments a
  join coaching_sessions s on s.id = a.session_id and s.business_id = a.business_id
  where a.business_id = p_business and studio_is_owner(p_business)
    and s.starts_at >= p_from and s.starts_at < p_to and p_to <= p_from + interval '62 days'
$$;

drop function if exists public.studio_run_session(uuid);
drop function if exists public.studio_staff_sessions(uuid, timestamptz, timestamptz);
drop function if exists public.studio_my_clubs();
drop function if exists public.studio_staff_accept(uuid);
drop function if exists public.studio_staff_invite_name(uuid);
drop function if exists public.studio_assign_coach(uuid, uuid);
drop function if exists public.studio_staff_remove(uuid, uuid);
drop function if exists public.studio_staff_revoke_invite(uuid);
drop function if exists public.studio_staff(uuid);
drop function if exists public.studio_staff_invite(uuid);
drop function if exists public.studio_staff_sees_player(uuid, uuid);
drop function if exists public.studio_runs_session(uuid);
drop function if exists public.studio_is_staff(uuid);
notify pgrst, 'reload schema';
commit;
