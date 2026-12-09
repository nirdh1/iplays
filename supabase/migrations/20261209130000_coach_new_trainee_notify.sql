-- User 2026-12-09: when a player or parent joins a coach (invite link, personal claim link), the coach
-- gets nothing. Now: a bell notification (and push, where on) to the business owner.
-- Additive: one function, one trigger. No existing row is changed. Fires only when the row is added by
-- someone other than the owner (the coach adding a trainee himself is not news to him).
begin;

create or replace function public.studio_new_trainee_to_coach_trg()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_owner uuid; v_name text; v_first text; v_self boolean;
begin
  if auth.uid() is null then return new; end if;
  select owner_id, name into v_owner, v_name from public.coaching_businesses where id = new.business_id;
  if v_owner is null or auth.uid() = v_owner then return new; end if;
  select first_name into v_first from public.players where id = new.player_id;
  v_self := exists (select 1 from public.player_guardians g
                     where g.player_id = new.player_id and g.user_id = auth.uid() and g.relation = 'self');
  perform public.notify_users(array[v_owner], null, 'coaching_session_changed',
    coalesce(v_first, 'מתאמן חדש') || ' הצטרף/ה למתאמנים שלך',
    case when v_self then 'הצטרף/ה דרך הקישור שלך' else 'הורה צירף/ה דרך הקישור שלך' end,
    '#studio/coach/trainees/' || new.player_id, new.player_id, null);
  return new;
end $$;
revoke all on function public.studio_new_trainee_to_coach_trg() from public, anon, authenticated;

drop trigger if exists studio_new_trainee_to_coach on public.coaching_player_links;
create trigger studio_new_trainee_to_coach after insert on public.coaching_player_links
  for each row execute function public.studio_new_trainee_to_coach_trg();

commit;
notify pgrst, 'reload schema';
