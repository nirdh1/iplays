-- iplays studio — training boards for the private coach: the exercise library, the pitch board
-- and session plans, assigned to a session in the coach's calendar.
--
-- Run after 20261203140000_studio_body_metrics.sql.
-- Rollback: supabase/rollback/20261203150000_studio_training_plans.down.sql
-- Additive: two new tables, new functions, and is_any_staff() widened so the owner of a coaching
-- business counts as a coach for the exercise library. No existing row is changed.
--
--   1. The exercise library (exercises, from 20261106200000) already has three scopes: the iPlays
--      base library, a club's library and a coach's personal exercises. A private coach now reads
--      the base library and writes personal exercises (pitch drawing, topics, video link) like any
--      club coach. Club libraries stay with the club.
--   2. coaching_plans: a plan of the business (title, goal, notes, ordered blocks: an exercise,
--      parallel stations, or a break), stored as one JSON list and checked on save. A plan is
--      archived, never deleted, so a session keeps pointing at it.
--   3. coaching_plan_assignments: one plan per session, with a frozen snapshot (later edits to the
--      plan do not rewrite a past session). No foreign key to coaching_sessions: the session is
--      checked in the function, and a session that disappears just leaves an unused row.
--   4. Families see only the title and goal of the plan of their coming sessions, never the
--      exercises.

begin;

-- 1. a private coach is a coach for the library --------------------------------------------------
create or replace function public.is_any_staff()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from team_members where user_id = auth.uid() and role <> 'parent')
      or exists (select 1 from club_staff where user_id = auth.uid())
      or exists (select 1 from coaching_businesses where owner_id = auth.uid());
$$;

