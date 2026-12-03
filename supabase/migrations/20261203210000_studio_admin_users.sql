-- iPlays Studio — platform admin: find a user, see every role they have, and fix common
-- account problems (#studio/admin/users, #studio/admin/user/<id>).
--
-- Run after 20261203170000_studio_club_staff.sql.
-- Rollback: supabase/rollback/20261203210000_studio_admin_users.down.sql
-- Additive: new functions only. No tables, no column changes.
--
-- Platform admins only (is_platform_admin()). Nothing here deletes an account, a player, a
-- coaching business or any history. The two fixes remove one link between two people and both
-- can be undone from the same screen:
--   * a family link (parent / family member / own account <-> player). The removed row is copied
--     into audit_log first, so "undo" puts back the same relation, kinship and permissions.
--   * a staff place in a coach's business (status 'removed', as the owner would do).
-- Every action writes audit_log with who did it and the reason.
-- A login link for a user who lost their password is sent from the app (Supabase Auth), not here.

begin;

-- 1. find users by email or name (empty query: the newest) -----------------------------------
create or replace function public.studio_admin_find_users(p_query text default '')
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v_q text := lower(trim(coalesce(p_query, '')));
begin
  if not is_platform_admin() then
    raise exception 'not authorized';
  end if;
  return (
    select coalesce(jsonb_agg(r order by r->>'created_at' desc), '[]'::jsonb) from (
      select jsonb_build_object(
        'id', u.id,
        'name', coalesce(nullif(p.full_name, ''), ''),
        'email', u.email,
        'created_at', u.created_at,
        'last_seen', (select last_seen_at from user_presence pr where pr.user_id = u.id),
        'is_coach', exists (select 1 from coaching_businesses b where b.owner_id = u.id),
        'is_staff', exists (select 1 from coaching_staff s where s.user_id = u.id and s.status = 'active'),
        'kids', (select count(*) from player_guardians g where g.user_id = u.id and g.relation in ('parent', 'family')),
        'is_player', exists (select 1 from player_guardians g where g.user_id = u.id and g.relation = 'self'),
        'is_admin', exists (select 1 from platform_admins a where a.user_id = u.id)
      ) as r
      from auth.users u left join profiles p on p.id = u.id
      where v_q = ''
         or lower(coalesce(u.email, '')) like '%' || v_q || '%'
         or lower(coalesce(p.full_name, '')) like '%' || v_q || '%'
         or coalesce(p.phone, '') like '%' || v_q || '%'
      order by u.created_at desc
      limit 30
    ) x
  );
end $$;

-- 2. one user: account, every role, and what admins did ----------------------------------------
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
create or replace function public.studio_admin_unlink_family(p_player uuid, p_user uuid, p_reason text default '')
returns bigint language plpgsql security definer set search_path = public as $$
declare
  g player_guardians;
  v_id bigint;
begin
  if not is_platform_admin() then
    raise exception 'not authorized';
  end if;
  if length(trim(coalesce(p_reason, ''))) < 3 then
    raise exception 'reason required';
  end if;
  select * into g from player_guardians where player_id = p_player and user_id = p_user for update;
  if not found then
    raise exception 'family member not found';
  end if;
  insert into audit_log (actor_id, action, entity, entity_id, details)
  values (auth.uid(), 'studio.admin_unlink_family', 'user', p_user, jsonb_build_object(
    'player_id', p_player,
    'player', (select trim(first_name || ' ' || coalesce(last_name, '')) from players where id = p_player),
    'reason', left(trim(p_reason), 300),
    'row', to_jsonb(g)))
  returning id into v_id;
  delete from player_guardians where player_id = p_player and user_id = p_user;
  perform drop_parent_membership(p_player, p_user);
  return v_id;
end $$;

create or replace function public.studio_admin_restore_family(p_audit bigint)
returns void language plpgsql security definer set search_path = public as $$
declare
  a audit_log;
  r jsonb;
begin
  if not is_platform_admin() then
    raise exception 'not authorized';
  end if;
  select * into a from audit_log where id = p_audit and action = 'studio.admin_unlink_family';
  if not found then
    raise exception 'nothing to undo';
  end if;
  if exists (select 1 from audit_log x where x.action = 'studio.admin_restore_family' and x.details ->> 'audit_id' = p_audit::text) then
    raise exception 'already undone';
  end if;
  r := a.details -> 'row';
  if exists (select 1 from player_guardians where player_id = (r ->> 'player_id')::uuid and user_id = (r ->> 'user_id')::uuid) then
    raise exception 'already linked';
  end if;
  insert into player_guardians (player_id, user_id, relation, created_at, kinship, can_report, can_rides, can_pay, added_by)
  select x.player_id, x.user_id, x.relation, x.created_at, x.kinship, x.can_report, x.can_rides, x.can_pay, x.added_by
  from jsonb_populate_record(null::player_guardians, r) x;
  insert into audit_log (actor_id, action, entity, entity_id, details)
  values (auth.uid(), 'studio.admin_restore_family', 'user', a.entity_id,
          jsonb_build_object('audit_id', p_audit::text, 'player_id', r ->> 'player_id', 'player', a.details ->> 'player'));
end $$;

-- 4. remove a staff place in a coach's business (and undo it) ----------------------------------
create or replace function public.studio_admin_end_staff(p_business uuid, p_user uuid, p_reason text default '')
returns bigint language plpgsql security definer set search_path = public as $$
declare
  v_id bigint;
begin
  if not is_platform_admin() then
    raise exception 'not authorized';
  end if;
  if length(trim(coalesce(p_reason, ''))) < 3 then
    raise exception 'reason required';
  end if;
  update coaching_staff set status = 'removed', removed_at = now(), removed_by = auth.uid()
   where business_id = p_business and user_id = p_user and status = 'active';
  if not found then
    raise exception 'staff member not found';
  end if;
  insert into audit_log (actor_id, action, entity, entity_id, details)
  values (auth.uid(), 'studio.admin_end_staff', 'user', p_user, jsonb_build_object(
    'business_id', p_business, 'business', (select name from coaching_businesses where id = p_business),
    'reason', left(trim(p_reason), 300)))
  returning id into v_id;
  return v_id;
end $$;

create or replace function public.studio_admin_restore_staff(p_audit bigint)
returns void language plpgsql security definer set search_path = public as $$
declare
  a audit_log;
begin
  if not is_platform_admin() then
    raise exception 'not authorized';
  end if;
  select * into a from audit_log where id = p_audit and action = 'studio.admin_end_staff';
  if not found then
    raise exception 'nothing to undo';
  end if;
  if exists (select 1 from audit_log x where x.action = 'studio.admin_restore_staff' and x.details ->> 'audit_id' = p_audit::text) then
    raise exception 'already undone';
  end if;
  update coaching_staff set status = 'active', removed_at = null, removed_by = null
   where business_id = (a.details ->> 'business_id')::uuid and user_id = a.entity_id and status = 'removed';
  if not found then
    raise exception 'already active';
  end if;
  insert into audit_log (actor_id, action, entity, entity_id, details)
  values (auth.uid(), 'studio.admin_restore_staff', 'user', a.entity_id,
          jsonb_build_object('audit_id', p_audit::text, 'business_id', a.details ->> 'business_id', 'business', a.details ->> 'business'));
end $$;

revoke all on function public.studio_admin_find_users(text) from public, anon;
revoke all on function public.studio_admin_user(uuid) from public, anon;
revoke all on function public.studio_admin_unlink_family(uuid, uuid, text) from public, anon;
revoke all on function public.studio_admin_restore_family(bigint) from public, anon;
revoke all on function public.studio_admin_end_staff(uuid, uuid, text) from public, anon;
revoke all on function public.studio_admin_restore_staff(bigint) from public, anon;
grant execute on function public.studio_admin_find_users(text) to authenticated;
grant execute on function public.studio_admin_user(uuid) to authenticated;
grant execute on function public.studio_admin_unlink_family(uuid, uuid, text) to authenticated;
grant execute on function public.studio_admin_restore_family(bigint) to authenticated;
grant execute on function public.studio_admin_end_staff(uuid, uuid, text) to authenticated;
grant execute on function public.studio_admin_restore_staff(bigint) to authenticated;

commit;
notify pgrst, 'reload schema';
