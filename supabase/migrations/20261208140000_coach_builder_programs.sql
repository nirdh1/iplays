-- Coach upgrade, stage 5: training builder, multi-week programs, home practice from the library.
--
-- Extends what exists (coaching_plans + snapshots per session, coaching_home_tasks / completions):
--   1. Plans: age group, level, participants, available equipment, template and favourite flags.
--      Blocks keep a phase (warm-up ... cool-down), reps, sets, notes and a rest / transition time that
--      counts in the plan total. Duplicate a plan. Snapshots keep freezing history: editing a plan or a
--      template never rewrites a session that already has it.
--   2. Run mode: the session's assignment remembers which blocks were done and the coach's notes.
--   3. coaching_programs: a multi-week program for a trainee or a training group (plans, home exercises,
--      goals, baseline, progress notes, final evaluation). Owner only; families do not see it.
--   4. Home practice: a task can come from a library exercise marked safe for home. The task keeps a
--      snapshot (diagram, steps, safety) because families cannot read the library. The family reports
--      done + comment + an optional video link (link only, no upload); the coach gives feedback and can
--      assign a follow-up task.
--
-- Additive and backward compatible. Old plans and tasks read exactly as before.
-- Rollback: supabase/rollback/20261208140000_coach_builder_programs.down.sql
begin;

-- 1. plans ------------------------------------------------------------------------------------------
alter table public.coaching_plans
  add column if not exists age_group text not null default '',
  add column if not exists level smallint,
  add column if not exists participants smallint,
  add column if not exists equipment text[] not null default '{}',
  add column if not exists is_template boolean not null default false,
  add column if not exists favorite boolean not null default false;
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'coaching_plans_meta_check') then
    alter table public.coaching_plans add constraint coaching_plans_meta_check check (
      char_length(age_group) <= 20 and (level is null or level between 1 and 3)
      and (participants is null or participants between 1 and 60) and coalesce(cardinality(equipment), 0) <= 20);
  end if;
end $$;

create or replace function public.studio_plan_exercise(p_id uuid)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object('id', e.id, 'title', e.title, 'category', e.category, 'pitch_preset', e.pitch_preset,
                            'area_w_m', e.area_w_m, 'area_l_m', e.area_l_m, 'diagram', e.diagram,
                            'coaching_points', e.coaching_points, 'equipment', e.equipment,
                            'sport', e.sport, 'objective', e.objective, 'steps', e.steps, 'duration_min', e.duration_min,
                            'safety_notes', e.safety_notes)
  from exercises e where e.id = p_id
$$;
revoke all on function public.studio_plan_exercise(uuid) from public, anon, authenticated;

create or replace function public.studio_clean_blocks(p jsonb)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  b jsonb; s jsonb; v_out jsonb := '[]'::jsonb; v_st jsonb; v_kind text; v_ex uuid; v_n int;
  v_dur int; v_groups int; v_rounds int; v_station int; v_trans int; v_rest int; v_reps int; v_sets int; v_phase text;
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
    v_rest := coalesce((b ->> 'rest_min')::int, 0);
    v_reps := nullif(b ->> 'reps', '')::int;
    v_sets := nullif(b ->> 'sets', '')::int;
    v_phase := nullif(b ->> 'phase', '');
    if v_dur not between 1 and 120 or v_groups not between 2 and 8 or v_rounds not between 1 and 8
       or v_station not between 1 and 60 or v_trans not between 0 and 10 or v_rest not between 0 and 20
       or (v_reps is not null and v_reps not between 1 and 500) or (v_sets is not null and v_sets not between 1 and 30)
       or (v_phase is not null and v_phase not in ('warmup', 'technical', 'skill', 'tactical', 'game', 'cooldown')) then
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
      'stations', v_st, 'phase', v_phase, 'reps', v_reps, 'sets', v_sets, 'rest_min', v_rest,
      'notes', left(btrim(coalesce(b ->> 'notes', '')), 300));
  end loop;
  return v_out;
end $$;
revoke all on function public.studio_clean_blocks(jsonb) from public, anon, authenticated;

