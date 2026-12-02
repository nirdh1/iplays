-- iplays studio — families pay the coach by Bit, PayBox or cash and report it; the coach confirms.
--
-- Run after 20261203100000_studio_admin_business.sql.
-- Rollback: supabase/rollback/20261203110000_studio_pay_reports.down.sql
-- Additive only: three columns with defaults, one new table, new functions. No existing row is changed.
--
-- iPlays never touches the money and cannot see whether a Bit or PayBox payment went through.
-- So a family's "I paid" is a REPORT: the coach gets a notice, and only when the coach confirms
-- it does it become an income row in coaching_ledger (and the balance changes).
--
--   1. coaching_businesses.pay_bit_phone, pay_paybox_url, pay_cash: what the coach accepts.
--   2. coaching_pay_reports: family reports (pending -> confirmed | rejected).
--   3. studio_family_pay_options(p_player): the coach's options + my pending reports.
--      studio_report_payment(...): family reports; the coach is notified.
--      studio_pay_reports(p_business): the coach's pending reports.
--      studio_decide_payment(p_report, p_ok, p_amount): confirm (writes the ledger) or reject;
--      the family is notified.

begin;

-- 1. what the coach accepts -----------------------------------------------------------------
alter table public.coaching_businesses
  add column if not exists pay_bit_phone text not null default '',
  add column if not exists pay_paybox_url text not null default '',
  add column if not exists pay_cash boolean not null default true;
alter table public.coaching_businesses drop constraint if exists coaching_businesses_pay_check;
alter table public.coaching_businesses add constraint coaching_businesses_pay_check check (
  char_length(pay_bit_phone) <= 20 and pay_bit_phone ~ '^[0-9+\- ]*$'
  and char_length(pay_paybox_url) <= 300 and (pay_paybox_url = '' or pay_paybox_url ~ '^https://'));
grant update (pay_bit_phone, pay_paybox_url, pay_cash) on public.coaching_businesses to authenticated;

-- 2. reports ----------------------------------------------------------------------------------
create table if not exists public.coaching_pay_reports (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null,
  player_id uuid not null,
  amount numeric(8, 2) not null check (amount > 0 and amount <= 10000),
  method text not null check (method in ('bit', 'paybox', 'cash')),
  note text not null default '' check (char_length(note) <= 200),
  status text not null default 'pending' check (status in ('pending', 'confirmed', 'rejected')),
  reported_by uuid references auth.users (id) on delete set null default auth.uid(),
  reported_at timestamptz not null default now(),
  decided_at timestamptz,
  ledger_id uuid, -- the coaching_ledger row written on confirm (no FK: the coach may delete that row)
  foreign key (business_id, player_id) references public.coaching_player_links (business_id, player_id) on delete restrict
);
create index if not exists coaching_pay_reports_business on public.coaching_pay_reports (business_id, status, reported_at desc);
create index if not exists coaching_pay_reports_player on public.coaching_pay_reports (player_id, reported_at desc);
alter table public.coaching_pay_reports enable row level security;
revoke all on public.coaching_pay_reports from anon, authenticated;

-- 3. functions --------------------------------------------------------------------------------
-- The family: how each coach of this child takes payment, the balance, and my open reports.
create or replace function public.studio_family_pay_options(p_player uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
      'business_id', b.id, 'business_name', b.name,
      'bit_phone', nullif(b.pay_bit_phone, ''), 'paybox_url', nullif(b.pay_paybox_url, ''), 'cash', b.pay_cash,
      'pending', (select coalesce(jsonb_agg(jsonb_build_object('id', r.id, 'amount', r.amount, 'method', r.method, 'reported_at', r.reported_at)
                    order by r.reported_at desc), '[]'::jsonb)
                    from public.coaching_pay_reports r where r.business_id = b.id and r.player_id = p_player and r.status = 'pending')
    ) order by b.name), '[]'::jsonb)
  from public.coaching_player_links l join public.coaching_businesses b on b.id = l.business_id
  where l.player_id = p_player and l.status = 'active'
    and auth.uid() is not null and public.is_player_parent_or_self(p_player)
$$;

create or replace function public.studio_report_payment(p_business uuid, p_player uuid, p_amount numeric, p_method text, p_note text default '')
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_id uuid; v_owner uuid; v_first text; v_label text;
begin
  if auth.uid() is null or not public.is_player_parent_or_self(p_player) or not public.coaching_link_active(p_business, p_player) then
    raise exception 'not authorized' using errcode = '42501';
  end if;
  if p_method not in ('bit', 'paybox', 'cash') then raise exception 'bad method' using errcode = '22023'; end if;
  if p_amount is null or p_amount <= 0 or p_amount > 10000 then raise exception 'bad amount' using errcode = '22023'; end if;
  if (select count(*) from public.coaching_pay_reports where player_id = p_player and business_id = p_business and status = 'pending') >= 5 then
    raise exception 'too many pending' using errcode = '22023';
  end if;
  insert into public.coaching_pay_reports (business_id, player_id, amount, method, note)
  values (p_business, p_player, round(p_amount, 2), p_method, left(trim(coalesce(p_note, '')), 200))
  returning id into v_id;
  select owner_id into v_owner from public.coaching_businesses where id = p_business;
  select first_name into v_first from public.players where id = p_player;
  v_label := case p_method when 'bit' then 'בביט' when 'paybox' then 'ב-PayBox' else 'במזומן' end;
  perform public.notify_users(array[v_owner], null, 'payment', 'דיווח על תשלום',
    'המשפחה של ' || v_first || ' דיווחה על תשלום של ₪' || rtrim(to_char(round(p_amount, 2), 'FM999999990.99'), '.') || ' ' || v_label || '. צריך לאשר.',
    '#studio/coach/money', v_id, null);
  return v_id;
