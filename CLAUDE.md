# CLAUDE.md

Working rules for Claude (and any other developer) in this repository.
Read this file first. `RELEASE_CHECKLIST.md` says what a release needs, `SECURITY.md` says how
security work and reports are handled, and `CHANGELOG.md` records what shipped.

## What iPlays is

iPlays (https://iplays.io) is a youth sports app: private coaches, clubs, parents and players.
Most users are parents of minors, so the data includes children's names, birth years,
attendance, body metrics and health declarations. Treat every change as touching minors' data.

- The owner writes Hebrew. Reply in Hebrew. UI text is Hebrew, right-to-left; translation to
  other languages and left-to-right layouts is in progress.
- UI text goes through `tx()` / `t()` with keys in `src/i18n/locales/he.json`, never a
  hard-coded Hebrew string; dates and numbers use `intlLocale()`, never `'he-IL'`; layout CSS uses
  logical properties (start/end), not left/right. New Hebrew text can be moved with
  `node scripts/i18n/extract.cjs <file>`. Details: `docs/i18n.md`.
- The brand name is written in lowercase in the logo ("iplays"), "iPlays" in running text.

## Stack

- React 19 + Vite + TypeScript, hash routes (`#home`, `#studio/...`, `#os/...`, `#admin`).
- Supabase (Postgres, Auth, Storage, Edge Functions). All access rules live in the database:
  Row Level Security on every table, plus `security definer` functions that check the caller.
- Capacitor shell for the store app (`android/`, `ios/`), with live web updates (see below).
- Hosting: Vercel (production at iplays.io) and Render. Both deploy `main` automatically.

## Layout

```
src/screens/          parent/player app (V1)
src/studio/           Coach Studio + Family workspaces (#studio)
src/os/               Club OS for clubs and staff (#os)
src/lib/              Supabase client and data access, one *Api.ts per area
src/auth/             session, sign-in
supabase/migrations/  schema, RLS and functions, applied in file-name order
supabase/rollback/    one .down.sql per migration that can be undone
supabase/tests/       database tests (run.sh, run_all.sh, *.test.sql)
supabase/checks/      read-only status checks for Production (which SQL already ran)
supabase/functions/   Edge Functions (secrets only from Supabase secrets, never in code)
ops/                  backup, restore and Production runbooks
scripts/              build helpers, Club OS unit tests
tests/e2e/            local end-to-end harness
docs/                 feature notes and screenshots
```

## Commands

```bash
npm ci
npm run dev                      # http://localhost:5173, demo mode without VITE_SUPABASE_*
npm run build                    # type-check + build (+ live bundle on Vercel production)
node scripts/run-os-tests.mjs    # Club OS unit tests
# database tests need a throwaway local Postgres 17 (CI does the same):
PGHOST=localhost PGPORT=5432 PGUSER=postgres bash supabase/tests/run.sh
PGHOST=localhost PGPORT=5432 PGUSER=postgres bash supabase/tests/run_all.sh
```

CI (`.github/workflows/ci.yml`) runs the build, the Club OS tests and both database scripts on
every pull request. Keep it green; never skip or disable a test to get it green.

## Environment variables

Set in Vercel/Render, never committed. `VITE_*` values end up in the browser, so only public
values go there: `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` (publishable key),
`VITE_PUBLIC_SITE_URL`, `VITE_ENV_LABEL` (shows a banner, e.g. STAGING), feature flags
(`VITE_V2_OS`, `VITE_STUDIO`, `VITE_COACH_ASSISTANT`, `VITE_NATIVE_PUSH`), `VITE_VAPID_PUBLIC_KEY`,
`VITE_SUPPORT_EMAIL`. Service-role keys, API keys and push secrets live only in Supabase secrets.

## Rules that always apply

1. **Production is the owner's call.** A merge to `main` is going live: Vercel and Render deploy
   it, and installed store apps download the new screens on their next start. Open a pull request
   and wait for the owner's explicit approval before merging. The same goes for any change to the
   live database, auth settings, environment variables, store submissions and anything that costs
   money.
2. **Database changes ship as SQL the owner runs.** For every schema change:
   - a migration in `supabase/migrations/` (additive where possible; no drops or deletes of user
     data without the owner's approval),
   - a matching rollback in `supabase/rollback/`,
   - a test in `supabase/tests/`, run by `run_all.sh`,
   - a row in `supabase/checks/studio_prod_status.sql` so the owner can see whether it ran,
   - a standalone file for the owner to run in the Supabase SQL editor (plus its ROLLBACK file).
   Nothing runs against Production from automation. Test on a local database or on Staging.
3. **Every new table gets RLS in the same migration.** Every new `security definer` function sets
   `search_path`, checks `auth.uid()` and the caller's role, and has execute revoked from `public`,
   `anon` and `authenticated` explicitly, then granted only to the role that needs it (Supabase
   grants `anon` and `authenticated` directly, so revoking from `public` alone is not enough).
4. **Minors' data.** Show a child's details only to the declared parent, the child, and staff of
   the child's own team or coach, as the permission functions already decide. Body metrics and
   health information are narrower still; never widen who can read them without the owner's
   decision. Search results for children show only what the existing search functions return.
   Never put real people's data in demos, tests, screenshots or seed files: sample data only.
5. **Demos and "try without sign-up" never touch Production data.** They run on built-in sample
   data or on Staging.
6. **The repository is public.** No secrets, keys, passwords, personal data or customer data in
   code, commits, issues or pull requests. Open security findings are recorded only in the
   private tracker, never in this repo (see `SECURITY.md`).
7. **Password sign-in stays** until every existing user has been moved to the new sign-in and that
   has been verified, and the owner approves turning it off.
8. **No scraping.** Do not bypass bot protection, CAPTCHAs or blocks on other sites, and do not
   collect data from third-party sites without written permission. Football-association (IFA)
   features are hidden; do not show or link any football association in the app.
9. **Store apps go to the WWWAPP store**, not the Apple App Store or Google Play, unless the owner
   decides otherwise.
10. **Accessibility and language are part of done.** New UI works with a keyboard and a screen
    reader, has visible focus, labels, enough contrast (WCAG 2.1 AA / IS 5568), and works in both
    right-to-left and left-to-right layouts. No accessibility overlay plugins. Rules and checks:
    `docs/accessibility.md`.

## Live updates for the store app

`scripts/build-live-bundle.mjs` packs the web build into `dist/live/` on Vercel production
builds, and installed apps apply it in the background. If a change needs a new native build (new
plugin, permission or push setup), raise `minNative` in `native-compat.json` so older apps keep
their current screens. Kill switch: `LIVE_DISABLE=1` in Vercel.

## Working on a change

1. Branch from `main`; never push to `main` directly.
2. Make the change with its tests; run the build and the relevant tests locally.
3. Add a line under `Unreleased` in `CHANGELOG.md`.
4. Open a pull request that says what changed, which SQL (if any) the owner must run and in what
   order, and how it was tested. Attach screenshots for UI changes.
5. Before asking for a merge to `main`, go through `RELEASE_CHECKLIST.md`.
