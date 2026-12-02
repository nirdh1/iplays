-- Studio: the coach's public page with a trial request, and the health declaration.
--
--   1. coaching_public_pages: one page per business at #c/<slug>. Off until the coach turns it on.
--      Anyone with the link (no login) sees the name, sport, a few words, the area, the price if
--      the coach shows it, free hours (times only, never who trains) and the phone only if shown.
--   2. coaching_trial_requests: a family asks for a trial session from the public page, no login.
--      Only the owner sees them. Limits: 30 a day per coach, 2 a day per phone per coach.
--   3. coaching_health_declarations: a parent (or the player, 18+) answers yes/no questions and
--      signs. Kept as history, never edited; the latest one counts, valid for a year. The owner
--      coach of an active link sees the status, and the answers only when something was answered
--      "yes". A club staff coach does not see them.
-- Additive. Everything goes through security definer functions; no direct table access.
begin;

-- 1. public page --------------------------------------------------------------------------------
create table if not exists public.coaching_public_pages (
  business_id uuid primary key references public.coaching_businesses(id) on delete restrict,
  slug text not null unique check (slug ~ '^[a-z0-9][a-z0-9-]{2,39}$'),
  published boolean not null default false,
  area text not null default '' check (char_length(area) <= 120),
  show_phone boolean not null default false,
  show_price boolean not null default true,
  trial_on boolean not null default true,
  trial_price numeric(8, 2) check (trial_price is null or trial_price between 0 and 10000),
  updated_at timestamptz not null default now()
);
alter table public.coaching_public_pages enable row level security;
revoke all on public.coaching_public_pages from anon, authenticated;

create table if not exists public.coaching_trial_requests (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.coaching_businesses(id) on delete restrict,
  parent_name text not null check (char_length(trim(parent_name)) between 2 and 80),
  phone text not null check (phone ~ '^[0-9+\- ]{9,20}$'),
  child_name text not null check (char_length(trim(child_name)) between 1 and 60),
  birth_year int check (birth_year is null or birth_year between 1940 and 2030),
  preferred_at timestamptz,
  note text not null default '' check (char_length(note) <= 300),
  status text not null default 'new' check (status in ('new', 'contacted', 'joined', 'closed')),
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  handled_at timestamptz
);
create index if not exists coaching_trial_requests_business on public.coaching_trial_requests (business_id, created_at desc);
alter table public.coaching_trial_requests enable row level security;
revoke all on public.coaching_trial_requests from anon, authenticated;

create or replace function public.studio_owns_business(p_business uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.coaching_businesses b where b.id = p_business and b.owner_id = auth.uid())
$$;

-- The owner's page settings (null before the first save).
create or replace function public.studio_public_page(p_business uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.studio_owns_business(p_business) then raise exception 'not authorized'; end if;
  return (select to_jsonb(p) - 'business_id' - 'updated_at' from public.coaching_public_pages p where p.business_id = p_business);
end $$;

create or replace function public.studio_save_public_page(p_business uuid, p_slug text, p_published boolean, p_area text,
  p_show_phone boolean, p_show_price boolean, p_trial_on boolean, p_trial_price numeric)
returns text language plpgsql security definer set search_path = '' as $$
declare v_slug text := lower(trim(coalesce(p_slug, '')));
begin
  if not public.studio_owns_business(p_business) then raise exception 'not authorized'; end if;
  if v_slug !~ '^[a-z0-9][a-z0-9-]{2,39}$' then raise exception 'bad slug'; end if;
  if exists (select 1 from public.coaching_public_pages where slug = v_slug and business_id <> p_business) then
    raise exception 'slug taken';
  end if;
  insert into public.coaching_public_pages as p (business_id, slug, published, area, show_phone, show_price, trial_on, trial_price)
  values (p_business, v_slug, coalesce(p_published, false), left(trim(coalesce(p_area, '')), 120), coalesce(p_show_phone, false),
          coalesce(p_show_price, true), coalesce(p_trial_on, true), p_trial_price)
  on conflict (business_id) do update set slug = excluded.slug, published = excluded.published, area = excluded.area,
    show_phone = excluded.show_phone, show_price = excluded.show_price, trial_on = excluded.trial_on,
    trial_price = excluded.trial_price, updated_at = now();
  return v_slug;
end $$;

-- What anyone with the link sees. Null when the page is off or does not exist.
create or replace function public.studio_public_coach(p_slug text)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'slug', p.slug, 'name', b.name, 'sport', b.sport, 'bio', b.bio, 'area', p.area,
    'phone', case when p.show_phone and b.phone <> '' then b.phone end,
    'price', case when p.show_price then b.default_price end,
    'minutes', b.default_minutes,
    'trial_on', p.trial_on, 'trial_price', p.trial_price,
    'slots', coalesce((select jsonb_agg(jsonb_build_object('starts_at', s.starts_at, 'ends_at', s.ends_at) order by s.starts_at)
                         from (select x.starts_at, x.ends_at from public.studio_slots(b.id, 14) x order by x.starts_at limit 12) s), '[]'::jsonb))
  from public.coaching_public_pages p
  join public.coaching_businesses b on b.id = p.business_id
  where p.slug = lower(trim(coalesce(p_slug, ''))) and p.published