-- minutes of a block: stations = rounds × station + (rounds − 1) × transition; plus the rest after it
create or replace function public.studio_block_minutes(b jsonb)
returns int language sql immutable set search_path = '' as $$
  select case when b ->> 'kind' = 'stations'
              then (b ->> 'rounds')::int * (b ->> 'station_min')::int + greatest((b ->> 'rounds')::int - 1, 0) * (b ->> 'transition_min')::int
              else (b ->> 'duration_min')::int end
         + coalesce(nullif(b ->> 'rest_min', '')::int, 0)
$$;

create or replace function public.studio_plan(p_plan uuid)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object('id', p.id, 'team_id', p.business_id, 'title', p.title, 'goal', p.goal, 'notes', p.notes,
           'status', 'ready', 'updated_at', p.updated_at,
           'age_group', p.age_group, 'level', p.level, 'participants', p.participants, 'equipment', to_jsonb(p.equipment),
           'is_template', p.is_template, 'favorite', p.favorite,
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
           'assigned', (select count(*) from coaching_plan_assignments a where a.plan_id = p.id),
           'age_group', p.age_group, 'level', p.level, 'is_template', p.is_template, 'favorite', p.favorite)
         order by p.favorite desc, p.updated_at desc), '[]'::jsonb)
  from coaching_plans p
  where p.business_id = p_business and p.archived_at is null and studio_is_owner(p_business)
$$;

create or replace function public.studio_save_plan(p_id uuid, p_business uuid, p jsonb)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_business uuid; v_id uuid; v_blocks jsonb; v_eq text[];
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
  v_eq := coalesce(array(select left(btrim(x), 40) from jsonb_array_elements_text(coalesce(p -> 'equipment', '[]'::jsonb)) x
                         where btrim(x) <> '' limit 20), '{}');
  if p_id is null then
    insert into coaching_plans (business_id, title, goal, notes, blocks, age_group, level, participants, equipment, is_template, favorite)
    values (v_business, btrim(p ->> 'title'), left(btrim(coalesce(p ->> 'goal', '')), 200),
            left(btrim(coalesce(p ->> 'notes', '')), 1000), v_blocks,
            left(btrim(coalesce(p ->> 'age_group', '')), 20), nullif(p ->> 'level', '')::smallint,
            nullif(p ->> 'participants', '')::smallint, v_eq,
            coalesce((p ->> 'is_template')::boolean, false), coalesce((p ->> 'favorite')::boolean, false))
    returning id into v_id;
  else
    update coaching_plans set title = btrim(p ->> 'title'), goal = left(btrim(coalesce(p ->> 'goal', '')), 200),
           notes = left(btrim(coalesce(p ->> 'notes', '')), 1000), blocks = v_blocks,
           age_group = case when p ? 'age_group' then left(btrim(coalesce(p ->> 'age_group', '')), 20) else age_group end,
           level = case when p ? 'level' then nullif(p ->> 'level', '')::smallint else level end,
           participants = case when p ? 'participants' then nullif(p ->> 'participants', '')::smallint else participants end,
           equipment = case when p ? 'equipment' then v_eq else equipment end,
           is_template = coalesce((p ->> 'is_template')::boolean, is_template),
           favorite = coalesce((p ->> 'favorite')::boolean, favorite),
           updated_at = now()
    where id = p_id;
    v_id := p_id;
  end if;
  return v_id;
end $$;

-- a copy of a plan (also "use this template"): never touches the source or its sessions
create or replace function public.studio_duplicate_plan(p_id uuid, p_title text default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare v coaching_plans; v_id uuid;
begin
  select * into v from coaching_plans where id = p_id and archived_at is null;
  if not found or not studio_is_owner(v.business_id) then raise exception 'not authorized' using errcode = '42501'; end if;
  insert into coaching_plans (business_id, title, goal, notes, blocks, age_group, level, participants, equipment, is_template, favorite)
  values (v.business_id, left(coalesce(nullif(btrim(p_title), ''), v.title || ' (עותק)'), 80), v.goal, v.notes, v.blocks,
          v.age_group, v.level, v.participants, v.equipment, false, false)
  returning id into v_id;
  return v_id;
end $$;

-- 2. run mode: done blocks + notes after the session --------------------------------------------------
alter table public.coaching_plan_assignments
  add column if not exists done_blocks int[] not null default '{}',
  add column if not exists run_notes text not null default '',
  add column if not exists run_updated_at timestamptz;
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'coaching_plan_assignments_run_check') then
    alter table public.coaching_plan_assignments add constraint coaching_plan_assignments_run_check
      check (char_length(run_notes) <= 2000 and coalesce(cardinality(done_blocks), 0) <= 30);
  end if;
