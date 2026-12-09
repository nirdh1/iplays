begin;
create or replace function public.studio_admin_user(p_user uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not is_platform_admin() then
    raise exception 'not authorized';
  end if;
  return (
    select jsonb_build_object(
      'id', u.id,
      'email', u.email,
      'name', coalesce(nullif(p.full_name, ''), ''),
      'phone', coalesce(p.phone, ''),
      'created_at', u.created_at,
      'confirmed', u.email_confirmed_at is not null,
      'last_sign_in', u.last_sign_in_at,
      'last_seen', (select last_seen_at from user_presence pr where pr.user_id = u.id),
      'has_password', coalesce((u.raw_user_meta_data ->> 'has_password')::boolean, false),
      'is_admin', exists (select 1 from platform_admins a where a.user_id = u.id),
      'businesses', (
        select coalesce(jsonb_agg(jsonb_build_object(
          'id', b.id, 'name', b.name, 'created_at', b.created_at,
          'trainees', (select count(*) from coaching_player_links l where l.business_id = b.id and l.status = 'active'),
          'staff', (select count(*) from coaching_staff s where s.business_id = b.id and s.status = 'active')
        ) order by b.created_at), '[]'::jsonb)
        from coaching_businesses b where b.owner_id = u.id
      ),
      'staff', (
        select coalesce(jsonb_agg(jsonb_build_object(
          'business_id', s.business_id, 'business', b.name, 'status', s.status,
          'joined_at', s.joined_at, 'removed_at', s.removed_at
        ) order by s.joined_at), '[]'::jsonb)
        from coaching_staff s join coaching_businesses b on b.id = s.business_id where s.user_id = u.id
      ),
      'clubs', (
        select coalesce(jsonb_agg(jsonb_build_object('club_id', c.id, 'club', c.name, 'role', cs.role) order by c.name), '[]'::jsonb)
        from club_staff cs join clubs c on c.id = cs.club_id where cs.user_id = u.id
      ),
      'family', (
        select coalesce(jsonb_agg(jsonb_build_object(
          'player_id', pl.id,
          'name', trim(pl.first_name || ' ' || coalesce(pl.last_name, '')),
          'birth_year', pl.birth_year,
          'relation', g.relation,
          'kinship', coalesce(g.kinship, ''),
          'since', g.created_at,
          -- the other accounts on the same player: removing the last parent leaves the child without one
          'other_parents', (select count(*) from player_guardians o where o.player_id = g.player_id and o.user_id <> g.user_id and o.relation = 'parent'),
          'other_family', (select count(*) from player_guardians o where o.player_id = g.player_id and o.user_id <> g.user_id),
          'coaches', (select coalesce(jsonb_agg(b.name order by b.name), '[]'::jsonb)
                        from coaching_player_links l join coaching_businesses b on b.id = l.business_id
                       where l.player_id = g.player_id and l.status = 'active')
        ) order by g.relation desc, pl.first_name), '[]'::jsonb)
        from player_guardians g join players pl on pl.id = g.player_id where g.user_id = u.id
      ),
      'log', (
        select coalesce(jsonb_agg(jsonb_build_object(
          'id', a.id, 'at', a.at, 'action', a.action,
          'by', coalesce((select email from auth.users x where x.id = a.actor_id), ''),
          'details', a.details,
          'undone', exists (select 1 from audit_log r where r.action in ('studio.admin_restore_family', 'studio.admin_restore_staff')
                                                   and r.details ->> 'audit_id' = a.id::text)
        ) order by a.at desc, a.id desc), '[]'::jsonb)
        from (
          select * from audit_log a
          where a.action like 'studio.admin_%' and a.entity = 'user' and a.entity_id = p_user
             or a.action = 'family.admin_remove' and a.details ->> 'user_id' = p_user::text
          order by a.at desc, a.id desc limit 30
        ) a
      )
    )
    from auth.users u left join profiles p on p.id = u.id
    where u.id = p_user
  );
end $$;

-- 3. remove one family link (and undo it) ------------------------------------------------------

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

drop function if exists public.studio_admin_update_business(uuid, text, text, text, text);
drop function if exists public.studio_admin_restore_business_edit(bigint);
drop function if exists public.studio_admin_close_business(uuid, text);
drop function if exists public.studio_admin_reopen_business(uuid);
-- reopen every closed business first, so no coach stays locked out without the columns
update public.coaching_businesses set closed_at = null where closed_at is not null;
alter table public.coaching_businesses drop column if exists closed_reason, drop column if exists closed_by, drop column if exists closed_at;
commit;
notify pgrst, 'reload schema';
