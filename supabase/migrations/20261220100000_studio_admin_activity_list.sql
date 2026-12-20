-- iPlays Studio — platform admin: who is behind each "פעילות" tile (#studio/admin/activity/<kind>/<days>).
--
-- Run after 20261203090000_studio_admin_overview.sql.
-- Rollback: supabase/rollback/20261220100000_studio_admin_activity_list.down.sql
-- Additive only: one new read-only function. No tables, no row changes.
--
-- studio_admin_activity_list(p_kind, p_days) returns the people counted in one tile of
-- studio_admin_overview(), using the same definitions, for platform admins only.
-- Kinds: online (seen in the last 5 minutes), today, week (7 days), month (30 days),
--        coaches_week (coaches active in 7 days), teaching (coaches with a held session in the period).
-- No money: each coach's books stay his own.

begin;

create or replace function public.studio_admin_activity_list(p_kind text, p_days int default 30)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v_today date := il_today();
  v_from date := il_today() - (greatest(7, least(coalesce(p_days, 30), 120)) - 1);
  v_since date;
  v_out jsonb;
begin
  if not is_platform_admin() then
    raise exception 'not authorized';
  end if;
  if p_kind not in ('online', 'today', 'week', 'month', 'coaches_week', 'teaching') then
    raise exception 'unknown kind';
  end if;

  if p_kind in ('online', 'today', 'week', 'month') then
    -- first day counted (day > v_since), as in studio_admin_overview
    v_since := case p_kind when 'today' then v_today - 1 when 'week' then v_today - 7 when 'month' then v_today - 30 else v_today - 1 end;
    with ids as (
      select pr.user_id from user_presence pr
      where p_kind = 'online' and pr.last_seen_at > now() - interval '5 minutes'
      union
      select distinct a.user_id from user_activity_days a
      where p_kind <> 'online' and a.day > v_since
    ),
    rows as (
      select jsonb_build_object(
        'id', u.id,
        'name', coalesce(nullif(p.full_name, ''), ''),
        'email', u.email,
        'created_at', u.created_at,
        'last_seen', pr.last_seen_at,
        'active_days', (select count(*) from user_activity_days a where a.user_id = u.id and a.day > v_since),
        'is_coach', exists (select 1 from coaching_businesses b where b.owner_id = u.id),
        'kids', (select count(*) from player_guardians g where g.user_id = u.id and g.relation in ('parent', 'family')),
        'is_player', exists (select 1 from player_guardians g where g.user_id = u.id and g.relation = 'self')
      ) as r, pr.last_seen_at as seen
      from ids join auth.users u on u.id = ids.user_id
      left join profiles p on p.id = u.id
      left join user_presence pr on pr.user_id = u.id
    )
    select jsonb_build_object(
      'kind', p_kind, 'total', (select count(*) from rows),
      'users', coalesce((select jsonb_agg(r order by seen desc nulls last) from (select * from rows order by seen desc nulls last limit 300) x), '[]'::jsonb)
    ) into v_out;
  else
    with ids as (
      select b.id from coaching_businesses b
      where p_kind = 'coaches_week'
        and exists (select 1 from user_activity_days d where d.user_id = b.owner_id and d.day > v_today - 7)
      union
      select distinct s.business_id from coaching_sessions s
      where p_kind = 'teaching' and s.status = 'scheduled' and s.starts_at < now()
        and (s.starts_at at time zone 'Asia/Jerusalem')::date >= v_from
    ),
    rows as (
      select jsonb_build_object(
        'business_id', b.id,
        'business', b.name,
        'owner_id', b.owner_id,
        'owner', coalesce(nullif(p.full_name, ''), ''),
        'email', u.email,
        'last_seen', pr.last_seen_at,
        'active_days_7d', (select count(*) from user_activity_days a where a.user_id = b.owner_id and a.day > v_today - 7),
        'trainees', (select count(*) from coaching_player_links l where l.business_id = b.id and l.status = 'active'),
        'sessions_period', (select count(*) from coaching_sessions s where s.business_id = b.id and s.status = 'scheduled'
                              and s.starts_at < now() and (s.starts_at at time zone 'Asia/Jerusalem')::date >= v_from),
        'last_session', (select max(s.starts_at) from coaching_sessions s where s.business_id = b.id and s.status = 'scheduled' and s.starts_at < now())
      ) as r, pr.last_seen_at as seen
      from ids join coaching_businesses b on b.id = ids.id
      join auth.users u on u.id = b.owner_id
      left join profiles p on p.id = b.owner_id
      left join user_presence pr on pr.user_id = b.owner_id
    )
    select jsonb_build_object(
      'kind', p_kind, 'total', (select count(*) from rows),
      'coaches', coalesce((select jsonb_agg(r order by seen desc nulls last) from (select * from rows order by seen desc nulls last limit 300) x), '[]'::jsonb)
    ) into v_out;
  end if;
  return v_out;
end $$;

revoke all on function public.studio_admin_activity_list(text, int) from public, anon;
grant execute on function public.studio_admin_activity_list(text, int) to authenticated;

commit;
notify pgrst, 'reload schema';
