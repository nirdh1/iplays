-- iPlays is an Israeli app: "today" in SQL must be Israel's today.
--
-- Until now the database ran in UTC, so between 00:00 and 02:00 (03:00 in summer) Israel time
-- current_date was still yesterday. Entering a body measurement, a goal or a stat for "today"
-- then failed with 'date in the future', and defaults such as occurred_on / used_on got
-- yesterday's date.
--
-- The fix is one setting: the database's default time zone. It changes only how dates are read
-- (current_date, timestamptz -> date, the text form of times). Stored times (timestamptz) are
-- absolute and do not move. Every query that already says "at time zone 'Asia/Jerusalem'" gives
-- the same answer as before. New connections pick it up; open ones keep UTC until they reconnect.
--
-- Rollback: supabase/rollback/20261203200000_israel_timezone.down.sql (back to UTC).
do $$
begin
  execute format('alter database %I set timezone to %L', current_database(), 'Asia/Jerusalem');
end $$;

-- this session too, so anything run right after in the same editor tab agrees
set timezone to 'Asia/Jerusalem';
