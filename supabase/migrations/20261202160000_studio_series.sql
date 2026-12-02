-- iplays studio — fixed (recurring) sessions with fixed trainees.
--
-- Run after 20261202140000_studio_packages.sql.
-- Rollback: supabase/rollback/20261202160000_studio_series.down.sql
-- Additive only: two new tables, one nullable column, new functions. No existing row is changed.
--
--   * coaching_series: "every Tuesday 16:00, 60 min, at X" for a business.
--   * coaching_series_members: the trainees who are fixed in it. They are booked to every
--     session of the series automatically (they can still cancel one session as usual).
--   * coaching_sessions.series_id: which series a session belongs to.
--   * studio_create_series / studio_extend_series / studio_end_series: coach actions.
--   * studio_family_fixed(): the family sees which of their sessions are fixed.

begin;

create table if not exists public.coaching_series (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.coaching_businesses (id) on delete restrict,
  group_id uuid,
  title text not null check (char_length(trim(title)) between 1 and 120),
  minutes int not null check (minutes between 15 and 240),
  venue text not null check (char_length(trim(venue)) between 1 and 250),
  capacity int not null check (capacity between 1 and 200),
  price numeric(8, 2) check (price is null or price between 0 and 10000),
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  ended_at timestamptz,
  unique (id, business_id)
);
create table if not exists public.coaching_series_members (
  series_id uuid not null,
  business_id uuid not null,
  player_id uuid not null,
  added_at timestamptz not null default now(),
  primary key (series_id, player_id),
  foreign key (series_id, business_id) references public.coaching_series (id, business_id) on delete restrict,
  foreign key (business_id, player_id) references public.coaching_player_links (business_id, player_id) on delete restrict
);
alter table public.coaching_sessions add column if not exists series_id uuid references public.coaching_series (id) on delete restrict;
create index if not exists coaching_sessions_series on public.coaching_sessions (series_id) where series_id is not null;

alter table public.coaching_series enable row level security;
alter table public.coaching_series_members enable row level security;
revoke all on public.coaching_series, public.coaching_series_members from anon, authenticated;
grant select on public.coaching_series, public.coaching_series_members to authenticated;
drop policy if exists series_owner_read on public.coaching_series;
create policy series_owner_read on public.coaching_series for select to authenticated using (
  exists (select 1 from public.coaching_businesses b where b.id = business_id and b.owner_id = auth.uid()));
drop policy if exists series_members_owner_read on public.coaching_series_members;
create policy series_members_owner_read on public.coaching_series_members for select to authenticated using (
  exists (select 1 from public.coaching_businesses b where b.id = business_id and b.owner_id = auth.uid()));

-- Add p_weeks weekly sessions starting at p_first, each with the series members booked. Internal.
create or replace function public.studio_series_add_weeks(p_series uuid, p_first timestamptz, p_weeks int)
returns int language plpgsql security definer set search_path = '' as $$
declare r public.coaching_series%rowtype; v_s uuid; v_at timestamptz; w int;
begin
  select * into r from public.coaching_series where id = p_series;
  for w in 0 .. p_weeks - 1 loop
    -- same wall-clock time every week (Israel), also across daylight saving changes
    v_at := ((p_first at time zone 'Asia/Jerusalem') + make_interval(days => 7 * w)) at time zone 'Asia/Jerusalem';
    insert into public.coaching_sessions (business_id, group_id, series_id, title, starts_at, ends_at, venue, capacity, price)
    values (r.business_id, r.group_id, r.id, r.title, v_at, v_at + make_interval(mins => r.minutes), r.venue, r.capacity, r.price)
    returning id into v_s;
    insert into public.coaching_bookings (session_id, business_id, player_id)
    select v_s, r.business_id, m.player_id from public.coaching_series_members m
     where m.series_id = r.id and public.coaching_link_active(r.business_id, m.player_id);
  end loop;
  return p_weeks;
end $$;

create or replace function public.studio_series_notify(p_series uuid, p_title text, p_body text)
returns void language plpgsql security definer set search_path = '' as $$
declare v_users uuid[];
begin
  v_users := array(select distinct g.user_id from public.coaching_series_members m
    join public.player_guardians g on g.player_id = m.player_id and g.relation in ('parent', 'self')
    where m.series_id = p_series);
  if cardinality(v_users) > 0 then
    perform public.notify_users(v_users, null, 'coaching_session_changed', p_title, p_body, '#studio/family/calendar', p_series, null);
  end if;
end $$;

create or replace function public.studio_create_series(p_business uuid, p_title text, p_first timestamptz, p_minutes int,
  p_venue text, p_capacity int, p_price numeric, p_weeks int, p_group uuid, p_players uuid[])
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_id uuid; v_local timestamp := p_first at time zone 'Asia/Jerusalem';
  v_days text[] := array['ראשון', 'שני', 'שלישי', 'רביעי', 'חמישי', 'שישי', 'שבת'];
