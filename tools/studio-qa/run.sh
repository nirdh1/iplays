#!/usr/bin/env bash
# End-to-end QA of the studio (coach + family) against a local Postgres with every migration.
# Needs: a local Postgres (PGHOST/PGPORT/PGUSER), Playwright, and `npm install pg` in this folder.
# Steps: all migrations + tests (run_all.sh), a fresh QA database with seed data, a build that
# points at http://stg.local (served by rest.cjs, a small PostgREST stand-in that runs every
# request as role "authenticated" so RLS and grants apply), then the scripts.
# Never point this at production.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
cd "$ROOT"
# the QA database holds grants to the shim roles that run_all.sh recreates: drop it first
psql -q -d postgres -c "drop database if exists iplays_qa"
bash supabase/tests/run_all.sh
psql -q -d postgres -c "drop database if exists iplays_qa" -c "create database iplays_qa template iplays_all"
reseed() { psql -q -d postgres -c "drop database if exists iplays_qa" -c "create database iplays_qa template iplays_all"; psql -q -d iplays_qa -f "$ROOT/tools/studio-qa/seed.sql" > /dev/null; }
VITE_SUPABASE_URL=http://stg.local VITE_SUPABASE_ANON_KEY=anon npx vite build --base=./ --outDir /var/tmp/studio-qa/dist --emptyOutDir > /dev/null
cd tools/studio-qa
[ -d node_modules/pg ] || npm install --no-save --no-package-lock pg@8.13.1 > /dev/null
reseed; node crawl.cjs
reseed; node flows.cjs
reseed; node flows2.cjs
reseed; QA_SHOTS=$ROOT/docs/studio-screens/auth node flows-auth.cjs
# Google sign-in: a second build with VITE_GOOGLE_LOGIN=1, and the normal build must not show the button
(cd "$ROOT" && VITE_SUPABASE_URL=http://stg.local VITE_SUPABASE_ANON_KEY=anon VITE_GOOGLE_LOGIN=1 npx vite build --base=./ --outDir /var/tmp/studio-qa/dist-google --emptyOutDir > /dev/null)
reseed; QA_DIST=/var/tmp/studio-qa/dist-google QA_SHOTS=$ROOT/docs/studio-screens/google node flows-google.cjs
reseed; QA_NOFLAG=1 node flows-google.cjs
reseed; node flows-pay.cjs
reseed; QA_SHOTS=$ROOT/docs/studio-screens/games node flows-games.cjs
reseed; QA_SHOTS=$ROOT/docs/studio-screens/updates node flows-updates.cjs
reseed; QA_SHOTS=$ROOT/docs/studio-screens/body node flows-body.cjs
reseed; QA_SHOTS=$ROOT/docs/studio-screens/plans node flows-plans.cjs
reseed; QA_SHOTS=$ROOT/docs/studio-screens/builder node flows-builder.cjs
reseed; node flows-club-alert.cjs
reseed; node flows-share-staff.cjs
reseed; node flows-admin-business.cjs
reseed; QA_SHOTS=$ROOT/docs/studio-screens/calendar node flows-calendar.cjs
reseed; QA_SHOTS=$ROOT/docs/studio-screens/staff node flows-staff.cjs
reseed; QA_SHOTS=$ROOT/docs/studio-screens/public node flows-public.cjs
reseed; QA_SHOTS=$ROOT/docs/studio-screens/admin node flows-admin.cjs
reseed; QA_SHOTS=$ROOT/docs/studio-screens/pilot-qa node flows-back.cjs
reseed; QA_SHOTS=$ROOT/docs/studio-screens/pilot-qa node flows-plan.cjs
reseed; QA_SHOTS=$ROOT/docs/studio-screens/pilot-qa node flows-import.cjs
reseed; QA_SHOTS=$ROOT/docs/studio-screens/pilot-qa node flows-series-coach.cjs
reseed; QA_SHOTS=$ROOT/docs/studio-screens/pilot-qa node flows-coach-book.cjs
reseed; QA_SHOTS=$ROOT/docs/studio-screens/pilot-qa node flows-prices.cjs
reseed; QA_SHOTS=$ROOT/docs/studio-screens/rhythm node flows-rhythm.cjs
reseed; node flows-no-dead-end.cjs
reseed; node overflow.cjs
