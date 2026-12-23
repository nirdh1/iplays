# Release checklist

A release is any merge to `main`: Vercel and Render deploy it, and installed store apps pick up
the new screens through live updates. Go through every item before asking the owner to approve.
The release record (items, evidence and the owner's approval) is kept in the private tracker,
not in this repository.

An item is either done with evidence (a CI run, a test result, a screenshot, a query output) or
marked "not relevant" with a reason. A release is not approved while any item is open.

## 1. Scope

- [ ] The pull request says what changed, for whom, and links the tracker task(s).
- [ ] `CHANGELOG.md` has the change under `Unreleased`, moved to a dated version on release.
- [ ] Every tracker task in the release is complete: its test cases have a latest result of
      "passed" with evidence.

## 2. Tests

- [ ] CI is green on the pull request: build, Club OS tests, `supabase/tests/run.sh` and
      `supabase/tests/run_all.sh`.
- [ ] New or changed behaviour has its own test (database test for any permission or data rule).
- [ ] Tried by hand on Staging or a Vercel preview, on a phone (about 360px wide) and on a desktop.
- [ ] Existing sign-in still works: password, email code, and any new sign-in method. Existing
      users keep their data, roles, family links and join codes.

## 3. Security and privacy

- [ ] No open critical or high security finding in the tracker for iPlays.
- [ ] Every new table has RLS; every new `security definer` function checks the caller, sets
      `search_path` and is not executable by `anon` unless it must be.
- [ ] A second user (another parent, another coach, a signed-out visitor) cannot read or change
      the new data. Minors' data, body metrics and health information stay within their current
      audience.
- [ ] No secrets, keys or personal data in the diff, the commit messages or the pull request.
- [ ] `npm audit` shows no critical or high issue in what ships to users, or the exception is
      recorded in the tracker with a reason.
- [ ] Uploads (if touched) check type and size, and land in a private bucket unless public is
      intended.
- [ ] Security headers on the site are still in place.

## 4. Accessibility and language

- [ ] Automated accessibility check is clean on the changed screens.
- [ ] Keyboard only: every new control can be reached and used, focus is visible, dialogs close
      with Escape and return focus.
- [ ] Screen reader: controls have names, images have alternative text, errors are announced.
- [ ] Text zoom to 200% and contrast meet WCAG 2.1 AA (IS 5568).
- [ ] All new text goes through translations; the screen works right-to-left and left-to-right.
- [ ] If the change affects what the accessibility statement says, the statement is updated.

## 5. Database and data

- [ ] SQL files for the owner are ready, in order, each with a ROLLBACK file and a status-check
      row in `supabase/checks/studio_prod_status.sql`.
- [ ] The SQL was run from zero on a local database and on Staging, and the rollback was tested.
- [ ] Nothing deletes or rewrites existing user data, or the owner approved it in writing.
- [ ] A recent Production backup exists before any SQL that changes existing tables
      (`ops/backup/`).
- [ ] The order is clear: SQL before merge, after merge, or either.

## 6. Store app

- [ ] If a native change is needed (plugin, permission, push), `minNative` in
      `native-compat.json` is raised and a new store build is planned.
- [ ] Store builds go to the WWWAPP store only.

## 7. Go live

- [ ] The owner approved this release explicitly (the approval is linked in the tracker).
- [ ] The owner ran the SQL, and the status check shows it as done.
- [ ] Merged to `main`; the Vercel production deployment finished without errors.
- [ ] Smoke test on https://iplays.io after deploy: sign in, home, the changed screen, sign out.
- [ ] Rollback plan known: revert the merge commit, run the ROLLBACK SQL if needed, and
      `LIVE_DISABLE=1` in Vercel sends store apps back to their store version.
- [ ] The tracker release is marked done with the deployment link.
