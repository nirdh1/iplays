#!/usr/bin/env bash
# Concurrency check for set_coaching_booking: 30 parents book a 10-seat session at the
# same moment; exactly 10 bookings must exist. Usage: DB=<db> supabase/tests/test_private_coaching_race.sh
set -euo pipefail
DB=${DB:-iplays_all}
q() { psql -q -X -v ON_ERROR_STOP=1 -d "$DB" "$@"; }
q <<'SQL'
insert into auth.users (id, email) select ('d0000000-0000-4000-8000-' || lpad(g::text, 12, '0'))::uuid, 'race' || g || '@test.invalid' from generate_series(1, 31) g;
insert into players (id, first_name, birth_year) select ('d1000000-0000-4000-8000-' || lpad(g::text, 12, '0'))::uuid, 'race' || g, 2015 from generate_series(1, 30) g;
insert into player_guardians (player_id, user_id, relation) select ('d1000000-0000-4000-8000-' || lpad(g::text, 12, '0'))::uuid, ('d0000000-0000-4000-8000-' || lpad(g::text, 12, '0'))::uuid, 'parent' from generate_series(1, 30) g;
insert into coaching_businesses (id, owner_id, name) values ('d2000000-0000-4000-8000-000000000001', 'd0000000-0000-4000-8000-000000000031', 'race');
insert into coaching_player_links (business_id, player_id, approved_by) select 'd2000000-0000-4000-8000-000000000001', ('d1000000-0000-4000-8000-' || lpad(g::text, 12, '0'))::uuid, ('d0000000-0000-4000-8000-' || lpad(g::text, 12, '0'))::uuid from generate_series(1, 30) g;
insert into coaching_sessions (id, business_id, title, starts_at, ends_at, venue, capacity) values ('d3000000-0000-4000-8000-000000000001', 'd2000000-0000-4000-8000-000000000001', 'race', now() + interval '1 day', now() + interval '1 day 1 hour', 'v', 10);
SQL
for g in $(seq 1 30); do
  n=$(printf '%012d' "$g")
  psql -q -X -d "$DB" -c "begin; set local role authenticated; set local request.jwt.claim.sub='d0000000-0000-4000-8000-$n'; select set_coaching_booking('d3000000-0000-4000-8000-000000000001','d1000000-0000-4000-8000-$n',true); commit;" >/dev/null 2>&1 &
done
wait
n=$(psql -tAX -d "$DB" -c "select count(*) from coaching_bookings where session_id='d3000000-0000-4000-8000-000000000001' and status='booked'")
q -c "delete from coaching_bookings where business_id='d2000000-0000-4000-8000-000000000001'" >/dev/null
if [ "$n" != "10" ]; then echo "RACE FAILED: $n bookings for 10 seats"; exit 1; fi
echo "race test passed: 30 concurrent bookings, 10 seats, $n booked"
