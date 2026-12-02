-- iplays studio — body metrics the player fills in (weight, height, arm, chest, thigh).
--
-- Run after 20261203130000_studio_coach_updates.sql.
-- Rollback: supabase/rollback/20261203140000_studio_body_metrics.down.sql
-- Additive: one column with a default (off), one policy and one function widened from the
-- child's parent to the parent OR the player themselves (relation 'self'), new functions.
-- No row is changed or deleted.
--
-- Who sees what (user decision 2026-12-02):
--   * the player (relation 'self') and the child's parent read and add measurements;
--   * a private coach sees them ONLY while the family shares them with that coach
--     (coaching_player_links.share_body, per coach and child, default off), and only
--     height, weight and the three girths with their dates (no note, no extra measures);
--   * nobody else: no team staff, no club, no platform admin (unchanged).
-- The child's goals and nutrition stay parent-only (can_see_child_private() is untouched).

begin;

-- 1. the family's consent, per coach and child ------------------------------------------------
alter table public.coaching_player_links add column if not exists share_body boolean not null default false;

-- 2. the player may read and add their own measurements ---------------------------------------
drop policy if exists player_measurements_read on public.player_measurements;
create policy player_measurements_read on public.player_measurements for select to authenticated
  using (deleted_at is null and public.is_player_owner(player_id));

create or replace function public.add_body_measurement(
  p_player uuid, p_on date, p_values jsonb, p_custom jsonb default '[]'::jsonb, p_note text default ''
)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_id uuid;
  v jsonb := coalesce(p_values, '{}'::jsonb);
begin
  if auth.uid() is null or not is_player_owner(p_player) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  if p_on is null or p_on > current_date then
    raise exception 'date in the future' using errcode = '22023';
  end if;
  insert into player_measurements (player_id, measured_on, height_cm, weight_kg, waist_cm, thigh_cm, chest_cm, arm_cm, calf_cm, custom, note)
  values (p_player, p_on,
          nullif(v ->> 'height_cm', '')::numeric, nullif(v ->> 'weight_kg', '')::numeric,
          nullif(v ->> 'waist_cm', '')::numeric, nullif(v ->> 'thigh_cm', '')::numeric,
          nullif(v ->> 'chest_cm', '')::numeric, nullif(v ->> 'arm_cm', '')::numeric,
          nullif(v ->> 'calf_cm', '')::numeric,
          clean_custom_measures(p_custom), left(coalesce(p_note, ''), 200))
  returning id into v_id;
  return v_id;
end;
$$;

-- 3. studio: the family's view ----------------------------------------------------------------
-- The measurements (oldest first) and, per private coach, whether they are shared. null for
-- anyone but the player or the child's parent.
create or replace function public.studio_body_metrics(p_player uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select case when auth.uid() is null or not public.is_player_owner(p_player) then null else jsonb_build_object(
    'measurements', coalesce((
      select jsonb_agg(jsonb_build_object('id', x.id, 'date', x.measured_on,
               'height_cm', x.height_cm, 'weight_kg', x.weight_kg, 'arm_cm', x.arm_cm,
               'chest_cm', x.chest_cm, 'thigh_cm', x.thigh_cm, 'note', x.note,
               'mine', x.created_by = auth.uid())
             order by x.measured_on, x.created_at)
      from public.player_measurements x where x.player_id = p_player and x.deleted_at is null), '[]'::jsonb),
    'coaches', coalesce((
      select jsonb_agg(jsonb_build_object('business_id', b.id, 'business_name', b.name, 'share_body', l.share_body)
             order by b.name)
      from public.coaching_player_links l
      join public.coaching_businesses b on b.id = l.business_id
      where l.player_id = p_player and l.status = 'active'), '[]'::jsonb)) end
$$;

-- Soft-remove a mistaken measurement (the player or the child's parent).
create or replace function public.studio_remove_body(p_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_player uuid;
begin
  select player_id into v_player from public.player_measurements where id = p_id and deleted_at is null;
  if v_player is null then raise exception 'not found' using errcode = 'P0002'; end if;
  if auth.uid() is null or not public.is_player_owner(v_player) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  update public.player_measurements set deleted_at = now(), deleted_by = auth.uid() where id = p_id;
end $$;

create or replace function public.studio_set_share_body(p_business uuid, p_player uuid, p_on boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null or not public.is_player_owner(p_player) or not public.coaching_link_active(p_business, p_player) then
    raise exception 'not authorized' using errcode = '42501';
  end if;
  update public.coaching_player_links set share_body = coalesce(p_on, false)
  where business_id = p_business and player_id = p_player;
end $$;

-- 4. studio: the coach's view (only while shared) ---------------------------------------------
-- null when the family does not share (the coach screen then says so); otherwise the five
-- values with dates, oldest first. No note, no waist / calf, no extra measures.
create or replace function public.studio_trainee_body(p_business uuid, p_player uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select case when exists (
      select 1 from public.coaching_player_links l
      join public.coaching_businesses b on b.id = l.business_id
      where l.business_id = p_business and l.player_id = p_player and l.status = 'active'
        and l.share_body and b.owner_id = auth.uid())
    then coalesce((
      select jsonb_agg(jsonb_build_object('id', x.id, 'date', x.measured_on,
               'height_cm', x.height_cm, 'weight_kg', x.weight_kg, 'arm_cm', x.arm_cm,
               'chest_cm', x.chest_cm, 'thigh_cm', x.thigh_cm)
             order by x.measured_on, x.created_at)
      from public.player_measurements x
      where x.player_id = p_player and x.deleted_at is null
        and num_nonnulls(x.height_cm, x.weight_kg, x.arm_cm, x.chest_cm, x.thigh_cm) > 0), '[]'::jsonb)
    else null end
$$;

revoke all on function public.studio_body_metrics(uuid), public.studio_remove_body(uuid),
  public.studio_set_share_body(uuid, uuid, boolean), public.studio_trainee_body(uuid, uuid) from public, anon, authenticated;
grant execute on function public.studio_body_metrics(uuid), public.studio_remove_body(uuid),
  public.studio_set_share_body(uuid, uuid, boolean), public.studio_trainee_body(uuid, uuid) to authenticated;

notify pgrst, 'reload schema';
commit;
