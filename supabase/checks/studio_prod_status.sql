-- Read-only: which studio SQL files already ran in this database. Changes nothing.
-- Each row looks for one thing that only that file creates. ok = false means: run that file.
-- Rows that are false come first.
select step, file, ok from (values
  ( 1, 'iplays-coaching-stabilize.sql',             exists (select 1 from pg_proc where proname = 'is_player_parent_or_self')),
  ( 2, 'iplays-studio-shells.sql',                  to_regclass('public.studio_pilot_users') is not null),
  ( 3, 'iplays-studio-pro.sql',                     exists (select 1 from pg_proc where proname = 'studio_roster')),
  ( 4, 'iplays-studio-dashboard.sql',               to_regclass('public.coaching_ledger') is not null),
  ( 5, 'iplays-studio-profile.sql',                 exists (select 1 from pg_proc where proname = 'studio_set_player_profile')),
  ( 6, 'iplays-studio-team-schedule.sql',           exists (select 1 from pg_proc where proname = 'studio_family_team_events')),
  ( 7, 'iplays-studio-coach-manage.sql',                   exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'coaching_businesses' and column_name = 'bio')),
  ( 8, 'iplays-studio-trainee-links.sql',                  exists (select 1 from pg_proc where proname = 'studio_trainee_family')),
  ( 9, 'iplays-studio-punch-cards.sql',                    to_regclass('public.coaching_packages') is not null),
  (10, 'iplays-studio-fixed-sessions.sql',                         to_regclass('public.coaching_series') is not null),
  (11, 'iplays-studio-rides.sql',                          to_regclass('public.coaching_ride_needs') is not null),
  (12, 'iplays-studio-booking.sql',                        exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'coaching_businesses' and column_name = 'cancel_hours')),
  (13, 'iplays-studio-messages.sql',           exists (select 1 from pg_proc where proname = 'studio_queue_all_reminders')),
  (14, 'iplays-studio-admin-overview.sql',                 exists (select 1 from pg_proc where proname = 'studio_admin_overview')),
  (15, 'iplays-studio-admin-business.sql',                 exists (select 1 from pg_proc where proname = 'studio_admin_business')),
  (16, 'iplays-studio-pay-reports.sql',                    exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'coaching_businesses' and column_name = 'pay_bit_phone')),
  (17, 'iplays-studio-trainee-games.sql',                  exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'coaching_player_links' and column_name = 'share_games')),
  (18, 'iplays-studio-coach-updates.sql',                  exists (select 1 from pg_proc where proname = 'studio_family_of')),
  (19, 'iplays-studio-body-metrics.sql',                   exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'coaching_player_links' and column_name = 'share_body')),
  (20, 'iplays-studio-training-plans.sql',                 to_regclass('public.coaching_plans') is not null),
  (21, 'iplays-studio-calendar-board.sql',                to_regclass('public.studio_player_events') is not null),
  (22, 'iplays-studio-club-staff.sql',                     to_regclass('public.coaching_staff') is not null),
  (23, 'iplays-studio-public-page-health.sql',           to_regclass('public.coaching_public_pages') is not null),
  (24, 'iplays-studio-event-kinds.sql',                    exists (select 1 from pg_constraint where conname = 'studio_player_events_kind_check' and pg_get_constraintdef(oid) like '%private%')),
  (25, 'iplays-israel-timezone.sql',          exists (select 1 from pg_db_role_setting r, unnest(r.setconfig) s
                                                  where r.setdatabase = (select oid from pg_database where datname = current_database())
                                                    and s = 'TimeZone=Asia/Jerusalem')),
  (26, 'iplays-studio-admin-users.sql',             exists (select 1 from pg_proc where proname = 'studio_admin_user')),
  (27, 'iplays-studio-plan-coupons.sql',            to_regclass('public.studio_coupons') is not null),
  (28, 'iplays-studio-series-coach.sql',            exists (select 1 from pg_proc where proname = 'studio_assign_coach_series')),
  (29, 'iplays-security-close-anon-rpcs.sql',       not has_function_privilege('anon', 'public.match_write_field(uuid,text,jsonb)', 'execute')),
  (30, 'iplays-studio-coach-bookings.sql',          exists (select 1 from pg_proc where proname = 'studio_coach_book')),
  (31, 'iplays-studio-series-open-signup.sql',      exists (select 1 from pg_proc where proname = 'studio_create_series' and prosrc like '%נפתח לרישום%')),
  (33, 'iplays-security-club-powers.sql',           pg_get_functiondef('public.adopt_team(uuid,uuid,uuid)'::regprocedure) like '%club not verified yet%'),
  (36, 'iplays-studio-price-list.sql',              to_regclass('public.coaching_price_cards') is not null),
  (37, 'iplays-coach-groups-manage.sql',            has_column_privilege('authenticated', 'public.coaching_groups', 'name', 'UPDATE')),
  (38, 'iplays-coach-cards-overview.sql',           exists (select 1 from pg_proc where proname = 'studio_business_cards')),
  (39, 'iplays-coach-library-sports.sql',           to_regclass('public.exercise_favorites') is not null),
  (40, 'iplays-coach-library-seed.sql',             exists (select 1 from public.exercises where id = 'c0ac4000-0000-4000-a000-0000000b0050')),
  (41, 'iplays-coach-builder-programs.sql',         to_regclass('public.coaching_programs') is not null),
  (42, 'iplays-club-request-notify.sql',           exists (select 1 from pg_trigger where tgname = 'clubs_notify_request')),
  (43, 'iplays-parent-join-no-approval.sql',       position('user decision 2026-12-09' in pg_get_functiondef('public.request_join_with_child(uuid,uuid,text)'::regprocedure)) > 0),
  (44, 'iplays-unverified-club-not-team-staff.sql', position('verified' in pg_get_functiondef('public.team_staff_ids(uuid)'::regprocedure)) > 0)
) t(step, file, ok)
order by ok, step;