end $$;

create or replace function public.studio_run_state(p_session uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('done_blocks', to_jsonb(a.done_blocks), 'run_notes', a.run_notes, 'run_updated_at', a.run_updated_at)
  from public.coaching_plan_assignments a where a.session_id = p_session and public.studio_runs_session(p_session)
$$;

create or replace function public.studio_run_mark(p_session uuid, p_block int, p_done boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.studio_runs_session(p_session) then raise exception 'not authorized' using errcode = '42501'; end if;
  if p_block is null or p_block not between 0 and 29 then raise exception 'bad block' using errcode = '22023'; end if;
  update public.coaching_plan_assignments set
    done_blocks = case when p_done then array(select distinct x from unnest(done_blocks || p_block) x order by x)
                       else array_remove(done_blocks, p_block) end,
    run_updated_at = now()
  where session_id = p_session;
  if not found then raise exception 'no plan on this session' using errcode = 'P0002'; end if;
end $$;

create or replace function public.studio_run_notes(p_session uuid, p_notes text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.studio_runs_session(p_session) then raise exception 'not authorized' using errcode = '42501'; end if;
  update public.coaching_plan_assignments set run_notes = left(btrim(coalesce(p_notes, '')), 2000), run_updated_at = now()
  where session_id = p_session;
  if not found then raise exception 'no plan on this session' using errcode = 'P0002'; end if;
end $$;

-- 3. programs ------------------------------------------------------------------------------------------
create table if not exists public.coaching_programs (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.coaching_businesses (id) on delete restrict,
  player_id uuid,
  group_id uuid references public.coaching_groups (id) on delete set null,
  title text not null check (char_length(title) between 2 and 80),
  goal text not null default '' check (char_length(goal) <= 300),
  start_on date not null,
  end_on date not null,
  sessions_per_week smallint not null default 1 check (sessions_per_week between 1 and 14),
  plan_ids uuid[] not null default '{}',
  home_exercise_ids uuid[] not null default '{}',
  goals text not null default '' check (char_length(goals) <= 1000),
  baseline text not null default '' check (char_length(baseline) <= 1000),
  progress jsonb not null default '[]'::jsonb check (jsonb_typeof(progress) = 'array' and pg_column_size(progress) <= 65536),
  final_evaluation text not null default '' check (char_length(final_evaluation) <= 2000),
  status text not null default 'active' check (status in ('active', 'done', 'archived')),
  created_by uuid references auth.users (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (end_on >= start_on and end_on <= start_on + 400),
  check (coalesce(cardinality(plan_ids), 0) <= 30 and coalesce(cardinality(home_exercise_ids), 0) <= 30),
  foreign key (business_id, player_id) references public.coaching_player_links (business_id, player_id) on delete restrict
);
create index if not exists coaching_programs_business on public.coaching_programs (business_id, status, start_on desc);
create index if not exists coaching_programs_player on public.coaching_programs (business_id, player_id) where player_id is not null;
alter table public.coaching_programs enable row level security;
revoke all on public.coaching_programs from anon, authenticated;
grant select on public.coaching_programs to authenticated;
drop policy if exists owner_read on public.coaching_programs;
create policy owner_read on public.coaching_programs for select to authenticated
  using (exists (select 1 from public.coaching_businesses b where b.id = coaching_programs.business_id and b.owner_id = auth.uid()));

-- weeks are derived: ceil((end - start + 1) / 7)
create or replace function public.studio_save_program(p_id uuid, p_business uuid, p jsonb)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_business uuid; v_id uuid; v_player uuid; v_group uuid; v_plans uuid[]; v_home uuid[]; v_start date; v_end date;
begin
  if p_id is not null then
    select business_id into v_business from coaching_programs where id = p_id;
    if not found then raise exception 'program not found' using errcode = 'P0002'; end if;
  else
    v_business := p_business;
  end if;
  if auth.uid() is null or v_business is null or not studio_is_owner(v_business) then
    raise exception 'not authorized' using errcode = '42501';
  end if;
  v_player := nullif(p ->> 'player_id', '')::uuid;
  v_group := nullif(p ->> 'group_id', '')::uuid;
  if v_player is not null and not coaching_link_active(v_business, v_player) then raise exception 'not authorized' using errcode = '42501'; end if;
  if v_group is not null and not exists (select 1 from coaching_groups g where g.id = v_group and g.business_id = v_business) then
    raise exception 'not authorized' using errcode = '42501';
  end if;
  v_plans := coalesce(array(select x::uuid from jsonb_array_elements_text(coalesce(p -> 'plan_ids', '[]'::jsonb)) x), '{}');
  if exists (select 1 from unnest(v_plans) x where not exists (select 1 from coaching_plans c where c.id = x and c.business_id = v_business)) then
    raise exception 'plan not found' using errcode = 'P0002';
  end if;
  v_home := coalesce(array(select x::uuid from jsonb_array_elements_text(coalesce(p -> 'home_exercise_ids', '[]'::jsonb)) x), '{}');
  if exists (select 1 from unnest(v_home) x where not exists (select 1 from exercises e where e.id = x and e.home_practice
              and e.status <> 'archived' and can_read_exercise(e.scope, e.owner_id, e.club_id))) then
    raise exception 'exercise not found' using errcode = 'P0002';
  end if;
  v_start := coalesce((p ->> 'start_on')::date, current_date);
  v_end := coalesce((p ->> 'end_on')::date, v_start + 27);
  if p_id is null then
    insert into coaching_programs (business_id, player_id, group_id, title, goal, start_on, end_on, sessions_per_week,
                                   plan_ids, home_exercise_ids, goals, baseline, final_evaluation, status)
    values (v_business, v_player, v_group, btrim(p ->> 'title'), left(btrim(coalesce(p ->> 'goal', '')), 300), v_start, v_end,
            coalesce((p ->> 'sessions_per_week')::smallint, 1), v_plans, v_home,
            left(btrim(coalesce(p ->> 'goals', '')), 1000), left(btrim(coalesce(p ->> 'baseline', '')), 1000),
            left(btrim(coalesce(p ->> 'final_evaluation', '')), 2000), coalesce(p ->> 'status', 'active'))
    returning id into v_id;
  else
    update coaching_programs set player_id = v_player, group_id = v_group, title = btrim(p ->> 'title'),
      goal = left(btrim(coalesce(p ->> 'goal', '')), 300), start_on = v_start, end_on = v_end,
      sessions_per_week = coalesce((p ->> 'sessions_per_week')::smallint, sessions_per_week),
      plan_ids = v_plans, home_exercise_ids = v_home,
      goals = left(btrim(coalesce(p ->> 'goals', '')), 1000), baseline = left(btrim(coalesce(p ->> 'baseline', '')), 1000),
      final_evaluation = left(btrim(coalesce(p ->> 'final_evaluation', '')), 2000),
      status = coalesce(p ->> 'status', status), updated_at = now()
    where id = p_id;
    v_id := p_id;
  end if;
  return v_id;
end $$;

-- a dated progress note on a program (kept as a list, newest last)
create or replace function public.studio_program_progress(p_id uuid, p_text text)
returns void language plpgsql security definer set search_path = public as $$
declare v_business uuid;
begin
  select business_id into v_business from coaching_programs where id = p_id;
  if v_business is null or not studio_is_owner(v_business) then raise exception 'not authorized' using errcode = '42501'; end if;
  if btrim(coalesce(p_text, '')) = '' then raise exception 'empty note' using errcode = '22023'; end if;
  update coaching_programs set progress = progress || jsonb_build_object('on', current_date, 'text', left(btrim(p_text), 500)),
    updated_at = now()
  where id = p_id and jsonb_array_length(progress) < 200;
  if not found then raise exception 'too many notes' using errcode = '22023'; end if;
end $$;

-- 4. home practice -------------------------------------------------------------------------------------
alter table public.coaching_home_tasks
  add column if not exists exercise_id uuid references public.exercises (id) on delete set null,
  add column if not exists program_id uuid references public.coaching_programs (id) on delete set null,
  add column if not exists follow_up_of uuid references public.coaching_home_tasks (id) on delete set null,
  add column if not exists duration_min smallint,
  add column if not exists equipment text not null default '',
  add column if not exists safety_notes text not null default '',
  add column if not exists coach_notes text not null default '',
  add column if not exists steps text[] not null default '{}',
  add column if not exists sport text,
  add column if not exists pitch_preset text,
  add column if not exists area_w_m smallint,
  add column if not exists area_l_m smallint,
  add column if not exists diagram jsonb;
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'coaching_home_tasks_card_check') then
    alter table public.coaching_home_tasks add constraint coaching_home_tasks_card_check check (
      (duration_min is null or duration_min between 1 and 180) and char_length(equipment) <= 300
      and char_length(safety_notes) <= 500 and char_length(coach_notes) <= 500 and coalesce(cardinality(steps), 0) <= 12
      and (diagram is null or (jsonb_typeof(diagram) = 'object' and pg_column_size(diagram) <= 65536)));
  end if;
end $$;

-- A task from the library: only an exercise marked safe for home, readable by the coach. Its card is
-- copied onto the task (the family cannot read the library). The program must be the same business's.
create or replace function public.studio_home_task_from_exercise_trg()
returns trigger language plpgsql security definer set search_path = public as $$
declare e exercises;
begin
  if new.program_id is not null and not exists (select 1 from coaching_programs g where g.id = new.program_id and g.business_id = new.business_id) then
    raise exception 'not authorized' using errcode = '42501';
  end if;
  if new.follow_up_of is not null and not exists (select 1 from coaching_home_tasks t where t.id = new.follow_up_of
       and t.business_id = new.business_id and t.player_id = new.player_id) then
    raise exception 'not authorized' using errcode = '42501';
  end if;
  if new.exercise_id is null then return new; end if;
  select * into e from exercises where id = new.exercise_id and status <> 'archived';
  if not found or not can_read_exercise(e.scope, e.owner_id, e.club_id) then raise exception 'exercise not found' using errcode = 'P0002'; end if;
  if not e.home_practice then raise exception 'exercise is not marked safe for home practice' using errcode = '22023'; end if;
  new.title := coalesce(nullif(btrim(new.title), ''), e.title);
  if btrim(coalesce(new.instructions, '')) = '' then new.instructions := left(concat_ws(E'\n', nullif(e.objective, ''), nullif(e.setup, '')), 3000); end if;
  new.steps := e.steps;
  new.duration_min := coalesce(new.duration_min, e.duration_min);
  if new.equipment = '' then new.equipment := left(array_to_string(e.equipment, ', '), 300); end if;
  if new.safety_notes = '' then new.safety_notes := left(e.safety_notes, 500); end if;
  if new.repetitions = '' and e.repetitions is not null then
    new.repetitions := e.repetitions::text || ' חזרות' || case when e.sets is not null then ' × ' || e.sets::text || ' סטים' else '' end;
  end if;
  new.sport := e.sport; new.pitch_preset := e.pitch_preset; new.area_w_m := e.area_w_m; new.area_l_m := e.area_l_m; new.diagram := e.diagram;
  return new;
end $$;
drop trigger if exists studio_home_task_exercise on public.coaching_home_tasks;
create trigger studio_home_task_exercise before insert on public.coaching_home_tasks
  for each row execute function public.studio_home_task_from_exercise_trg();

alter table public.coaching_home_completions
  add column if not exists comment text not null default '',
  add column if not exists video_url text,
  add column if not exists coach_feedback text not null default '',
  add column if not exists feedback_at timestamptz;
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'coaching_home_completions_report_check') then
    alter table public.coaching_home_completions add constraint coaching_home_completions_report_check check (
      char_length(comment) <= 500 and char_length(coach_feedback) <= 500
      and (video_url is null or (char_length(video_url) <= 300
           and video_url ~ '^https://(www\.|m\.)?(youtube\.com|youtu\.be|vimeo\.com|drive\.google\.com|photos\.app\.goo\.gl)/[^[:space:]<>"]+$')));
  end if;
end $$;

-- direct inserts (the old "done" button) may set only the task: comment/video go through studio_home_report,
-- feedback only through studio_home_feedback, and completed_by always comes from the default auth.uid()
revoke insert on public.coaching_home_completions from authenticated;
grant insert (task_id) on public.coaching_home_completions to authenticated;

-- the family: done + comment + an optional video link (a link to their own private video; no upload)
create or replace function public.studio_home_report(p_task uuid, p_comment text, p_video text)
returns void language plpgsql security definer set search_path = public as $$
declare t coaching_home_tasks; v_first text;
begin
  select * into t from coaching_home_tasks where id = p_task;
  if not found or not is_player_parent_or_self(t.player_id) then raise exception 'not authorized' using errcode = '42501'; end if;
  insert into coaching_home_completions (task_id, completed_by, comment, video_url)
  values (p_task, auth.uid(), left(btrim(coalesce(p_comment, '')), 500), nullif(btrim(coalesce(p_video, '')), ''))
  on conflict (task_id) do update set comment = excluded.comment, video_url = excluded.video_url;
  select first_name into v_first from players where id = t.player_id;
  perform notify_users((select array_agg(b.owner_id) from coaching_businesses b where b.id = t.business_id), null, 'coaching_message',
    'תרגול בית בוצע · ' || coalesce(v_first, ''), t.title || case when btrim(coalesce(p_comment, '')) <> '' then ' · ' || left(btrim(p_comment), 120) else '' end,
    '#studio/coach/trainees/' || t.player_id, t.id, null);
end $$;

-- the coach: feedback on a done task (shown to the family)
create or replace function public.studio_home_feedback(p_task uuid, p_text text)
returns void language plpgsql security definer set search_path = public as $$
declare t coaching_home_tasks; v_first text;
begin
  select * into t from coaching_home_tasks where id = p_task;
  if not found or not studio_is_owner(t.business_id) or not coaching_link_active(t.business_id, t.player_id) then
    raise exception 'not authorized' using errcode = '42501';
  end if;
  update coaching_home_completions set coach_feedback = left(btrim(coalesce(p_text, '')), 500), feedback_at = now() where task_id = p_task;
  if not found then raise exception 'task not done yet' using errcode = 'P0002'; end if;
  select first_name into v_first from players where id = t.player_id;
  perform notify_users(studio_family_of(array[t.player_id]), null, 'coaching_message', 'משוב על תרגול בית ל' || coalesce(v_first, ''),
    left(btrim(coalesce(p_text, '')), 200), '#studio/family/home', t.id, null);
end $$;

revoke all on function public.studio_duplicate_plan(uuid, text), public.studio_run_state(uuid), public.studio_run_mark(uuid, int, boolean),
  public.studio_run_notes(uuid, text), public.studio_save_program(uuid, uuid, jsonb), public.studio_program_progress(uuid, text),
  public.studio_home_report(uuid, text, text), public.studio_home_feedback(uuid, text), public.studio_home_task_from_exercise_trg(),
  public.studio_plan(uuid), public.studio_plans(uuid), public.studio_save_plan(uuid, uuid, jsonb), public.studio_block_minutes(jsonb)
  from public, anon, authenticated;
grant execute on function public.studio_duplicate_plan(uuid, text), public.studio_run_state(uuid), public.studio_run_mark(uuid, int, boolean),
  public.studio_run_notes(uuid, text), public.studio_save_program(uuid, uuid, jsonb), public.studio_program_progress(uuid, text),
  public.studio_home_report(uuid, text, text), public.studio_home_feedback(uuid, text),
  public.studio_plan(uuid), public.studio_plans(uuid), public.studio_save_plan(uuid, uuid, jsonb) to authenticated;

notify pgrst, 'reload schema';
commit;
