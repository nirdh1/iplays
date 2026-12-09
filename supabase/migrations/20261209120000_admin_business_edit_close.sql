-- iPlays Studio — the Super Admin edits a coach's business card and can close a business (user 2026-12-09:
-- "close the business, can be restored"). Nothing is deleted: the coach's data, trainees and history stay.
-- * coaching_businesses.closed_at / closed_by / closed_reason. A closed business: the coach app shows a "closed"
--   screen instead of the coach area, and its public page is unpublished (restored on reopen).
-- * studio_admin_update_business: name, phone, sport, bio; the old values go to audit_log, undo restores them.
-- * studio_admin_close_business / studio_admin_reopen_business, with a reason, in audit_log.
-- All platform-admin only. Rollback: supabase/rollback/20261209120000_admin_business_edit_close.down.sql
begin;

alter table public.coaching_businesses
  add column if not exists closed_at timestamptz,
  add column if not exists closed_by uuid references auth.users (id),
  add column if not exists closed_reason text;

create or replace function public.studio_admin_update_business(p_business uuid, p_name text, p_phone text, p_sport text, p_bio text)
returns bigint language plpgsql security definer set search_path = public as $$
declare
  b coaching_businesses;
  v_id bigint;
begin
  if not is_platform_admin() then raise exception 'not authorized'; end if;
  select * into b from coaching_businesses where id = p_business for update;
  if not found then raise exception 'business not found'; end if;
  if char_length(trim(coalesce(p_name, ''))) not between 1 and 120 then raise exception 'bad name'; end if;
  if coalesce(p_sport, '') not in ('football', 'basketball') then raise exception 'bad sport'; end if;
  update coaching_businesses
     set name = trim(p_name), phone = left(trim(coalesce(p_phone, '')), 30), sport = p_sport, bio = left(trim(coalesce(p_bio, '')), 1000)
   where id = p_business;
  insert into audit_log (actor_id, action, entity, entity_id, details)
  values (auth.uid(), 'studio.admin_edit_business', 'user', b.owner_id, jsonb_build_object(
    'business_id', b.id, 'business', trim(p_name),
    'old', jsonb_build_object('name', b.name, 'phone', b.phone, 'sport', b.sport, 'bio', b.bio)))
  returning id into v_id;
  return v_id;
end $$;

create or replace function public.studio_admin_restore_business_edit(p_audit bigint)
returns void language plpgsql security definer set search_path = public as $$
declare a audit_log;
begin
  if not is_platform_admin() then raise exception 'not authorized'; end if;
  select * into a from audit_log where id = p_audit and action = 'studio.admin_edit_business';
  if not found then raise exception 'nothing to undo'; end if;
  if exists (select 1 from audit_log x where x.action = 'studio.admin_restore_business_edit' and x.details ->> 'audit_id' = p_audit::text) then
    raise exception 'already undone';
  end if;
  update coaching_businesses
     set name = a.details -> 'old' ->> 'name', phone = coalesce(a.details -> 'old' ->> 'phone', ''),
         sport = a.details -> 'old' ->> 'sport', bio = coalesce(a.details -> 'old' ->> 'bio', '')
   where id = (a.details ->> 'business_id')::uuid;
  insert into audit_log (actor_id, action, entity, entity_id, details)
  values (auth.uid(), 'studio.admin_restore_business_edit', 'user', a.entity_id,
          jsonb_build_object('audit_id', p_audit::text, 'business_id', a.details ->> 'business_id', 'business', a.details -> 'old' ->> 'name'));
end $$;

create or replace function public.studio_admin_close_business(p_business uuid, p_reason text)
returns bigint language plpgsql security definer set search_path = public as $$
declare
  b coaching_businesses;
  v_page boolean;
  v_id bigint;
begin
  if not is_platform_admin() then raise exception 'not authorized'; end if;
  if length(trim(coalesce(p_reason, ''))) < 3 then raise exception 'reason required'; end if;
  select * into b from coaching_businesses where id = p_business for update;
  if not found then raise exception 'business not found'; end if;
  if b.closed_at is not null then raise exception 'already closed'; end if;
  update coaching_businesses set closed_at = now(), closed_by = auth.uid(), closed_reason = left(trim(p_reason), 300) where id = p_business;
  select published into v_page from coaching_public_pages where business_id = p_business;
  update coaching_public_pages set published = false where business_id = p_business;
  insert into audit_log (actor_id, action, entity, entity_id, details)
  values (auth.uid(), 'studio.admin_close_business', 'user', b.owner_id, jsonb_build_object(
    'business_id', b.id, 'business', b.name, 'reason', left(trim(p_reason), 300), 'page_was_published', coalesce(v_page, false)))
  returning id into v_id;
  return v_id;
end $$;

create or replace function public.studio_admin_reopen_business(p_business uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  b coaching_businesses;
  v_page boolean;
begin
  if not is_platform_admin() then raise exception 'not authorized'; end if;
  select * into b from coaching_businesses where id = p_business for update;
  if not found then raise exception 'business not found'; end if;
  if b.closed_at is null then raise exception 'not closed'; end if;
  select (details ->> 'page_was_published')::boolean into v_page from audit_log
   where action = 'studio.admin_close_business' and details ->> 'business_id' = p_business::text order by id desc limit 1;
  update coaching_businesses set closed_at = null, closed_by = null, closed_reason = null where id = p_business;
  if coalesce(v_page, false) then update coaching_public_pages set published = true where business_id = p_business; end if;
  insert into audit_log (actor_id, action, entity, entity_id, details)
  values (auth.uid(), 'studio.admin_reopen_business', 'user', b.owner_id, jsonb_build_object('business_id', b.id, 'business', b.name));
end $$;

-- the user card's log knows a business edit was undone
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
          'undone', exists (select 1 from audit_log r where r.action in ('studio.admin_restore_family', 'studio.admin_restore_staff', 'studio.admin_restore_business_edit')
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

-- the card shows whether the business is closed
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
    'closed_at', b.closed_at,
    'closed_reason', b.closed_reason,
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


revoke all on function public.studio_admin_update_business(uuid, text, text, text, text), public.studio_admin_restore_business_edit(bigint),
  public.studio_admin_close_business(uuid, text), public.studio_admin_reopen_business(uuid) from public, anon;
grant execute on function public.studio_admin_update_business(uuid, text, text, text, text), public.studio_admin_restore_business_edit(bigint),
  public.studio_admin_close_business(uuid, text), public.studio_admin_reopen_business(uuid) to authenticated;

commit;
notify pgrst, 'reload schema';