-- 2. plans ---------------------------------------------------------------------------------------
create table if not exists public.coaching_plans (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.coaching_businesses (id) on delete restrict,
  title text not null check (char_length(title) between 2 and 80),
  goal text not null default '' check (char_length(goal) <= 200),
  notes text not null default '' check (char_length(notes) <= 1000),
  blocks jsonb not null default '[]'::jsonb check (jsonb_typeof(blocks) = 'array' and pg_column_size(blocks) <= 65536),
  archived_at timestamptz,
  created_by uuid references auth.users (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists coaching_plans_business on public.coaching_plans (business_id, updated_at desc);

create table if not exists public.coaching_plan_assignments (
  session_id uuid primary key,
  business_id uuid not null references public.coaching_businesses (id) on delete restrict,
  plan_id uuid references public.coaching_plans (id) on delete restrict,
  snapshot jsonb not null check (jsonb_typeof(snapshot) = 'object' and pg_column_size(snapshot) <= 524288),
  assigned_by uuid references auth.users (id) on delete set null default auth.uid(),
  assigned_at timestamptz not null default now()
);
create index if not exists coaching_plan_assignments_plan on public.coaching_plan_assignments (plan_id);

alter table public.coaching_plans enable row level security;
alter table public.coaching_plan_assignments enable row level security;
-- no client access to the tables: everything goes through the functions below
revoke all on public.coaching_plans, public.coaching_plan_assignments from anon, authenticated;

-- exercise details for a plan (what the editor shows and what a snapshot freezes)
create or replace function public.studio_plan_exercise(p_id uuid)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object('id', e.id, 'title', e.title, 'category', e.category, 'pitch_preset', e.pitch_preset,
                            'area_w_m', e.area_w_m, 'area_l_m', e.area_l_m, 'diagram', e.diagram,
                            'coaching_points', e.coaching_points, 'equipment', e.equipment)
  from exercises e where e.id = p_id
$$;
revoke all on function public.studio_plan_exercise(uuid) from public, anon, authenticated;

-- Clean and check a list of blocks; refuses what does not fit. Exercise ids must be readable by
-- the caller (the base library or the coach's own).
create or replace function public.studio_clean_blocks(p jsonb)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  b jsonb; s jsonb; v_out jsonb := '[]'::jsonb; v_st jsonb; v_kind text; v_ex uuid; v_n int;
  v_dur int; v_groups int; v_rounds int; v_station int; v_trans int;
begin
  if p is null or jsonb_typeof(p) <> 'array' then raise exception 'bad plan' using errcode = '22023'; end if;
  if jsonb_array_length(p) > 30 then raise exception 'too many blocks' using errcode = '22023'; end if;
  for b in select * from jsonb_array_elements(p) loop
    v_kind := b ->> 'kind';
    if v_kind is null or v_kind not in ('exercise', 'stations', 'break') then raise exception 'bad plan' using errcode = '22023'; end if;
    v_ex := case when v_kind = 'exercise' then nullif(b ->> 'exercise_id', '')::uuid end;
    if v_ex is not null and not exists (select 1 from exercises e where e.id = v_ex and e.status <> 'archived'
                                         and can_read_exercise(e.scope, e.owner_id, e.club_id)) then
      raise exception 'exercise not found' using errcode = 'P0002';
    end if;
    if v_kind = 'exercise' and v_ex is null and btrim(coalesce(b ->> 'title', '')) = '' then
      raise exception 'block needs an exercise or a title' using errcode = '22023';
    end if;
    v_dur := coalesce((b ->> 'duration_min')::int, 15);
    v_groups := coalesce((b ->> 'groups')::int, 4);
    v_rounds := coalesce((b ->> 'rounds')::int, 4);
    v_station := coalesce((b ->> 'station_min')::int, 10);
    v_trans := coalesce((b ->> 'transition_min')::int, 2);
    if v_dur not between 1 and 120 or v_groups not between 2 and 8 or v_rounds not between 1 and 8
       or v_station not between 1 and 60 or v_trans not between 0 and 10 then
      raise exception 'bad plan' using errcode = '22023';
    end if;
    v_st := '[]'::jsonb;
    if v_kind = 'stations' then
      v_n := jsonb_array_length(coalesce(b -> 'stations', '[]'::jsonb));
      if v_n < 2 or v_n > 8 then raise exception 'a stations block needs 2 to 8 stations' using errcode = '22023'; end if;
      if v_rounds > v_n then raise exception 'more rounds than stations' using errcode = '22023'; end if;
      for s in select * from jsonb_array_elements(b -> 'stations') loop
        v_ex := nullif(s ->> 'exercise_id', '')::uuid;
        if v_ex is not null and not exists (select 1 from exercises e where e.id = v_ex and e.status <> 'archived'
                                             and can_read_exercise(e.scope, e.owner_id, e.club_id)) then
          raise exception 'exercise not found' using errcode = 'P0002';
        end if;
        if v_ex is null and btrim(coalesce(s ->> 'title', '')) = '' then
          raise exception 'block needs an exercise or a title' using errcode = '22023';
        end if;
        v_st := v_st || jsonb_build_object('exercise_id', v_ex, 'title', left(btrim(coalesce(s ->> 'title', '')), 80),
                                           'responsible', left(btrim(coalesce(s ->> 'responsible', '')), 40));
      end loop;
      v_ex := null;
    end if;
    v_out := v_out || jsonb_build_object(
      'kind', v_kind, 'title', left(btrim(coalesce(b ->> 'title', '')), 80), 'goal', left(btrim(coalesce(b ->> 'goal', '')), 200),
      'exercise_id', case when v_kind = 'exercise' then nullif(b ->> 'exercise_id', '')::uuid end,
      'duration_min', v_dur, 'groups', v_groups, 'rounds', v_rounds, 'station_min', v_station, 'transition_min', v_trans,
      'stations', v_st);
  end loop;
  return v_out;
end $$;
revoke all on function public.studio_clean_blocks(jsonb) from public, anon, authenticated;

-- minutes of one stored block: stations = rounds × station + (rounds − 1) × transition
create or replace function public.studio_block_minutes(b jsonb)
returns int language sql immutable set search_path = '' as $$
  select case when b ->> 'kind' = 'stations'
              then (b ->> 'rounds')::int * (b ->> 'station_min')::int + greatest((b ->> 'rounds')::int - 1, 0) * (b ->> 'transition_min')::int
              else (b ->> 'duration_min')::int end
$$;

-- The whole plan with exercise details, in the shape of session_plan_json() (the Club OS editor
-- model reads both). null when the caller does not own the business.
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

create or replace function public.studio_save_plan(p_id uuid, p_business uuid, p jsonb)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_business uuid; v_id uuid; v_blocks jsonb;
begin
  if p_id is not null then
    select business_id into v_business from coaching_plans where id = p_id and archived_at is null;
    if not found then raise exception 'plan not found' using errcode = 'P0002'; end if;
  else
    v_business := p_business;
  end if;
  if auth.uid() is null or v_business is null or not studio_is_owner(v_business) then
    raise exception 'not authorized' using errcode = '42501';
  end if;
  v_blocks := studio_clean_blocks(coalesce(p -> 'blocks', '[]'::jsonb));
  if p_id is null then
    insert into coaching_plans (business_id, title, goal, notes, blocks)
    values (v_business, btrim(p ->> 'title'), left(btrim(coalesce(p ->> 'goal', '')), 200),
            left(btrim(coalesce(p ->> 'notes', '')), 1000), v_blocks)
    returning id into v_id;
  else
    update coaching_plans set title = btrim(p ->> 'title'), goal = left(btrim(coalesce(p ->> 'goal', '')), 200),
           notes = left(btrim(coalesce(p ->> 'notes', '')), 1000), blocks = v_blocks, updated_at = now()
    where id = p_id;
    v_id := p_id;
  end if;
  return v_id;
end $$;

-- Archive (sessions that use the plan keep their snapshot).
create or replace function public.studio_archive_plan(p_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare v_business uuid;
begin
  select business_id into v_business from coaching_plans where id = p_id and archived_at is null;
  if v_business is null or not studio_is_owner(v_business) then raise exception 'not authorized' using errcode = '42501'; end if;
  update coaching_plans set archived_at = now() where id = p_id;
end $$;

-- 3. assign to a session ---------------------------------------------------------------------------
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

-- The coach: the plans assigned to sessions in a date range (for the calendar), with the snapshot.
create or replace function public.studio_session_plans(p_business uuid, p_from timestamptz, p_to timestamptz)
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('session_id', a.session_id, 'plan_id', a.plan_id,
                                               'assigned_at', a.assigned_at, 'snapshot', a.snapshot)), '[]'::jsonb)
  from coaching_plan_assignments a
  join coaching_sessions s on s.id = a.session_id and s.business_id = a.business_id
  where a.business_id = p_business and studio_is_owner(p_business)
    and s.starts_at >= p_from and s.starts_at < p_to and p_to <= p_from + interval '62 days'
$$;

-- 4. families: title and goal only, for the sessions they can see ---------------------------------
create or replace function public.studio_family_plan_summaries()
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('session_id', s.id, 'title', a.snapshot ->> 'title', 'goal', a.snapshot ->> 'goal')), '[]'::jsonb)
  from public.coaching_plan_assignments a
  join public.coaching_sessions s on s.id = a.session_id and s.business_id = a.business_id
  where s.status = 'scheduled' and s.starts_at > now() - interval '3 hours'
    and exists (select 1 from public.coaching_player_links l
                where l.business_id = s.business_id and l.status = 'active' and public.is_player_parent_or_self(l.player_id)
                  and (s.group_id is null or exists (select 1 from public.coaching_group_members m
                         where m.group_id = s.group_id and m.player_id = l.player_id and m.left_at is null)))
$$;

revoke all on function public.studio_block_minutes(jsonb), public.studio_plan(uuid), public.studio_plans(uuid),
  public.studio_save_plan(uuid, uuid, jsonb), public.studio_archive_plan(uuid), public.studio_assign_plan(uuid, uuid),
  public.studio_unassign_plan(uuid), public.studio_session_plans(uuid, timestamptz, timestamptz),
  public.studio_family_plan_summaries() from public, anon, authenticated;
grant execute on function public.studio_plan(uuid), public.studio_plans(uuid), public.studio_save_plan(uuid, uuid, jsonb),
  public.studio_archive_plan(uuid), public.studio_assign_plan(uuid, uuid), public.studio_unassign_plan(uuid),
  public.studio_session_plans(uuid, timestamptz, timestamptz), public.studio_family_plan_summaries() to authenticated;

notify pgrst, 'reload schema';
commit;