$$;

-- A trial request from the public page. Login not needed.
create or replace function public.studio_trial_request(p_slug text, p_parent text, p_phone text, p_child text,
  p_birth_year int, p_preferred timestamptz, p_note text, p_adult boolean)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_biz uuid; v_owner uuid; v_id uuid; v_phone text := trim(coalesce(p_phone, ''));
begin
  if not coalesce(p_adult, false) then raise exception 'not adult'; end if;
  select b.id, b.owner_id into v_biz, v_owner
    from public.coaching_public_pages p join public.coaching_businesses b on b.id = p.business_id
   where p.slug = lower(trim(coalesce(p_slug, ''))) and p.published and p.trial_on;
  if v_biz is null then raise exception 'page off'; end if;
  if v_phone !~ '^[0-9+\- ]{9,20}$' then raise exception 'bad phone'; end if;
  if char_length(trim(coalesce(p_parent, ''))) < 2 or char_length(trim(coalesce(p_child, ''))) < 1 then raise exception 'missing name'; end if;
  if p_preferred is not null and (p_preferred < now() or p_preferred > now() + interval '60 days') then p_preferred := null; end if;
  -- the table lock keeps the limits exact when two requests arrive together
  lock table public.coaching_trial_requests in share row exclusive mode;
  if (select count(*) from public.coaching_trial_requests where business_id = v_biz and created_at > now() - interval '1 day') >= 30
     or (select count(*) from public.coaching_trial_requests where business_id = v_biz and phone = v_phone and created_at > now() - interval '1 day') >= 2 then
    raise exception 'too many requests';
  end if;
  insert into public.coaching_trial_requests (business_id, parent_name, phone, child_name, birth_year, preferred_at, note, created_by)
  values (v_biz, left(trim(p_parent), 80), v_phone, left(trim(p_child), 60), p_birth_year, p_preferred, left(trim(coalesce(p_note, '')), 300), auth.uid())
  returning id into v_id;
  perform public.notify_users(array[v_owner], null, 'coaching_message', 'בקשה לאימון ניסיון',
    left(trim(p_child), 60) || coalesce(' (' || p_birth_year || ')', '') || ' · ' || left(trim(p_parent), 80), '#studio/coach/dash', v_id, null);
  return v_id;
end $$;

create or replace function public.studio_trial_requests(p_business uuid)
returns setof public.coaching_trial_requests language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.studio_owns_business(p_business) then raise exception 'not authorized'; end if;
  return query select * from public.coaching_trial_requests r
    where r.business_id = p_business and (r.status in ('new', 'contacted') or r.created_at > now() - interval '30 days')
    order by (r.status = 'new') desc, r.created_at desc limit 100;
end $$;

create or replace function public.studio_set_trial_status(p_request uuid, p_status text)
returns void language plpgsql security definer set search_path = '' as $$
declare v_biz uuid;
begin
  select business_id into v_biz from public.coaching_trial_requests where id = p_request;
  if v_biz is null or not public.studio_owns_business(v_biz) then raise exception 'not authorized'; end if;
  if p_status not in ('new', 'contacted', 'joined', 'closed') then raise exception 'bad status'; end if;
  update public.coaching_trial_requests set status = p_status, handled_at = case when p_status = 'new' then null else now() end
   where id = p_request;
end $$;

-- 2. health declaration -------------------------------------------------------------------------
create table if not exists public.coaching_health_declarations (
  id uuid primary key default gen_random_uuid(),
  player_id uuid not null references public.players(id) on delete restrict,
  answers jsonb not null,
  any_yes boolean not null,
  details text not null default '' check (char_length(details) <= 500),
  signer_name text not null check (char_length(trim(signer_name)) between 2 and 80),
  signer_relation text not null check (signer_relation in ('parent', 'self')),
  signed_by uuid not null references auth.users(id) on delete restrict,
  signed_at timestamptz not null default now(),
  valid_until date not null
);
create index if not exists coaching_health_player on public.coaching_health_declarations (player_id, signed_at desc);
alter table public.coaching_health_declarations enable row level security;
revoke all on public.coaching_health_declarations from anon, authenticated;

