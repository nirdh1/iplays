-- Rollback of 20261208120000_coach_library_sports.sql.
-- Run the seed rollback (20261208130000) first if the 100 exercises were loaded.
-- Restores the previous functions; new columns are kept unless you uncomment the drop block
-- (dropping them deletes the exercise-card text written since the upgrade).
begin;
drop function if exists public.set_exercise_review(uuid, text);
drop function if exists public.my_coach_sport();
drop table if exists public.exercise_favorites;
create or replace function public.can_write_exercise(p_scope text, p_owner uuid, p_club uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select case p_scope
    when 'club' then can_club(p_club, 'training', 3)
    when 'personal' then p_owner = auth.uid() and is_any_staff()
    else false end;
$$;
-- save_exercise / copy_exercise: re-run their definitions from 20261106200000_exercise_library.sql
-- (lines "create or replace function public.save_exercise" and "public.copy_exercise") after this file.
delete from public.exercise_categories c where (c.code like 'fb\_%' or c.code like 'bb\_%')
  and not exists (select 1 from public.exercises e where e.category = c.code);
-- alter table public.exercises drop column sport, drop column objective, drop column setup, drop column steps,
--   drop column repetitions, drop column sets, drop column rest_seconds, drop column common_mistakes,
--   drop column safety_notes, drop column easier_variation, drop column harder_variation,
--   drop column home_practice, drop column reviewed_at, drop column coach_library;
notify pgrst, 'reload schema';
commit;
