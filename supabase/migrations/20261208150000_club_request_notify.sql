-- iPlays — tell the platform admins (bell + phone push) when a club starts waiting for approval
-- (user ask 2026-12-08). The app also shows a banner to the Super Admin until every request is handled.
-- Additive: one trigger function + one trigger on clubs. Uses the existing 'team_claim' notification kind.
begin;

create or replace function public.notify_club_request()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.status = 'pending_verification' and new.archived_at is null
     and (tg_op = 'INSERT' or old.status is distinct from 'pending_verification') then
    perform notify_users(
      (select coalesce(array_agg(user_id), '{}') from platform_admins),
      null, 'team_claim', 'מועדון חדש מחכה לאישור',
      concat_ws(' · ', new.name, nullif(new.city, '')),
      '#clubrequests', new.id, null);
  end if;
  return new;
end;
$$;

revoke all on function public.notify_club_request() from public, anon, authenticated;

drop trigger if exists clubs_notify_request on public.clubs;
create trigger clubs_notify_request
  after insert or update of status on public.clubs
  for each row execute function public.notify_club_request();

commit;
