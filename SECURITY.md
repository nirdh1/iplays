# Security policy

iPlays holds data about children and their families. We take reports seriously and handle them
quickly. This file describes how to report a problem and how we handle security work. It does not
list open findings: this repository is public, so open findings are kept only in our private
tracker until they are fixed.

## Reporting a vulnerability

Email **security@iplays.io**. Please include:

- what you found and where (screen, URL or function name),
- the steps to reproduce it,
- what an attacker could do with it,
- how to reach you.

Please do **not** open a public GitHub issue, pull request or discussion for a security problem,
and do not post details anywhere public until we confirm a fix.

What to expect:

| Step | Target time |
|---|---|
| We confirm we received your report | 2 business days |
| First assessment and severity | 5 business days |
| Fix for critical or high severity | as fast as possible, usually within 7 days |
| Fix for medium or low severity | in a planned release |

We will tell you when the issue is fixed and, if you wish, credit you.

## Rules for testing

- Test only with accounts you own. Never access, change or delete other people's data, and stop
  as soon as you see data that is not yours.
- No denial of service, spam, social engineering, or physical attacks.
- No automated scanning that loads the live site heavily.
- Do not test with real children's data. If you come across any, stop and report it.

Our own penetration tests run only on a separate test environment with sample data, never on the
live site or the live database.

## How we handle security work

1. **Record.** Every finding is recorded in the private tracker with a severity (critical, high,
   medium, low), the affected area and how it was found. Nothing about an open finding goes into
   this repository, issues or pull request descriptions.
2. **Assess.** Severity is based on what can be exposed or changed, with extra weight for minors'
   data, health information and anything reachable without signing in.
3. **Fix.** The fix comes with a test that fails before the fix and passes after it (usually a
   database test in `supabase/tests/`). Database fixes ship as SQL with a rollback, following
   `CLAUDE.md`.
4. **Retest.** The finding is retested on the test environment, and on the live site with
   read-only checks, before it is closed. The test result and its evidence are recorded in the
   tracker.
5. **Release gate.** No release goes live while a critical or high finding is open
   (`RELEASE_CHECKLIST.md`).
6. **Disclose.** After the fix is live, the change log may describe it in general terms.

## Areas we review

- Access between users: Row Level Security on every table and caller checks in every
  `security definer` function, tested as a signed-out visitor, as another parent and as another
  coach or club.
- The OWASP Top 10 for the web app and its API.
- Sign-in and sessions (password, email code and any new sign-in method).
- Secrets: none in the code or history; server keys only in Supabase secrets.
- Dependencies: `npm audit` and GitHub alerts, reviewed before each release.
- File uploads: type and size checks, private storage for personal and health files.
- Security headers on the site.

## Supported versions

Only the current version on https://iplays.io and the latest store app receive security fixes.
