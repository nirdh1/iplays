-- iplays studio — punch cards (כרטיסיות) and who owes what.
--
-- Run after 20261202120000_studio_trainee_links.sql.
-- Rollback: supabase/rollback/20261202140000_studio_packages.down.sql
-- Additive only: two new tables, one trigger, new functions. No existing row is changed.
--
--   1. coaching_packages: the coach sells a trainee N sessions for a price (optional expiry).
--   2. coaching_package_uses: one punch per attended session (or a manual punch by the coach).
--      Marking a trainee present or late punches the oldest open card that still has room;
--      changing the mark back (absent / pending) or cancelling the booking removes the punch.
--   3. Account per trainee: charges (cards sold + attended sessions not covered by a card, at the
--      session price, else the trainee's agreed price, else the business default) minus payments
--      the coach recorded in coaching_ledger for that trainee. Positive balance = the family owes.
--   4. Families see only their own child's cards (sessions left, expiry) and balance.
--   5. coaching_ledger.method: how a payment was made (cash, bit, transfer, ...), optional.
-- Nothing is charged through iPlays: the coach records payments he received.

begin;

-- 0. payment method on the coach's ledger ------------------------------------------------------
alter table public.coaching_ledger add column if not exists method text;
alter table public.coaching_ledger drop constraint if exists coaching_ledger_method_check;
alter table public.coaching_ledger add constraint coaching_ledger_method_check
  check (method is null or (kind = 'income' and method in ('cash', 'bit', 'paybox', 'transfer', 'card', 'check', 'other')));
grant update (method) on public.coaching_ledger to authenticated;

-- 1. cards ---------------------------------------------------------------------------------
create table if not exists public.coaching_packages (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null,
  player_id uuid not null,
  sessions_total int not null check (sessions_total between 1 and 200),
  price numeric(10, 2) not null check (price between 0 and 100000),
  started_on date not null default current_date,
  expires_on date,
  note text not null default '' check (char_length(note) <= 200),
  closed_at timestamptz,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  check (expires_on is null or expires_on >= started_on),
  foreign key (business_id, player_id) references public.coaching_player_links (business_id, player_id) on delete restrict
);
create index if not exists coaching_packages_player on public.coaching_packages (business_id, player_id, started_on);

create table if not exists public.coaching_package_uses (
  id uuid primary key default gen_random_uuid(),
  package_id uuid not null references public.coaching_packages (id) on delete restrict,
  player_id uuid not null,
  session_id uuid references public.coaching_sessions (id) on delete restrict,
  used_on date not null default current_date,
  created_at timestamptz not null default now()
);
create unique index if not exists coaching_package_uses_session on public.coaching_package_uses (session_id, player_id) where session_id is not null;
create index if not exists coaching_package_uses_package on public.coaching_package_uses (package_id);

alter table public.coaching_packages enable row level security;
alter table public.coaching_package_uses enable row level security;
revoke all on public.coaching_packages, public.coaching_package_uses from anon, authenticated;
-- reads and writes go through the functions below only

-- the day of a session in Israel
create or replace function public.studio_session_day(p_session uuid)
returns date language sql stable security definer set search_path = '' as $$
  select (s.starts_at at time zone 'Asia/Jerusalem')::date from public.coaching_sessions s where s.id = p_session
$$;

-- Punch the oldest open card with room, for one attended session. Internal.
create or replace function public.studio_punch_session(p_business uuid, p_player uuid, p_session uuid)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_day date := public.studio_session_day(p_session); v_pkg uuid;
begin
  if exists (select 1 from public.coaching_package_uses where session_id = p_session and player_id = p_player) then return null; end if;
  -- serialize punches of one trainee
  perform 1 from public.coaching_packages where business_id = p_business and player_id = p_player for update;
  select p.id into v_pkg from public.coaching_packages p
   where p.business_id = p_business and p.player_id = p_player and p.closed_at is null
     and p.started_on <= v_day and (p.expires_on is null or p.expires_on >= v_day)
     and (select count(*) from public.coaching_package_uses u where u.package_id = p.id) < p.sessions_total
   order by p.started_on, p.created_at limit 1;
  if v_pkg is null then return null; end if;
  insert into public.coaching_package_uses (package_id, player_id, session_id, used_on) values (v_pkg, p_player, p_session, v_day);
  return v_pkg;
end $$;

create or replace function public.studio_package_booking_trg() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.status = 'booked' and new.attendance in ('present', 'late') then
    perform public.studio_punch_session(new.business_id, new.player_id, new.session_id);
  else
    delete from public.coaching_package_uses where session_id = new.session_id and player_id = new.player_id;
  end if;
  return new;
end $$;
drop trigger if exists coaching_bookings_punch on public.coaching_bookings;
create trigger coaching_bookings_punch after insert or update of attendance, status on public.coaching_bookings
  for each row execute function public.studio_package_booking_trg();

-- 2. coach actions -----------------------------------------------------------------------------
create or replace function public.studio_is_owner(p_business uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.coaching_businesses where id = p_business and owner_id = auth.uid())
$$;

-- A new card. Sessions the trainee already attended since its start day, not yet covered, are punched on it.
create or replace function public.studio_add_package(p_business uuid, p_player uuid, p_sessions int, p_price numeric,
  p_started date, p_expires date, p_note text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_id uuid; r record;
begin
  if not public.studio_is_owner(p_business) or not public.coaching_link_active(p_business, p_player) then
    raise exception 'not authorized' using errcode = '42501';
  end if;
  insert into public.coaching_packages (business_id, player_id, sessions_total, price, started_on, expires_on, note)
  values (p_business, p_player, p_sessions, p_price, coalesce(p_started, current_date), p_expires, left(trim(coalesce(p_note, '')), 200))
  returning id into v_id;
  for r in
    select x.session_id from public.coaching_bookings x join public.coaching_sessions s on s.id = x.session_id
     where x.business_id = p_business and x.player_id = p_player and x.status = 'booked' and x.attendance in ('present', 'late')
       and (s.starts_at at time zone 'Asia/Jerusalem')::date >= coalesce(p_started, current_date)
       and not exists (select 1 from public.coaching_package_uses u where u.session_id = x.session_id and u.player_id = p_player)
     order by s.starts_at
  loop
    exit when public.studio_punch_session(p_business, p_player, r.session_id) is null;
  end loop;
  return v_id;
end $$;

-- Manual punch (+1) or undo the last manual punch (-1).
create or replace function public.studio_package_adjust(p_package uuid, p_add boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare p public.coaching_packages%rowtype; v_use uuid;
begin
  select * into p from public.coaching_packages where id = p_package for update;
  if not found or not public.studio_is_owner(p.business_id) then raise exception 'not authorized' using errcode = '42501'; end if;
  if p_add then
    if (select count(*) from public.coaching_package_uses where package_id = p_package) >= p.sessions_total then
      raise exception 'card full' using errcode = '23514';
    end if;
    insert into public.coaching_package_uses (package_id, player_id) values (p_package, p.player_id);
  else
    select id into v_use from public.coaching_package_uses where package_id = p_package and session_id is null
     order by created_at desc limit 1;
    if v_use is null then raise exception 'no manual punch' using errcode = '22023'; end if;
    delete from public.coaching_package_uses where id = v_use;
  end if;
end $$;

-- Close a card (stops punching). A card with no punches at all is removed instead (entered by mistake).
create or replace function public.studio_close_package(p_package uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare p public.coaching_packages%rowtype;
begin
  select * into p from public.coaching_packages where id = p_package for update;
  if not found or not public.studio_is_owner(p.business_id) then raise exception 'not authorized' using errcode = '42501'; end if;
  if not exists (select 1 from public.coaching_package_uses where package_id = p_package) then
    delete from public.coaching_packages where id = p_package;
  else
    update public.coaching_packages set closed_at = coalesce(closed_at, now()) where id = p_package;
  end if;
end $$;

-- 3. accounts ----------------------------------------------------------------------------------
-- One row per trainee of a business. Internal (callers check who may see it).
create or replace function public.studio_account_rows(p_business uuid, p_player uuid default null)
returns table (player_id uuid, charged numeric, paid numeric, balance numeric, uncovered int,
  sessions_left int, cards_open int, next_expiry date)
language sql stable security definer set search_path = '' as $$
  with links as (
    select l.player_id from public.coaching_player_links l
     where l.business_id = p_business and l.status = 'active' and (p_player is null or l.player_id = p_player)
  ), cards as (
    select k.player_id, k.price, k.closed_at, k.expires_on, k.sessions_total,
      (select count(*) from public.coaching_package_uses u where u.package_id = k.id)::int as used
    from public.coaching_packages k join links using (player_id) where k.business_id = p_business
  ), open_cards as (
    select * from cards where closed_at is null and used < sessions_total
      and (expires_on is null or expires_on >= (now() at time zone 'Asia/Jerusalem')::date)
  ), loose as (
    select x.player_id, count(*)::int as n,
      sum(coalesce(s.price, d.price, b.default_price, 0)) as amount
    from public.coaching_bookings x
    join links using (player_id)
    join public.coaching_sessions s on s.id = x.session_id
    join public.coaching_businesses b on b.id = x.business_id
    left join public.coaching_trainee_details d on d.business_id = x.business_id and d.player_id = x.player_id
    where x.business_id = p_business and x.status = 'booked' and x.attendance in ('present', 'late') and s.status <> 'cancelled'
      and not exists (select 1 from public.coaching_package_uses u where u.session_id = x.session_id and u.player_id = x.player_id)
    group by x.player_id
  ), pay as (
    select g.player_id, sum(g.amount) as amount from public.coaching_ledger g join links using (player_id)
     where g.business_id = p_business and g.kind = 'income' group by g.player_id
  )
  select l.player_id,
    coalesce((select sum(c.price) from cards c where c.player_id = l.player_id), 0) + coalesce(lo.amount, 0),
    coalesce(pa.amount, 0),
    coalesce((select sum(c.price) from cards c where c.player_id = l.player_id), 0) + coalesce(lo.amount, 0) - coalesce(pa.amount, 0),
    coalesce(lo.n, 0),
    coalesce((select sum(o.sessions_total - o.used) from open_cards o where o.player_id = l.player_id), 0)::int,
    (select count(*) from open_cards o where o.player_id = l.player_id)::int,
    (select min(o.expires_on) from open_cards o where o.player_id = l.player_id)
  from links l
  left join loose lo using (player_id)
  left join pay pa using (player_id)
$$;

-- The coach: every trainee's account (for "who owes" and "cards running out").
create or replace function public.studio_accounts(p_business uuid)
returns table (player_id uuid, charged numeric, paid numeric, balance numeric, uncovered int,
  sessions_left int, cards_open int, next_expiry date)
language sql stable security definer set search_path = '' as $$
  select * from public.studio_account_rows(p_business) where public.studio_is_owner(p_business)
$$;

-- The coach: one trainee's account and cards.
create or replace function public.studio_trainee_account(p_business uuid, p_player uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'account', (select to_jsonb(a) from public.studio_account_rows(p_business, p_player) a),
    'cards', coalesce((select jsonb_agg(jsonb_build_object(
        'id', k.id, 'sessions_total', k.sessions_total, 'price', k.price, 'started_on', k.started_on,
        'expires_on', k.expires_on, 'note', k.note, 'closed', k.closed_at is not null,
        'used', (select count(*) from public.coaching_package_uses u where u.package_id = k.id),
        'manual', (select count(*) from public.coaching_package_uses u where u.package_id = k.id and u.session_id is null))
        order by k.started_on desc, k.created_at desc)
      from public.coaching_packages k where k.business_id = p_business and k.player_id = p_player), '[]'::jsonb))
  where public.studio_is_owner(p_business) and public.coaching_link_active(p_business, p_player)
$$;

-- 4. the family: own child's cards and balance, per coach ---------------------------------------
create or replace function public.studio_family_account(p_player uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'business_name', b.name, 'balance', a.balance, 'sessions_left', a.sessions_left, 'cards_open', a.cards_open,
    'next_expiry', a.next_expiry,
    'card_total', (select k.sessions_total from public.coaching_packages k
                    where k.business_id = b.id and k.player_id = p_player and k.closed_at is null
                      and (select count(*) from public.coaching_package_uses u where u.package_id = k.id) < k.sessions_total
                    order by k.started_on, k.created_at limit 1))
    order by b.name), '[]'::jsonb)
  from public.coaching_player_links l
  join public.coaching_businesses b on b.id = l.business_id
  cross join lateral public.studio_account_rows(l.business_id, p_player) a
  where l.player_id = p_player and l.status = 'active' and auth.uid() is not null and public.is_player_parent_or_self(p_player)
    and (a.cards_open > 0 or a.balance <> 0 or exists (select 1 from public.coaching_packages k where k.business_id = b.id and k.player_id = p_player))
$$;

revoke all on function public.studio_session_day(uuid), public.studio_punch_session(uuid, uuid, uuid),
  public.studio_package_booking_trg(), public.studio_is_owner(uuid), public.studio_account_rows(uuid, uuid),
  public.studio_add_package(uuid, uuid, int, numeric, date, date, text), public.studio_package_adjust(uuid, boolean),
  public.studio_close_package(uuid), public.studio_accounts(uuid), public.studio_trainee_account(uuid, uuid),
  public.studio_family_account(uuid) from public, anon, authenticated;
grant execute on function public.studio_add_package(uuid, uuid, int, numeric, date, date, text), public.studio_package_adjust(uuid, boolean),
  public.studio_close_package(uuid), public.studio_accounts(uuid), public.studio_trainee_account(uuid, uuid),
  public.studio_family_account(uuid) to authenticated;

notify pgrst, 'reload schema';
commit;
