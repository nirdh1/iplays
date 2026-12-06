-- The database default time zone is Israel, so a new connection's "today" is Israel's today.
do $$
declare
  v text;
begin
  select s into v
    from pg_db_role_setting r, unnest(r.setconfig) s
   where r.setdatabase = (select oid from pg_database where datname = current_database())
     and r.setrole = 0 and s like 'TimeZone=%';
  if v is distinct from 'TimeZone=Asia/Jerusalem' then
    raise exception 'database time zone is %, expected Asia/Jerusalem', coalesce(v, 'unset');
  end if;
end $$;

-- a connection that follows the database default: current_date is Israel's date at any hour
set timezone to 'Asia/Jerusalem';
do $$
begin
  if current_date <> (now() at time zone 'Asia/Jerusalem')::date then
    raise exception 'current_date is not Israel''s date';
  end if;
  -- 00:30 Israel on 3 Dec is 22:30 UTC on 2 Dec: the date read must be 3 Dec
  if ('2026-12-02 22:30:00+00'::timestamptz)::date <> date '2026-12-03' then
    raise exception 'late-night time read as the UTC date';
  end if;
  -- explicit "at time zone" answers do not change
  if ('2026-12-02 22:30:00+00'::timestamptz at time zone 'Asia/Jerusalem')::date <> date '2026-12-03' then
    raise exception 'explicit conversion changed';
  end if;
end $$;
