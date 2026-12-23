#!/usr/bin/env bash
# Applies EVERY migration from zero, in file-name order (the order Supabase uses),
# then runs the private coaching tests, the booking race test, and the rollback
# of the newest coaching migration followed by a re-apply.
# run.sh keeps the older feature tests; this script catches migrations that
# run.sh does not list. Usage: PGHOST=... PGPORT=... PGUSER=postgres supabase/tests/run_all.sh
set -euo pipefail
cd "$(dirname "$0")/../.."
export DB=iplays_all
# roles are cluster-wide: drop the other test database too so they can be recreated
psql -q -X -d postgres -c "drop database if exists iplays_test" -c "drop database if exists $DB" -c "create database $DB"
run() { psql -q -X -v ON_ERROR_STOP=1 -o /dev/null -d $DB -f "$1"; }
for r in anon authenticated service_role; do psql -q -X -d postgres -c "drop role if exists $r" 2>/dev/null || true; done
run supabase/tests/supabase_shim.sql
n=0
for m in $(ls supabase/migrations/*.sql | sort); do run "$m"; n=$((n + 1)); done
echo "applied $n migrations from zero"
psql -q -X -v ON_ERROR_STOP=1 -o /dev/null -d $DB -f supabase/tests/test_private_coaching.sql
bash supabase/tests/test_private_coaching_race.sh
run supabase/rollback/20261130180000_coaching_stabilize.down.sql
run supabase/migrations/20261130180000_coaching_stabilize.sql
psql -q -X -v ON_ERROR_STOP=1 -o /dev/null -d $DB -f supabase/tests/test_private_coaching.sql
psql -q -X -v ON_ERROR_STOP=1 -o /dev/null -d $DB -f supabase/tests/test_studio_pro.sql
run supabase/rollback/20261130200000_studio_pro.down.sql
run supabase/migrations/20261130200000_studio_pro.sql
psql -q -X -v ON_ERROR_STOP=1 -o /dev/null -d $DB -f supabase/tests/test_studio_pro.sql
psql -q -X -v ON_ERROR_STOP=1 -o /dev/null -d $DB -f supabase/tests/test_studio_dashboard.sql
run supabase/rollback/20261130210000_studio_dashboard.down.sql
run supabase/migrations/20261130210000_studio_dashboard.sql
psql -q -X -v ON_ERROR_STOP=1 -o /dev/null -d $DB -f supabase/tests/test_studio_dashboard.sql
psql -q -X -v ON_ERROR_STOP=1 -o /dev/null -d $DB -f supabase/tests/test_studio_profile.sql
run supabase/rollback/20261201100000_studio_profile.down.sql
run supabase/migrations/20261201100000_studio_profile.sql
psql -q -X -v ON_ERROR_STOP=1 -o /dev/null -d $DB -f supabase/tests/test_studio_profile.sql
psql -q -X -v ON_ERROR_STOP=1 -o /dev/null -d $DB -f supabase/tests/test_studio_team_schedule.sql
run supabase/rollback/20261201120000_studio_team_schedule.down.sql
run supabase/migrations/20261201120000_studio_team_schedule.sql
psql -q -X -v ON_ERROR_STOP=1 -o /dev/null -d $DB -f supabase/tests/test_studio_team_schedule.sql
# the dashboard round trip above recreates coaching_ledger: apply this migration again first
run supabase/migrations/20261202100000_studio_coach_manage.sql
psql -q -X -v ON_ERROR_STOP=1 -o /dev/null -d $DB -f supabase/tests/test_studio_coach_manage.sql
run supabase/rollback/20261202100000_studio_coach_manage.down.sql
run supabase/migrations/20261202100000_studio_coach_manage.sql
psql -q -X -v ON_ERROR_STOP=1 -o /dev/null -d $DB -f supabase/tests/test_studio_coach_manage.sql
# the coach-manage round trip above restored the older functions: apply this migration again first
run supabase/migrations/20261202120000_studio_trainee_links.sql
psql -q -X -v ON_ERROR_STOP=1 -o /dev/null -d $DB -f supabase/tests/test_studio_trainee_links.sql
run supabase/rollback/20261202120000_studio_trainee_links.down.sql
psql -q -X -v ON_ERROR_STOP=1 -o /dev/null -d $DB -f supabase/tests/test_studio_coach_manage.sql
run supabase/migrations/20261202120000_studio_trainee_links.sql
psql -q -X -v ON_ERROR_STOP=1 -o /dev/null -d $DB -f supabase/tests/test_studio_trainee_links.sql
run supabase/migrations/20261202140000_studio_packages.sql
psql -q -X -v ON_ERROR_STOP=1 -o /dev/null -d $DB -f supabase/tests/test_studio_packages.sql
run supabase/rollback/20261202140000_studio_packages.down.sql
run supabase/migrations/20261202140000_studio_packages.sql
psql -q -X -v ON_ERROR_STOP=1 -o /dev/null -d $DB -f supabase/tests/test_studio_packages.sql
psql -q -X -v ON_ERROR_STOP=1 -o /dev/null -d $DB -f supabase/tests/test_studio_series.sql
run supabase/rollback/20261202160000_studio_series.down.sql
run supabase/migrations/20261202160000_studio_series.sql
psql -q -X -v ON_ERROR_STOP=1 -o /dev/null -d $DB -f supabase/tests/test_studio_series.sql
psql -q -X -v ON_ERROR_STOP=1 -o /dev/null -d $DB -f supabase/tests/test_studio_rides.sql
run supabase/rollback/20261202180000_studio_rides.down.sql
run supabase/migrations/20261202180000_studio_rides.sql
psql -q -X -v ON_ERROR_STOP=1 -o /dev/null -d $DB -f supabase/tests/test_studio_rides.sql
# the packages round trip above restored the older card functions: apply this migration again first
run supabase/migrations/20261202200000_studio_booking.sql
psql -q -X -v ON_ERROR_STOP=1 -o /dev/null -d $DB -f supabase/tests/test_studio_booking.sql
run supabase/rollback/20261202200000_studio_booking.down.sql
psql -q -X -v ON_ERROR_STOP=1 -o /dev/null -d $DB -f supabase/tests/test_studio_packages.sql
run supabase/migrations/20261202200000_studio_booking.sql
psql -q -X -v ON_ERROR_STOP=1 -o /dev/null -d $DB -f supabase/tests/test_studio_booking.sql
psql -q -X -v ON_ERROR_STOP=1 -o /dev/null -d $DB -f supabase/tests/test_studio_packages.sql
run supabase/migrations/20261202220000_studio_messages.sql
psql -q -X -v ON_ERROR_STOP=1 -o /dev/null -d $DB -f supabase/tests/test_studio_messages.sql
run supabase/rollback/20261202220000_studio_messages.down.sql
run supabase/migrations/20261202220000_studio_messages.sql
psql -q -X -v ON_ERROR_STOP=1 -o /dev/null -d $DB -f supabase/tests/test_studio_messages.sql
psql -q -X -v ON_ERROR_STOP=1 -o /dev/null -d $DB -f supabase/tests/test_studio_admin_overview.sql
run supabase/rollback/20261203090000_studio_admin_overview.down.sql
run supabase/migrations/20261203090000_studio_admin_overview.sql
psql -q -X -v ON_ERROR_STOP=1 -o /dev/null -d $DB -f supabase/tests/test_studio_admin_overview.sql
run supabase/rollback/20261203100000_studio_admin_business.down.sql
run supabase/migrations/20261203100000_studio_admin_business.sql
psql -q -X -v ON_ERROR_STOP=1 -o /dev/null -d $DB -f supabase/tests/test_studio_admin_overview.sql
# the round trips above re-grant coaching_businesses columns without the pay_* ones: apply again first
run supabase/migrations/20261203110000_studio_pay_reports.sql
psql -q -X -v ON_ERROR_STOP=1 -o /dev/null -d $DB -f supabase/tests/test_studio_pay_reports.sql
run supabase/rollback/20261203110000_studio_pay_reports.down.sql
run supabase/migrations/20261203110000_studio_pay_reports.sql
psql -q -X -v ON_ERROR_STOP=1 -o /dev/null -d $DB -f supabase/tests/test_studio_pay_reports.sql
psql -q -X -v ON_ERROR_STOP=1 -o /dev/null -d $DB -f supabase/tests/test_studio_trainee_games.sql
run supabase/rollback/20261203120000_studio_trainee_games.down.sql
run supabase/migrations/20261203120000_studio_trainee_games.sql
psql -q -X -v ON_ERROR_STOP=1 -o /dev/null -d $DB -f supabase/tests/test_studio_trainee_games.sql
# the round trips above recreate coaching_packages (and its trigger is gone): apply again first
run supabase/migrations/20261203130000_studio_coach_updates.sql
psql -q -X -v ON_ERROR_STOP=1 -o /dev/null -d $DB -f supabase/tests/test_studio_coach_updates.sql
run supabase/rollback/20261203130000_studio_coach_updates.down.sql
run supabase/migrations/20261203130000_studio_coach_updates.sql
psql -q -X -v ON_ERROR_STOP=1 -o /dev/null -d $DB -f supabase/tests/test_studio_coach_updates.sql
# the round trips above reset player_measurements' policy and add_body_measurement: apply again first
run supabase/migrations/20261203140000_studio_body_metrics.sql
psql -q -X -v ON_ERROR_STOP=1 -o /dev/null -d $DB -f supabase/tests/test_studio_body_metrics.sql
run supabase/rollback/20261203140000_studio_body_metrics.down.sql
run supabase/migrations/20261203140000_studio_body_metrics.sql
psql -q -X -v ON_ERROR_STOP=1 -o /dev/null -d $DB -f supabase/tests/test_studio_body_metrics.sql
psql -q -X -v ON_ERROR_STOP=1 -o /dev/null -d $DB -f supabase/tests/test_studio_training_plans.sql
run supabase/rollback/20261203150000_studio_training_plans.down.sql
run supabase/migrations/20261203150000_studio_training_plans.sql
psql -q -X -v ON_ERROR_STOP=1 -o /dev/null -d $DB -f supabase/tests/test_studio_training_plans.sql
psql -q -X -v ON_ERROR_STOP=1 -o /dev/null -d $DB -f supabase/tests/test_studio_calendar_events.sql
run supabase/rollback/20261203160000_studio_calendar_events.down.sql
run supabase/migrations/20261203160000_studio_calendar_events.sql
psql -q -X -v ON_ERROR_STOP=1 -o /dev/null -d $DB -f supabase/tests/test_studio_calendar_events.sql
# the round trips above reset the session and plan functions to owner-only: apply again first
run supabase/migrations/20261203170000_studio_club_staff.sql
psql -q -X -v ON_ERROR_STOP=1 -o /dev/null -d $DB -f supabase/tests/test_studio_club_staff.sql
run supabase/rollback/20261203170000_studio_club_staff.down.sql
run supabase/migrations/20261203170000_studio_club_staff.sql
psql -q -X -v ON_ERROR_STOP=1 -o /dev/null -d $DB -f supabase/tests/test_studio_club_staff.sql
psql -q -X -v ON_ERROR_STOP=1 -o /dev/null -d $DB -f supabase/tests/test_studio_public_page_health.sql
run supabase/rollback/20261203180000_studio_public_page_health.down.sql
run supabase/migrations/20261203180000_studio_public_page_health.sql
psql -q -X -v ON_ERROR_STOP=1 -o /dev/null -d $DB -f supabase/tests/test_studio_public_page_health.sql
psql -q -X -v ON_ERROR_STOP=1 -o /dev/null -d $DB -f supabase/tests/test_studio_event_kinds.sql
run supabase/rollback/20261203190000_studio_event_kinds.down.sql
psql -q -X -v ON_ERROR_STOP=1 -o /dev/null -d $DB -f supabase/tests/test_studio_calendar_events.sql
run supabase/migrations/20261203190000_studio_event_kinds.sql
psql -q -X -v ON_ERROR_STOP=1 -o /dev/null -d $DB -f supabase/tests/test_studio_event_kinds.sql
psql -q -X -v ON_ERROR_STOP=1 -o /dev/null -d $DB -f supabase/tests/test_israel_timezone.sql
run supabase/rollback/20261203200000_israel_timezone.down.sql
run supabase/migrations/20261203200000_israel_timezone.sql
psql -q -X -v ON_ERROR_STOP=1 -o /dev/null -d $DB -f supabase/tests/test_israel_timezone.sql
psql -q -X -v ON_ERROR_STOP=1 -o /dev/null -d $DB -f supabase/tests/test_studio_admin_users.sql
run supabase/rollback/20261203210000_studio_admin_users.down.sql
run supabase/migrations/20261203210000_studio_admin_users.sql
psql -q -X -v ON_ERROR_STOP=1 -o /dev/null -d $DB -f supabase/tests/test_studio_admin_users.sql
psql -q -X -v ON_ERROR_STOP=1 -o /dev/null -d $DB -f supabase/tests/test_studio_plan_coupons.sql
run supabase/rollback/20261206120000_studio_plan_coupons.down.sql
run supabase/migrations/20261206120000_studio_plan_coupons.sql
psql -q -X -v ON_ERROR_STOP=1 -o /dev/null -d $DB -f supabase/tests/test_studio_plan_coupons.sql
# the plan-coupons rollback cycle drops the trial columns: apply the trial migration again first (idempotent)
run supabase/migrations/20261207100000_studio_coach_trial.sql
psql -q -X -v ON_ERROR_STOP=1 -o /dev/null -d $DB -f supabase/tests/test_studio_coach_trial.sql
run supabase/rollback/20261207100000_studio_coach_trial.down.sql
psql -q -X -v ON_ERROR_STOP=1 -o /dev/null -d $DB -f supabase/tests/test_studio_plan_coupons.sql
run supabase/migrations/20261207100000_studio_coach_trial.sql
psql -q -X -v ON_ERROR_STOP=1 -o /dev/null -d $DB -f supabase/tests/test_studio_coach_trial.sql
psql -q -X -v ON_ERROR_STOP=1 -o /dev/null -d $DB -f supabase/tests/test_studio_plan_coupons.sql
# earlier rollback cycles recreate coaching_series without its new column: apply again first (idempotent)
run supabase/migrations/20261206140000_studio_series_coach.sql
psql -q -X -v ON_ERROR_STOP=1 -o /dev/null -d $DB -f supabase/tests/test_studio_series_coach.sql
run supabase/rollback/20261206140000_studio_series_coach.down.sql
run supabase/migrations/20261206140000_studio_series_coach.sql
psql -q -X -v ON_ERROR_STOP=1 -o /dev/null -d $DB -f supabase/tests/test_studio_series_coach.sql
psql -q -X -v ON_ERROR_STOP=1 -o /dev/null -d $DB -f supabase/tests/test_studio_coach_bookings.sql
run supabase/rollback/20261206150000_studio_coach_bookings.down.sql
run supabase/migrations/20261206150000_studio_coach_bookings.sql
psql -q -X -v ON_ERROR_STOP=1 -o /dev/null -d $DB -f supabase/tests/test_studio_coach_bookings.sql
# the studio_series rollback cycle above restores the older studio_create_series: apply again first
run supabase/migrations/20261206160000_studio_series_open_signup.sql
psql -q -X -v ON_ERROR_STOP=1 -o /dev/null -d $DB -f supabase/tests/test_studio_series_open_signup.sql
run supabase/rollback/20261206160000_studio_series_open_signup.down.sql
psql -q -X -v ON_ERROR_STOP=1 -o /dev/null -d $DB -f supabase/tests/test_studio_series.sql
run supabase/migrations/20261206160000_studio_series_open_signup.sql
psql -q -X -v ON_ERROR_STOP=1 -o /dev/null -d $DB -f supabase/tests/test_studio_series_open_signup.sql
psql -q -X -v ON_ERROR_STOP=1 -o /dev/null -d $DB -f supabase/tests/test_studio_series.sql
psql -q -X -v ON_ERROR_STOP=1 -o /dev/null -d $DB -f supabase/tests/test_security_anon_rpcs.sql
run supabase/rollback/20261206190000_security_close_anon_rpcs.down.sql
run supabase/migrations/20261206190000_security_close_anon_rpcs.sql
psql -q -X -v ON_ERROR_STOP=1 -o /dev/null -d $DB -f supabase/tests/test_security_anon_rpcs.sql
psql -q -X -v ON_ERROR_STOP=1 -o /dev/null -d $DB -f supabase/tests/test_studio_peer_rhythm.sql
run supabase/rollback/20261203185500_studio_peer_rhythm.down.sql
run supabase/migrations/20261203185500_studio_peer_rhythm.sql
psql -q -X -v ON_ERROR_STOP=1 -o /dev/null -d $DB -f supabase/tests/test_studio_peer_rhythm.sql
psql -q -X -v ON_ERROR_STOP=1 -o /dev/null -d $DB -f supabase/tests/test_security_club_powers.sql
run supabase/rollback/20261206210000_security_club_powers.down.sql
run supabase/migrations/20261206210000_security_club_powers.sql
psql -q -X -v ON_ERROR_STOP=1 -o /dev/null -d $DB -f supabase/tests/test_security_club_powers.sql
psql -q -X -v ON_ERROR_STOP=1 -o /dev/null -d $DB -f supabase/tests/test_club_approval_os.sql
run supabase/rollback/20261207120000_club_approval_os.down.sql
run supabase/migrations/20261207120000_club_approval_os.sql
psql -q -X -v ON_ERROR_STOP=1 -o /dev/null -d $DB -f supabase/tests/test_club_approval_os.sql
# the public-page rollback cycle above restores the older studio_public_coach: apply again first
run supabase/migrations/20261207160000_studio_price_list.sql
psql -q -X -v ON_ERROR_STOP=1 -o /dev/null -d $DB -f supabase/tests/test_studio_price_list.sql
run supabase/rollback/20261207160000_studio_price_list.down.sql
psql -q -X -v ON_ERROR_STOP=1 -o /dev/null -d $DB -f supabase/tests/test_studio_public_page_health.sql
run supabase/migrations/20261207160000_studio_price_list.sql
psql -q -X -v ON_ERROR_STOP=1 -o /dev/null -d $DB -f supabase/tests/test_studio_price_list.sql
# coach upgrade: apply again (the rollback cycles above restore older plan/library functions), test,
# then a rollback + re-apply round trip of the newest migrations
for m in 20261208100000_coach_groups_manage 20261208110000_coach_cards_overview 20261208120000_coach_library_sports \
         20261208130000_coach_library_seed 20261208140000_coach_builder_programs; do run supabase/migrations/$m.sql; done
psql -q -X -v ON_ERROR_STOP=1 -o /dev/null -d $DB -f supabase/tests/test_coach_upgrade.sql
run supabase/rollback/20261208140000_coach_builder_programs.down.sql
run supabase/rollback/20261208130000_coach_library_seed.down.sql
run supabase/migrations/20261208130000_coach_library_seed.sql
run supabase/migrations/20261208140000_coach_builder_programs.sql
psql -q -X -v ON_ERROR_STOP=1 -o /dev/null -d $DB -f supabase/tests/test_coach_upgrade.sql
# platform admins hear about new club requests
run supabase/migrations/20261208150000_club_request_notify.sql
psql -q -X -v ON_ERROR_STOP=1 -o /dev/null -d $DB -f supabase/tests/test_club_request_notify.sql
run supabase/rollback/20261208150000_club_request_notify.down.sql
run supabase/migrations/20261208150000_club_request_notify.sql
# parents join a team without approval
# the 2026-12-09 rule was superseded on 2026-12-23: test it with the newer migration rolled back
run supabase/rollback/20261223120000_join_approval_by_team.down.sql
psql -q -X -v ON_ERROR_STOP=1 -o /dev/null -d $DB -f supabase/tests/test_parent_join_no_approval.sql
run supabase/rollback/20261209100000_parent_join_no_approval.down.sql
run supabase/migrations/20261209100000_parent_join_no_approval.sql
psql -q -X -v ON_ERROR_STOP=1 -o /dev/null -d $DB -f supabase/tests/test_parent_join_no_approval.sql
run supabase/migrations/20261223120000_join_approval_by_team.sql
# a club iPlays has not approved is not team staff
psql -q -X -v ON_ERROR_STOP=1 -o /dev/null -d $DB -f supabase/tests/test_unverified_club_not_team_staff.sql
run supabase/rollback/20261209110000_unverified_club_not_team_staff.down.sql
run supabase/migrations/20261209110000_unverified_club_not_team_staff.sql
psql -q -X -v ON_ERROR_STOP=1 -o /dev/null -d $DB -f supabase/tests/test_unverified_club_not_team_staff.sql
# Super Admin edits / closes a coach business (apply again: the admin-users round trip above restores studio_admin_user)
run supabase/migrations/20261209120000_admin_business_edit_close.sql
psql -q -X -v ON_ERROR_STOP=1 -o /dev/null -d $DB -f supabase/tests/test_admin_business_edit_close.sql
run supabase/rollback/20261209120000_admin_business_edit_close.down.sql
run supabase/migrations/20261209120000_admin_business_edit_close.sql
psql -q -X -v ON_ERROR_STOP=1 -o /dev/null -d $DB -f supabase/tests/test_admin_business_edit_close.sql
# coach is notified when a trainee joins through his link
psql -q -X -v ON_ERROR_STOP=1 -o /dev/null -d $DB -f supabase/tests/test_coach_new_trainee_notify.sql
run supabase/rollback/20261209130000_coach_new_trainee_notify.down.sql
run supabase/migrations/20261209130000_coach_new_trainee_notify.sql
psql -q -X -v ON_ERROR_STOP=1 -o /dev/null -d $DB -f supabase/tests/test_coach_new_trainee_notify.sql
psql -q -X -v ON_ERROR_STOP=1 -o /dev/null -d $DB -f supabase/tests/test_coach_assistant_usage.sql
run supabase/rollback/20261218100000_coach_assistant_usage.down.sql
run supabase/migrations/20261218100000_coach_assistant_usage.sql
psql -q -X -v ON_ERROR_STOP=1 -o /dev/null -d $DB -f supabase/tests/test_coach_assistant_usage.sql
# store apps: native push tokens + account deletion
psql -q -X -v ON_ERROR_STOP=1 -o /dev/null -d $DB -f supabase/tests/test_app_store_readiness.sql
run supabase/rollback/20261208200000_app_store_readiness.down.sql
run supabase/migrations/20261208200000_app_store_readiness.sql
psql -q -X -v ON_ERROR_STOP=1 -o /dev/null -d $DB -f supabase/tests/test_app_store_readiness.sql
# admin overview: who is behind each activity tile
psql -q -X -v ON_ERROR_STOP=1 -o /dev/null -d $DB -f supabase/tests/test_studio_admin_activity_list.sql
run supabase/rollback/20261220100000_studio_admin_activity_list.down.sql
run supabase/migrations/20261220100000_studio_admin_activity_list.sql
psql -q -X -v ON_ERROR_STOP=1 -o /dev/null -d $DB -f supabase/tests/test_studio_admin_activity_list.sql
# finance lookups answer only the family or finance staff
psql -q -X -v ON_ERROR_STOP=1 -o /dev/null -d $DB -f supabase/tests/test_security_finance_lookups.sql
run supabase/rollback/20261223100000_security_finance_lookups.down.sql
run supabase/migrations/20261223100000_security_finance_lookups.sql
psql -q -X -v ON_ERROR_STOP=1 -o /dev/null -d $DB -f supabase/tests/test_security_finance_lookups.sql
# signed-in-only functions closed to signed-out visitors (the rollback cycles above recreate some of
# them with default grants, so apply again before the first check)
run supabase/rollback/20261223110000_security_signed_in_helpers.down.sql
run supabase/migrations/20261223110000_security_signed_in_helpers.sql
psql -q -X -v ON_ERROR_STOP=1 -o /dev/null -d $DB -f supabase/tests/test_security_signed_in_helpers.sql
# join approval: staff, else a parent already in the team
psql -q -X -v ON_ERROR_STOP=1 -o /dev/null -d $DB -f supabase/tests/test_join_approval_by_team.sql
run supabase/rollback/20261223120000_join_approval_by_team.down.sql
run supabase/migrations/20261223120000_join_approval_by_team.sql
psql -q -X -v ON_ERROR_STOP=1 -o /dev/null -d $DB -f supabase/tests/test_join_approval_by_team.sql
# admin alerts: new users / coaching businesses, admin_attention()
psql -q -X -v ON_ERROR_STOP=1 -o /dev/null -d $DB -f supabase/tests/test_admin_attention_alerts.sql
run supabase/rollback/20261223130000_admin_attention_alerts.down.sql
run supabase/migrations/20261223130000_admin_attention_alerts.sql
psql -q -X -v ON_ERROR_STOP=1 -o /dev/null -d $DB -f supabase/tests/test_admin_attention_alerts.sql
# coach invite preview before sign-in
psql -q -X -v ON_ERROR_STOP=1 -o /dev/null -d $DB -f supabase/tests/test_studio_invite_preview.sql
run supabase/rollback/20261223210000_studio_invite_preview.down.sql
run supabase/migrations/20261223210000_studio_invite_preview.sql
psql -q -X -v ON_ERROR_STOP=1 -o /dev/null -d $DB -f supabase/tests/test_studio_invite_preview.sql
echo "ALL MIGRATIONS AND COACHING TESTS PASSED"