end $$;

-- The family can take back a report the coach has not decided yet; the coach's notice goes too.
create or replace function public.studio_withdraw_payment(p_report uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare r public.coaching_pay_reports%rowtype;
begin
  select * into r from public.coaching_pay_reports where id = p_report for update;
  if not found or not public.is_player_parent_or_self(r.player_id) then raise exception 'not authorized' using errcode = '42501'; end if;
  if r.status <> 'pending' then raise exception 'already decided' using errcode = '22023'; end if;
  delete from public.coaching_pay_reports where id = p_report;
  delete from public.notification_outbox where kind = 'payment' and ref_id = p_report;
end $$;

-- The coach: reports waiting for a decision (and the last 20 decided).
create or replace function public.studio_pay_reports(p_business uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
      'id', r.id, 'player_id', r.player_id, 'first_name', p.first_name, 'last_name', p.last_name,
      'amount', r.amount, 'method', r.method, 'note', r.note, 'status', r.status,
      'reported_at', r.reported_at, 'decided_at', r.decided_at,
      'reporter', coalesce(nullif(pr.full_name, ''), '')
    ) order by (r.status = 'pending') desc, r.reported_at desc), '[]'::jsonb)
  from (select * from public.coaching_pay_reports x where x.business_id = p_business
          and (x.status = 'pending' or x.decided_at > now() - interval '60 days')
        order by (x.status = 'pending') desc, x.reported_at desc limit 50) r
  join public.players p on p.id = r.player_id
  left join public.profiles pr on pr.id = r.reported_by
  where exists (select 1 from public.coaching_businesses b where b.id = p_business and b.owner_id = auth.uid())
$$;

-- Confirm (optionally with the amount actually received) or reject.
create or replace function public.studio_decide_payment(p_report uuid, p_ok boolean, p_amount numeric default null)
returns void language plpgsql security definer set search_path = '' as $$
declare r public.coaching_pay_reports%rowtype; v_ledger uuid; v_amount numeric; v_first text;
begin
  select * into r from public.coaching_pay_reports where id = p_report for update;
  if not found or not exists (select 1 from public.coaching_businesses where id = r.business_id and owner_id = auth.uid()) then
    raise exception 'not authorized' using errcode = '42501';
  end if;
  if r.status <> 'pending' then raise exception 'already decided' using errcode = '22023'; end if;
  select first_name into v_first from public.players where id = r.player_id;
  if p_ok then
    v_amount := round(coalesce(p_amount, r.amount), 2);
    if v_amount <= 0 or v_amount > 10000 then raise exception 'bad amount' using errcode = '22023'; end if;
    insert into public.coaching_ledger (business_id, kind, category, amount, occurred_on, note, player_id, method)
    values (r.business_id, 'income', 'lesson', v_amount, (r.reported_at at time zone 'Asia/Jerusalem')::date,
            left('דיווח משפחה' || coalesce(nullif(' · ' || r.note, ' · '), ''), 200), r.player_id, r.method)
    returning id into v_ledger;
    update public.coaching_pay_reports set status = 'confirmed', decided_at = now(), ledger_id = v_ledger, amount = v_amount where id = p_report;
    perform public.notify_users(array(select g.user_id from public.player_guardians g where g.player_id = r.player_id and g.relation in ('parent', 'self')),
      null, 'payment', 'התשלום אושר', 'המאמן אישר תשלום של ₪' || rtrim(to_char(v_amount, 'FM999999990.99'), '.') || ' עבור ' || v_first,
      '#studio/family/home', p_report, null);
  else
    update public.coaching_pay_reports set status = 'rejected', decided_at = now() where id = p_report;
    perform public.notify_users(array(select g.user_id from public.player_guardians g where g.player_id = r.player_id and g.relation in ('parent', 'self')),
      null, 'payment', 'התשלום לא אושר', 'המאמן לא מצא את התשלום של ₪' || rtrim(to_char(r.amount, 'FM999999990.99'), '.') || ' עבור ' || v_first || '. כדאי לבדוק איתו.',
      '#studio/family/home', p_report, null);
  end if;
end $$;

revoke all on function public.studio_family_pay_options(uuid), public.studio_report_payment(uuid, uuid, numeric, text, text),
  public.studio_withdraw_payment(uuid), public.studio_pay_reports(uuid), public.studio_decide_payment(uuid, boolean, numeric)
  from public, anon, authenticated;
grant execute on function public.studio_family_pay_options(uuid), public.studio_report_payment(uuid, uuid, numeric, text, text),
  public.studio_withdraw_payment(uuid), public.studio_pay_reports(uuid), public.studio_decide_payment(uuid, boolean, numeric) to authenticated;

notify pgrst, 'reload schema';
commit;