begin
  if not exists (select 1 from public.coaching_businesses where id = p_business and owner_id = auth.uid()) then
    raise exception 'not authorized' using errcode = '42501';
  end if;
  if p_weeks not between 1 and 26 then raise exception 'bad weeks' using errcode = '22023'; end if;
  if p_first < now() - interval '1 day' then raise exception 'start in the past' using errcode = '22023'; end if;
  if cardinality(coalesce(p_players, '{}')) > p_capacity then raise exception 'capacity below' using errcode = '22023'; end if;
  if exists (select 1 from unnest(coalesce(p_players, '{}')) p where not public.coaching_link_active(p_business, p)) then
    raise exception 'not linked' using errcode = '42501';
  end if;
  if p_group is not null and not exists (select 1 from public.coaching_groups where id = p_group and business_id = p_business) then
    raise exception 'not authorized' using errcode = '42501';
  end if;
  insert into public.coaching_series (business_id, group_id, title, minutes, venue, capacity, price)
  values (p_business, p_group, trim(p_title), p_minutes, trim(p_venue), p_capacity, p_price)
  returning id into v_id;
  insert into public.coaching_series_members (series_id, business_id, player_id)
  select distinct v_id, p_business, p from unnest(coalesce(p_players, '{}')) p;
  perform public.studio_series_add_weeks(v_id, p_first, p_weeks);
  perform public.studio_series_notify(v_id, 'נקבע אימון קבוע',
    trim(p_title) || ' · כל יום ' || v_days[extract(dow from v_local)::int + 1] || ' ב-' || to_char(v_local, 'HH24:MI'));
  return v_id;
end $$;

-- Add more weeks after the last session of the series.
create or replace function public.studio_extend_series(p_series uuid, p_weeks int)
returns int language plpgsql security definer set search_path = '' as $$
declare r public.coaching_series%rowtype; v_last timestamptz;
begin
  select * into r from public.coaching_series where id = p_series for update;
  if not found or not exists (select 1 from public.coaching_businesses where id = r.business_id and owner_id = auth.uid()) then
    raise exception 'not authorized' using errcode = '42501';
  end if;
  if r.ended_at is not null then raise exception 'series ended' using errcode = '22023'; end if;
  if p_weeks not between 1 and 26 then raise exception 'bad weeks' using errcode = '22023'; end if;
  select max(starts_at) into v_last from public.coaching_sessions where series_id = p_series;
  -- never add sessions in the past
  while v_last + interval '7 days' < now() loop v_last := v_last + interval '7 days'; end loop;
  return public.studio_series_add_weeks(p_series, ((v_last at time zone 'Asia/Jerusalem') + interval '7 days') at time zone 'Asia/Jerusalem', p_weeks);
end $$;

-- Stop a series: cancels its sessions from now on (one notice to the fixed families, not one per session).
create or replace function public.studio_end_series(p_series uuid, p_reason text default '')
returns int language plpgsql security definer set search_path = '' as $$
declare r public.coaching_series%rowtype; v_n int;
begin
  select * into r from public.coaching_series where id = p_series for update;
  if not found or not exists (select 1 from public.coaching_businesses where id = r.business_id and owner_id = auth.uid()) then
    raise exception 'not authorized' using errcode = '42501';
  end if;
  update public.coaching_sessions set status = 'cancelled', cancelled_at = now(),
         cancel_reason = left(coalesce(nullif(trim(p_reason), ''), 'האימון הקבוע הסתיים'), 300)
   where series_id = p_series and status = 'scheduled' and starts_at > now();
  get diagnostics v_n = row_count;
  update public.coaching_series set ended_at = coalesce(ended_at, now()) where id = p_series;
  if v_n > 0 then
    perform public.studio_series_notify(p_series, 'אימון קבוע הסתיים', r.title || coalesce(nullif(': ' || left(trim(coalesce(p_reason, '')), 120), ': '), ''));
  end if;
  return v_n;
end $$;

-- The family: which of my children's coming sessions are fixed ones.
create or replace function public.studio_family_fixed()
returns table (session_id uuid, player_id uuid, series_id uuid)
language sql stable security definer set search_path = '' as $$
  select s.id, m.player_id, s.series_id
  from public.coaching_series_members m
  join public.coaching_sessions s on s.series_id = m.series_id
  where auth.uid() is not null and public.is_player_parent_or_self(m.player_id)
    and s.starts_at > now() - interval '7 days' and s.starts_at < now() + interval '60 days'
$$;

revoke all on function public.studio_series_add_weeks(uuid, timestamptz, int), public.studio_series_notify(uuid, text, text),
  public.studio_create_series(uuid, text, timestamptz, int, text, int, numeric, int, uuid, uuid[]),
  public.studio_extend_series(uuid, int), public.studio_end_series(uuid, text), public.studio_family_fixed()
  from public, anon, authenticated;
grant execute on function public.studio_create_series(uuid, text, timestamptz, int, text, int, numeric, int, uuid, uuid[]),
  public.studio_extend_series(uuid, int), public.studio_end_series(uuid, text), public.studio_family_fixed() to authenticated;

notify pgrst, 'reload schema';
commit;
