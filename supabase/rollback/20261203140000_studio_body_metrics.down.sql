-- Rollback for 20261203140000_studio_body_metrics.sql.
-- Back to parent-only measurements (as in 20261102500000_body_goals_nutrition.sql) and removes
-- the studio functions. Measurements the player added stay (they belong to the child); the
-- share_body column stays (harmless, default off).
begin;
drop function if exists public.studio_trainee_body(uuid, uuid);
drop function if exists public.studio_set_share_body(uuid, uuid, boolean);
drop function if exists public.studio_remove_body(uuid);
drop function if exists public.studio_body_metrics(uuid);

drop policy if exists player_measurements_read on public.player_measurements;
create policy player_measurements_read on public.player_measurements for select to authenticated
  using (deleted_at is null and public.can_see_child_private(player_id));

create or replace function public.add_body_measurement(
  p_player uuid, p_on date, p_values jsonb, p_custom jsonb default '[]'::jsonb, p_note text default ''
)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_id uuid;
  v jsonb := coalesce(p_values, '{}'::jsonb);
begin
  if not can_see_child_private(p_player) then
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
notify pgrst, 'reload schema';
commit;