create or replace function public.studio_health_questions()
returns text[] language sql immutable set search_path = '' as $$
  select array['heart', 'chest_pain', 'dizzy', 'lungs', 'family_heart', 'supervision', 'chronic', 'injury']
$$;

-- The latest declaration of a child, for the family.
create or replace function public.studio_health(p_player uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.uid() is null or not public.is_player_parent_or_self(p_player) then raise exception 'not authorized'; end if;
  return (select jsonb_build_object('id', d.id, 'answers', d.answers, 'any_yes', d.any_yes, 'details', d.details,
            'signer_name', d.signer_name, 'signed_at', d.signed_at, 'valid_until', d.valid_until)
          from public.coaching_health_declarations d where d.player_id = p_player order by d.signed_at desc limit 1);
end $$;

create or replace function public.studio_sign_health(p_player uuid, p_answers jsonb, p_details text, p_signer_name text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_q text; v_yes boolean := false; v_id uuid; v_rel text; v_first text; v_owners uuid[];
begin
  if auth.uid() is null or not public.is_player_parent_or_self(p_player) then raise exception 'not authorized'; end if;
  if jsonb_typeof(p_answers) <> 'object' then raise exception 'bad answers'; end if;
  if (select count(*) from jsonb_object_keys(p_answers)) <> array_length(public.studio_health_questions(), 1) then raise exception 'bad answers'; end if;
  foreach v_q in array public.studio_health_questions() loop
    if jsonb_typeof(p_answers -> v_q) is distinct from 'boolean' then raise exception 'bad answers'; end if;
    v_yes := v_yes or (p_answers ->> v_q)::boolean;
  end loop;
  if char_length(trim(coalesce(p_signer_name, ''))) < 2 then raise exception 'missing name'; end if;
  v_rel := case when public.is_player_parent(p_player) then 'parent' else 'self' end;
  insert into public.coaching_health_declarations (player_id, answers, any_yes, details, signer_name, signer_relation, signed_by, valid_until)
  values (p_player, p_answers, v_yes, left(trim(coalesce(p_details, '')), 500), left(trim(p_signer_name), 80), v_rel, auth.uid(),
          (now() at time zone 'Asia/Jerusalem')::date + 365)
  returning id into v_id;
  if v_yes then
    select first_name into v_first from public.players where id = p_player;
    select array_agg(distinct b.owner_id) into v_owners
      from public.coaching_player_links l join public.coaching_businesses b on b.id = l.business_id
     where l.player_id = p_player and l.status = 'active';
    if v_owners is not null then
      perform public.notify_users(v_owners, null, 'coaching_message', 'הצהרת בריאות: כדאי לקרוא',
        coalesce(v_first, '') || ' · יש תשובה שסומנה "כן"', '#studio/coach/players', v_id, null);
    end if;
  end if;
  return v_id;
end $$;

-- For the owner coach: the status of each active trainee. Answers only when one was "yes".
create or replace function public.studio_health_status(p_business uuid)
returns table (player_id uuid, signed_at timestamptz, valid_until date, any_yes boolean, answers jsonb, details text)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.studio_owns_business(p_business) then raise exception 'not authorized'; end if;
  return query
    select l.player_id, d.signed_at, d.valid_until, d.any_yes,
           case when d.any_yes then d.answers end, case when d.any_yes then d.details end
    from public.coaching_player_links l
    left join lateral (select * from public.coaching_health_declarations x where x.player_id = l.player_id
                       order by x.signed_at desc limit 1) d on true
    where l.business_id = p_business and l.status = 'active';
end $$;

revoke all on function public.studio_owns_business(uuid), public.studio_public_page(uuid),
  public.studio_save_public_page(uuid, text, boolean, text, boolean, boolean, boolean, numeric),
  public.studio_public_coach(text), public.studio_trial_request(text, text, text, text, int, timestamptz, text, boolean),
  public.studio_trial_requests(uuid), public.studio_set_trial_status(uuid, text),
  public.studio_health_questions(), public.studio_health(uuid), public.studio_sign_health(uuid, jsonb, text, text),
  public.studio_health_status(uuid) from public, anon;
grant execute on function public.studio_public_coach(text),
  public.studio_trial_request(text, text, text, text, int, timestamptz, text, boolean) to anon, authenticated;
grant execute on function public.studio_public_page(uuid),
  public.studio_save_public_page(uuid, text, boolean, text, boolean, boolean, boolean, numeric),
  public.studio_trial_requests(uuid), public.studio_set_trial_status(uuid, text),
  public.studio_health(uuid), public.studio_sign_health(uuid, jsonb, text, text), public.studio_health_status(uuid) to authenticated;

notify pgrst, 'reload schema';
commit;
