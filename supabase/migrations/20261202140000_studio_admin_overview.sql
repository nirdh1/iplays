-- iPlays Studio — platform admin overview (#studio/admin).
--
-- Run after 20261202120000_studio_trainee_links.sql.
-- Rollback: supabase/rollback/20261202140000_studio_admin_overview.down.sql
-- Additive only: one new read-only function. No tables, no row changes.
--
-- studio_admin_overview(p_days) returns one JSON report for platform admins only
-- (is_platform_admin()); anyone else gets 'not authorized'.
--
-- Coach money (coaching_ledger) is each coach's private book-keeping. The report
-- shows it ONLY as totals across all coaches, never per coach. The average per
-- coach is shown only when at least 3 coaches use the ledger, so a single coach's
-- numbers cannot be read off the total. These are amounts the coaches typed in,
-- not payments that went through iPlays. iPlays' own subscription revenue is not
-- in the database yet (no billing), so the report says so instead of guessing.

begin;

create or replace function public.studio_admin_overview(p_days int default 30)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v_days int := greatest(7, least(coalesce(p_days, 30), 120));
  v_today date := il_today();
  v_from date := il_today() - (greatest(7, least(coalesce(p_days, 30), 120)) - 1);
  v_month date := date_trunc('month', il_today())::date;
  v_ledger_coaches int;
  v_out jsonb;
begin
  if not is_platform_admin() then
    raise exception 'not authorized';
  end if;

  select count(distinct business_id) into v_ledger_coaches from coaching_ledger;

  with
  coach_users as (select distinct owner_id as user_id from coaching_businesses),
  trainees as (select distinct player_id from coaching_player_links where status = 'active'),
  trainee_guardians as (
    select g.player_id, g.user_id, g.relation from player_guardians g join trainees t using (player_id)
  ),
  families as (select distinct user_id from trainee_guardians where relation in ('parent', 'family')),
  held as (
    select s.* from coaching_sessions s
    where s.status = 'scheduled' and s.starts_at < now()
      and (s.starts_at at time zone 'Asia/Jerusalem')::date >= v_from
  ),
  held_bookings as (
    select b.* from coaching_bookings b join held s on s.id = b.session_id where b.status = 'booked'
  )
  select jsonb_build_object(
    'generated_at', now(),
    'today', v_today,
    'days', v_days,
    'users', jsonb_build_object(
      'total', (select count(*) from auth.users),
      'new_7d', (select count(*) from auth.users where (created_at at time zone 'Asia/Jerusalem')::date > v_today - 7),
      'new_period', (select count(*) from auth.users where (created_at at time zone 'Asia/Jerusalem')::date >= v_from),
      'online_now', (select count(*) from user_presence where last_seen_at > now() - interval '5 minutes'),
      'active_today', (select count(*) from user_activity_days where day = v_today),
      'active_7d', (select count(distinct user_id) from user_activity_days where day > v_today - 7),
      'active_30d', (select count(distinct user_id) from user_activity_days where day > v_today - 30),
      'coaches', (select count(*) from coach_users),
      'families', (select count(*) from families),
      'players_own_account', (select count(distinct user_id) from trainee_guardians where relation = 'self'),
      'no_role', (select count(*) from auth.users u
                  where not exists (select 1 from coach_users c where c.user_id = u.id)
                    and not exists (select 1 from player_guardians g where g.user_id = u.id))
    ),
    'coaches', jsonb_build_object(
      'total', (select count(*) from coaching_businesses),
      'new_7d', (select count(*) from coaching_businesses where (created_at at time zone 'Asia/Jerusalem')::date > v_today - 7),
      'new_period', (select count(*) from coaching_businesses where (created_at at time zone 'Asia/Jerusalem')::date >= v_from),
      'with_trainees', (select count(distinct business_id) from coaching_player_links where status = 'active'),
      'teaching_period', (select count(distinct business_id) from held),
      'active_7d', (select count(distinct b.id) from coaching_businesses b
                    join user_activity_days d on d.user_id = b.owner_id and d.day > v_today - 7)
    ),
    'players', jsonb_build_object(
      'trainees', (select count(*) from trainees),
      'new_period', (select count(*) from (
          select player_id from coaching_player_links group by player_id
          having (min(created_at) at time zone 'Asia/Jerusalem')::date >= v_from) x),
      'with_family', (select count(distinct player_id) from trainee_guardians where relation in ('parent', 'family')),
      'with_own_account', (select count(distinct player_id) from trainee_guardians where relation = 'self'),
      'without_account', (select count(*) from trainees t where not exists (select 1 from player_guardians g where g.player_id = t.player_id)),
      'with_two_coaches', (select count(*) from (
          select player_id from coaching_player_links where status = 'active' group by player_id having count(*) > 1) x),
      'ended_links', (select count(*) from coaching_player_links where status = 'ended')
    ),
    'sessions', jsonb_build_object(
      'held_period', (select count(*) from held),
      'upcoming_7d', (select count(*) from coaching_sessions where status = 'scheduled' and starts_at >= now() and starts_at < now() + interval '7 days'),
      'cancelled_period', (select count(*) from coaching_sessions
                           where status = 'cancelled' and (starts_at at time zone 'Asia/Jerusalem')::date >= v_from),
      'bookings_period', (select count(*) from held_bookings),
      'present_period', (select count(*) from held_bookings where attendance in ('present', 'late')),
      'marked_period', (select count(*) from held_bookings where attendance <> 'pending')
    ),
    'money', jsonb_build_object(
      'coaches_using', v_ledger_coaches,
      'income_month', (select coalesce(sum(amount), 0) from coaching_ledger where kind = 'income' and occurred_on >= v_month),
      'expense_month', (select coalesce(sum(amount), 0) from coaching_ledger where kind = 'expense' and occurred_on >= v_month),
      'income_period', (select coalesce(sum(amount), 0) from coaching_ledger where kind = 'income' and occurred_on >= v_from),
      'expense_period', (select coalesce(sum(amount), 0) from coaching_ledger where kind = 'expense' and occurred_on >= v_from),
      'income_total', (select coalesce(sum(amount), 0) from coaching_ledger where kind = 'income'),
      'expense_total', (select coalesce(sum(amount), 0) from coaching_ledger where kind = 'expense'),
      'avg_income_per_coach_period', case when v_ledger_coaches >= 3 then (
          select round(coalesce(sum(amount), 0) / v_ledger_coaches) from coaching_ledger
          where kind = 'income' and occurred_on >= v_from) end,
      'subscriptions', null
    ),
    'daily', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'day', d.day,
        'new_users', (select count(*) from auth.users u where (u.created_at at time zone 'Asia/Jerusalem')::date = d.day),
        'new_coaches', (select count(*) from coaching_businesses b where (b.created_at at time zone 'Asia/Jerusalem')::date = d.day),
        'active', (select count(*) from user_activity_days a where a.day = d.day),
        'sessions', (select count(*) from held s where (s.starts_at at time zone 'Asia/Jerusalem')::date = d.day)
      ) order by d.day), '[]'::jsonb)
      from (select generate_series(v_from, v_today, interval '1 day')::date as day) d
    ),
    'coach_list', (
      select coalesce(jsonb_agg(c order by c->>'created_at' desc), '[]'::jsonb) from (
        select jsonb_build_object(
          'business_id', b.id,
          'business', b.name,
          'owner', coalesce(nullif(p.full_name, ''), ''),
          'email', u.email,
          'created_at', b.created_at,
          'trainees', (select count(*) from coaching_player_links l where l.business_id = b.id and l.status = 'active'),
          'sessions_period', (select count(*) from held s where s.business_id = b.id),
          'upcoming_7d', (select count(*) from coaching_sessions s where s.business_id = b.id and s.status = 'scheduled'
                            and s.starts_at >= now() and s.starts_at < now() + interval '7 days'),
          'uses_ledger', exists (select 1 from coaching_ledger g where g.business_id = b.id),
          'last_seen', (select last_seen_at from user_presence pr where pr.user_id = b.owner_id)
        ) as c
        from coaching_businesses b
        join auth.users u on u.id = b.owner_id
        left join profiles p on p.id = b.owner_id
        order by b.created_at desc
        limit 200
      ) x
    ),
    'recent_users', (
      select coalesce(jsonb_agg(r order by r->>'created_at' desc), '[]'::jsonb) from (
        select jsonb_build_object(
          'id', u.id,
          'name', coalesce(nullif(p.full_name, ''), ''),
          'email', u.email,
          'created_at', u.created_at,
          'last_seen', (select last_seen_at from user_presence pr where pr.user_id = u.id),
          'is_coach', exists (select 1 from coaching_businesses b where b.owner_id = u.id),
          'kids', (select count(*) from player_guardians g where g.user_id = u.id and g.relation in ('parent', 'family')),
          'is_player', exists (select 1 from player_guardians g where g.user_id = u.id and g.relation = 'self')
        ) as r
        from auth.users u left join profiles p on p.id = u.id
        order by u.created_at desc
        limit 50
      ) x
    )
  ) into v_out;
  return v_out;
end $$;

revoke all on function public.studio_admin_overview(int) from public, anon;
grant execute on function public.studio_admin_overview(int) to authenticated;

commit;
notify pgrst, 'reload schema';
