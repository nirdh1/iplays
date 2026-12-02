-- iPlays Studio — platform admin opens one coach's business card (#studio/admin/coach/<id>).
--
-- Run after 20261203090000_studio_admin_overview.sql.
-- Rollback: supabase/rollback/20261203100000_studio_admin_business.down.sql
-- Additive only: one new read-only function. No tables, no row changes.
--
-- Every coach still sees only his own business (RLS on coaching_businesses is owner-only).
-- studio_admin_business(p_business) is for platform admins only (is_platform_admin()):
-- details, trainees and sessions, read-only. It never returns that coach's money.

begin;

create or replace function public.studio_admin_business(p_business uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v_out jsonb;
  v_from timestamptz := now() - interval '30 days';
begin
  if not is_platform_admin() then
    raise exception 'not authorized';
  end if;
  select jsonb_build_object(
    'business_id', b.id,
    'business', b.name,
    'sport', b.sport,
    'phone', b.phone,
    'bio', b.bio,
    'default_price', b.default_price,
    'default_venue', b.default_venue,
    'default_minutes', b.default_minutes,
    'created_at', b.created_at,
    'owner', coalesce(nullif(p.full_name, ''), ''),
    'email', u.email,
    'last_seen', (select last_seen_at from user_presence pr where pr.user_id = b.owner_id),
    'stats', jsonb_build_object(
      'trainees', (select count(*) from coaching_player_links l where l.business_id = b.id and l.status = 'active'),
      'ended', (select count(*) from coaching_player_links l where l.business_id = b.id and l.status = 'ended'),
      'held_30d', (select count(*) from coaching_sessions s where s.business_id = b.id and s.status = 'scheduled' and s.starts_at < now() and s.starts_at >= v_from),
      'upcoming_7d', (select count(*) from coaching_sessions s where s.business_id = b.id and s.status = 'scheduled' and s.starts_at >= now() and s.starts_at < now() + interval '7 days'),
      'cancelled_30d', (select count(*) from coaching_sessions s where s.business_id = b.id and s.status = 'cancelled' and s.starts_at >= v_from),
      'present_30d', (select count(*) from coaching_bookings k join coaching_sessions s on s.id = k.session_id
                      where k.business_id = b.id and k.status = 'booked' and k.attendance in ('present', 'late') and s.starts_at < now() and s.starts_at >= v_from),
      'marked_30d', (select count(*) from coaching_bookings k join coaching_sessions s on s.id = k.session_id
                      where k.business_id = b.id and k.status = 'booked' and k.attendance <> 'pending' and s.starts_at < now() and s.starts_at >= v_from)
    ),
    'trainees', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'player_id', pl.id, 'name', trim(pl.first_name || ' ' || coalesce(pl.last_name, '')), 'birth_year', pl.birth_year,
        'joined_at', l.created_at,
        'has_family', exists (select 1 from player_guardians g where g.player_id = pl.id and g.relation in ('parent', 'family')),
        'has_own_account', exists (select 1 from player_guardians g where g.player_id = pl.id and g.relation = 'self')
      ) order by pl.first_name), '[]'::jsonb)
      from coaching_player_links l join players pl on pl.id = l.player_id
      where l.business_id = b.id and l.status = 'active'
    ),
    'sessions', (
      select coalesce(jsonb_agg(x order by x->>'starts_at' desc), '[]'::jsonb) from (
        select jsonb_build_object(
          'id', s.id, 'title', s.title, 'starts_at', s.starts_at, 'venue', s.venue, 'capacity', s.capacity, 'status', s.status,
          'booked', (select count(*) from coaching_bookings k where k.session_id = s.id and k.status = 'booked')
        ) as x
        from coaching_sessions s
        where s.business_id = b.id and s.starts_at >= v_from and s.starts_at < now() + interval '14 days'
        order by s.starts_at desc
        limit 40
      ) q
    )
  ) into v_out
  from coaching_businesses b
  join auth.users u on u.id = b.owner_id
  left join profiles p on p.id = b.owner_id
  where b.id = p_business;
  return v_out;
end $$;

revoke all on function public.studio_admin_business(uuid) from public, anon;
grant execute on function public.studio_admin_business(uuid) to authenticated;

commit;
notify pgrst, 'reload schema';
