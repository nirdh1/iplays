-- Coach upgrade, stage 4: the exercise library per sport (football / basketball) for private coaches.
--
-- Extends the existing library (exercises, exercise_categories, exercise_topics from 20261106*) instead
-- of adding a second one:
--   1. exercises: sport, full exercise-card fields (objective, setup, steps, reps/sets/rest, mistakes,
--      safety, easier/harder, home practice), reviewed_at, coach_library (the 100 studio exercises).
--      Basketball court presets; adult ages allowed (age_to up to 99).
--   2. exercise_categories / exercise_topics: sport (null = both). Existing rows are football, except the
--      generic warm-up / technique / fitness categories and two topics. Basketball categories added.
--   3. exercise_favorites: a coach's own favourites, RLS owner-only.
--   4. save_exercise / copy_exercise know the new fields. The iPlays base library can be edited only by a
--      platform admin (before: never from the app); a coach still cannot touch system exercises.
--   5. set_exercise_review: admin-only professional review status.
--
-- Additive and backward compatible: no row is deleted, existing values keep their meaning,
-- checks are only widened. Rollback: supabase/rollback/20261208120000_coach_library_sports.down.sql
begin;

-- 1. exercises -----------------------------------------------------------------------------------
alter table public.exercises
  add column if not exists sport text not null default 'football',
  add column if not exists objective text not null default '',
  add column if not exists setup text not null default '',
  add column if not exists steps text[] not null default '{}',
  add column if not exists repetitions smallint,
  add column if not exists sets smallint,
  add column if not exists rest_seconds smallint,
  add column if not exists common_mistakes text not null default '',
  add column if not exists safety_notes text not null default '',
  add column if not exists easier_variation text not null default '',
  add column if not exists harder_variation text not null default '',
  add column if not exists home_practice boolean not null default false,
  add column if not exists reviewed_at timestamptz,
  add column if not exists coach_library boolean not null default false;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'exercises_sport_check') then
    alter table public.exercises add constraint exercises_sport_check check (sport in ('football', 'basketball'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'exercises_card_text_check') then
    alter table public.exercises add constraint exercises_card_text_check check (
      char_length(objective) <= 400 and char_length(setup) <= 800 and char_length(common_mistakes) <= 600
      and char_length(safety_notes) <= 500 and char_length(easier_variation) <= 400 and char_length(harder_variation) <= 400
      and coalesce(cardinality(steps), 0) <= 12
      and (repetitions is null or repetitions between 1 and 500)
      and (sets is null or sets between 1 and 30)
      and (rest_seconds is null or rest_seconds between 0 and 900));
  end if;
end $$;

-- basketball courts; adult ages
alter table public.exercises drop constraint if exists exercises_pitch_preset_check;
alter table public.exercises add constraint exercises_pitch_preset_check
  check (pitch_preset in ('11v11', '9v9', '7v7', 'half', 'third', 'court', 'halfcourt', 'custom'));
alter table public.exercises drop constraint if exists exercises_age_to_check;
alter table public.exercises add constraint exercises_age_to_check check (age_to between 5 and 99);
alter table public.exercises drop constraint if exists exercises_age_from_check;
alter table public.exercises add constraint exercises_age_from_check check (age_from between 5 and 99);

create index if not exists exercises_sport_idx on public.exercises (sport, scope) where status <> 'archived';

-- 2. categories and topics per sport ------------------------------------------------------------
alter table public.exercise_categories add column if not exists sport text check (sport in ('football', 'basketball'));
alter table public.exercise_topics add column if not exists sport text check (sport in ('football', 'basketball'));
update public.exercise_categories set sport = 'football'
  where sport is null and code in ('rondo', 'ssg', 'transition', 'defending', 'finishing', 'goalkeeping', 'set_pieces');
update public.exercise_topics set sport = 'football'
  where sport is null and code not in ('coordination', 'communication');

insert into public.exercise_categories (code, label, sort, sport) values
  ('fb_ball_control', 'שליטה בכדור', 21, 'football'),
  ('fb_passing', 'מסירות וקבלת כדור', 22, 'football'),
  ('fb_weak_foot', 'רגל חלשה', 23, 'football'),
  ('fb_attack', 'משחק התקפה', 24, 'football'),
  ('fb_speed', 'מהירות וקואורדינציה', 25, 'football'),
  ('bb_dribbling', 'כדרור ושליטה בכדור', 31, 'basketball'),
  ('bb_passing', 'מסירות', 32, 'basketball'),
  ('bb_shooting', 'קליעה לסל', 33, 'basketball'),
  ('bb_finishing', 'חדירות וסיומת', 34, 'basketball'),
  ('bb_weak_hand', 'יד חלשה', 35, 'basketball'),
  ('bb_attack', 'משחק התקפה', 36, 'basketball'),
  ('bb_defense', 'משחק הגנה', 37, 'basketball'),
  ('bb_speed', 'מהירות וקואורדינציה', 38, 'basketball')
on conflict (code) do nothing;

-- 3. favourites ----------------------------------------------------------------------------------
create table if not exists public.exercise_favorites (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  exercise_id uuid not null references public.exercises (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, exercise_id)
);
alter table public.exercise_favorites enable row level security;
revoke all on public.exercise_favorites from anon, authenticated;
grant select, insert, delete on public.exercise_favorites to authenticated;
drop policy if exists own_select on public.exercise_favorites;
create policy own_select on public.exercise_favorites for select to authenticated using (user_id = auth.uid());
drop policy if exists own_insert on public.exercise_favorites;
create policy own_insert on public.exercise_favorites for insert to authenticated with check (
  user_id = auth.uid()
  and exists (select 1 from public.exercises e where e.id = exercise_id and e.status <> 'archived'
              and public.can_read_exercise(e.scope, e.owner_id, e.club_id)));
drop policy if exists own_delete on public.exercise_favorites;
create policy own_delete on public.exercise_favorites for delete to authenticated using (user_id = auth.uid());

-- 4. write rights: base library = platform admin only -------------------------------------------
create or replace function public.can_write_exercise(p_scope text, p_owner uuid, p_club uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select case p_scope
    when 'club' then can_club(p_club, 'training', 3)
    when 'personal' then p_owner = auth.uid() and is_any_staff()
    when 'iplays' then is_platform_admin()
    else false end;
$$;

-- the sport a new personal exercise gets when the caller does not say: the coach's business sport
create or replace function public.my_coach_sport()
returns text language sql stable security definer set search_path = public as $$
  select coalesce((select b.sport from coaching_businesses b where b.owner_id = auth.uid() and b.sport in ('football', 'basketball')
                   order by b.created_at limit 1), 'football');
$$;

create or replace function public.save_exercise(p_id uuid, p_scope text, p_club uuid, p jsonb)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_row exercises;
  v_id uuid;
  v_eq text[];
  v_steps text[];
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  if p_id is not null then
    select * into v_row from exercises where id = p_id;
    if not found then raise exception 'exercise not found'; end if;
    if not can_write_exercise(v_row.scope, v_row.owner_id, v_row.club_id) then raise exception 'not allowed'; end if;
  else
    if p_scope not in ('club', 'personal', 'iplays') then raise exception 'not allowed'; end if;
    if not can_write_exercise(p_scope, case when p_scope = 'personal' then auth.uid() end, case when p_scope = 'club' then p_club end) then
      raise exception 'not allowed';
    end if;
  end if;
  v_eq := coalesce(array(select jsonb_array_elements_text(coalesce(p -> 'equipment', '[]'::jsonb))), '{}');
  v_steps := coalesce(array(select trim(x) from jsonb_array_elements_text(coalesce(p -> 'steps', '[]'::jsonb)) x where trim(x) <> ''), '{}');
  if p_id is null then
    insert into exercises (scope, owner_id, club_id, status, review_status, title, description, coaching_points, category, difficulty,
                           age_from, age_to, players_min, players_max, duration_min, pitch_preset, area_w_m, area_l_m,
                           equipment, diagram, copied_from, sport, objective, setup, steps, repetitions, sets, rest_seconds,
                           common_mistakes, safety_notes, easier_variation, harder_variation, home_practice, coach_library)
    values (p_scope, case when p_scope = 'personal' then auth.uid() end, case when p_scope = 'club' then p_club end,
            coalesce(p ->> 'status', 'active'), case when p_scope = 'iplays' then 'pending_review' else 'not_needed' end,
            trim(p ->> 'title'), coalesce(trim(p ->> 'description'), ''),
            coalesce(trim(p ->> 'coaching_points'), ''), p ->> 'category', coalesce((p ->> 'difficulty')::smallint, 2),
            coalesce((p ->> 'age_from')::smallint, 8), coalesce((p ->> 'age_to')::smallint, 18),
            coalesce((p ->> 'players_min')::smallint, 4), coalesce((p ->> 'players_max')::smallint, 16),
            coalesce((p ->> 'duration_min')::smallint, 15), coalesce(p ->> 'pitch_preset', 'half'),
            (p ->> 'area_w_m')::smallint, (p ->> 'area_l_m')::smallint, v_eq,
            coalesce(p -> 'diagram', '{"v":1,"elements":[],"lines":[]}'::jsonb), (p ->> 'copied_from')::uuid,
            coalesce(p ->> 'sport', my_coach_sport()), coalesce(trim(p ->> 'objective'), ''), coalesce(trim(p ->> 'setup'), ''),
            v_steps, (p ->> 'repetitions')::smallint, (p ->> 'sets')::smallint, (p ->> 'rest_seconds')::smallint,
            coalesce(trim(p ->> 'common_mistakes'), ''), coalesce(trim(p ->> 'safety_notes'), ''),
            coalesce(trim(p ->> 'easier_variation'), ''), coalesce(trim(p ->> 'harder_variation'), ''),
            coalesce((p ->> 'home_practice')::boolean, false),
            p_scope = 'iplays' and coalesce((p ->> 'coach_library')::boolean, false))
    returning id into v_id;
  else
    update exercises set
      status = coalesce(p ->> 'status', status),
      title = coalesce(trim(p ->> 'title'), title),
      description = coalesce(trim(p ->> 'description'), description),
      coaching_points = coalesce(trim(p ->> 'coaching_points'), coaching_points),
      category = coalesce(p ->> 'category', category),
      difficulty = coalesce((p ->> 'difficulty')::smallint, difficulty),
      age_from = coalesce((p ->> 'age_from')::smallint, age_from),
      age_to = coalesce((p ->> 'age_to')::smallint, age_to),
      players_min = coalesce((p ->> 'players_min')::smallint, players_min),
      players_max = coalesce((p ->> 'players_max')::smallint, players_max),
      duration_min = coalesce((p ->> 'duration_min')::smallint, duration_min),
      pitch_preset = coalesce(p ->> 'pitch_preset', pitch_preset),
      area_w_m = case when p ? 'area_w_m' then (p ->> 'area_w_m')::smallint else area_w_m end,
      area_l_m = case when p ? 'area_l_m' then (p ->> 'area_l_m')::smallint else area_l_m end,
      equipment = case when p ? 'equipment' then v_eq else equipment end,
      diagram = coalesce(p -> 'diagram', diagram),
      sport = coalesce(p ->> 'sport', sport),
      objective = coalesce(trim(p ->> 'objective'), objective),
      setup = coalesce(trim(p ->> 'setup'), setup),
      steps = case when p ? 'steps' then v_steps else steps end,
      repetitions = case when p ? 'repetitions' then (p ->> 'repetitions')::smallint else repetitions end,
      sets = case when p ? 'sets' then (p ->> 'sets')::smallint else sets end,
      rest_seconds = case when p ? 'rest_seconds' then (p ->> 'rest_seconds')::smallint else rest_seconds end,
      common_mistakes = coalesce(trim(p ->> 'common_mistakes'), common_mistakes),
      safety_notes = coalesce(trim(p ->> 'safety_notes'), safety_notes),
      easier_variation = coalesce(trim(p ->> 'easier_variation'), easier_variation),
      harder_variation = coalesce(trim(p ->> 'harder_variation'), harder_variation),
      home_practice = coalesce((p ->> 'home_practice')::boolean, home_practice),
      updated_at = now()
    where id = p_id
    returning id into v_id;
  end if;
  return v_id;
end $$;

-- Copy any exercise I can read into my library or my club's library. The copy is the coach's own:
-- review status 'not_needed', not part of the system library.
create or replace function public.copy_exercise(p_id uuid, p_scope text, p_club uuid default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare v exercises; v_id uuid;
begin
  select * into v from exercises where id = p_id and status <> 'archived';
  if not found or not can_read_exercise(v.scope, v.owner_id, v.club_id) then raise exception 'exercise not found'; end if;
  if p_scope not in ('club', 'personal')
     or not can_write_exercise(p_scope, case when p_scope = 'personal' then auth.uid() end, case when p_scope = 'club' then p_club end) then
    raise exception 'not allowed';
  end if;
  insert into exercises (scope, owner_id, club_id, status, title, description, coaching_points, category, difficulty,
                         age_from, age_to, players_min, players_max, duration_min, pitch_preset, area_w_m, area_l_m,
                         equipment, diagram, copied_from, sport, objective, setup, steps, repetitions, sets, rest_seconds,
                         common_mistakes, safety_notes, easier_variation, harder_variation, home_practice)
  values (p_scope, case when p_scope = 'personal' then auth.uid() end, case when p_scope = 'club' then p_club end,
          'active', left(v.title || ' (עותק)', 80), v.description, v.coaching_points, v.category, v.difficulty,
          v.age_from, v.age_to, v.players_min, v.players_max, v.duration_min, v.pitch_preset, v.area_w_m, v.area_l_m,
          v.equipment, v.diagram, v.id, v.sport, v.objective, v.setup, v.steps, v.repetitions, v.sets, v.rest_seconds,
          v.common_mistakes, v.safety_notes, v.easier_variation, v.harder_variation, v.home_practice)
  returning id into v_id;
  return v_id;
end $$;

-- 5. professional review of a system exercise: platform admin only --------------------------------
create or replace function public.set_exercise_review(p_id uuid, p_status text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not is_platform_admin() then raise exception 'not allowed'; end if;
  if p_status not in ('pending_review', 'approved') then raise exception 'bad status'; end if;
  update exercises set review_status = p_status,
    reviewed_at = case when p_status = 'approved' then now() else null end, updated_at = now()
  where id = p_id and scope = 'iplays';
  if not found then raise exception 'exercise not found'; end if;
end $$;

revoke all on function public.my_coach_sport(), public.set_exercise_review(uuid, text) from public, anon, authenticated;
grant execute on function public.my_coach_sport(), public.set_exercise_review(uuid, text) to authenticated;
revoke all on function public.save_exercise(uuid, text, uuid, jsonb), public.copy_exercise(uuid, text, uuid),
  public.can_write_exercise(text, uuid, uuid) from public, anon;
grant execute on function public.save_exercise(uuid, text, uuid, jsonb), public.copy_exercise(uuid, text, uuid),
  public.can_write_exercise(text, uuid, uuid) to authenticated;

notify pgrst, 'reload schema';
commit;
