# Changelog

All notable changes to iPlays are recorded here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/). Dates are in Israel time.

Every pull request adds a line under `Unreleased`. When the owner approves a release and it is
merged to `main`, the `Unreleased` lines move under a new dated version.

Security fixes are described here only in general terms and only after they are live. Open
findings are never listed in this repository (see `SECURITY.md`).

## [Unreleased]

### Added
- Accessibility button on every screen: text size up to 150%, high contrast, stop motion,
  underlined links and reset, saved on the device (own code, no plugin).
- Coach invite links: a signed-out parent first sees the invite (coach, sport, what the family gets) and
  signs in only after pressing continue; after sign-in, also from the email link or Google, the app
  returns to the invite once. The demo no longer picks up a saved invite. Needs `iplays-studio-invite-preview.sql`.
- Arabic: the whole app in Arabic, right to left, offered in the language picker. The picker now
  lists the languages in a scrollable list ordered by number of speakers; a language appears only once
  its translation is complete. No SQL.
- Spanish: the whole app in Spanish, offered in the language picker. No SQL.
- French: the whole app in French, offered in the language picker. No SQL.
- German: the whole app in German, offered in the language picker. No SQL.
- Portuguese (Brazilian): the whole app in Portuguese, offered in the language picker. No SQL.
- Russian: the whole app in Russian, offered in the language picker. No SQL.
- Dutch: the whole app in Dutch, offered in the language picker. Long tab rows in the Training center now scroll sideways instead of overlapping, and long screen titles wrap instead of running under the bell. No SQL.
- Italian: the whole app in Italian, offered in the language picker. No SQL.
- Chinese (Simplified): the whole app in Simplified Chinese, offered in the language picker. No SQL.
- Hindi: the whole app in Hindi, offered in the language picker. No SQL.
- Indonesian: the whole app in Indonesian, offered in the language picker. No SQL.
- Japanese: the whole app in Japanese, offered in the language picker. No SQL.
- Turkish: the whole app in Turkish, offered in the language picker. No SQL.
- Korean: the whole app in Korean, offered in the language picker. No SQL.
- Polish: the whole app in Polish, offered in the language picker. No SQL.
- Ukrainian: the whole app in Ukrainian, offered in the language picker. No SQL.
- Admin alerts: the platform admin gets a bell notification (and a phone push, where push is on)
  when a new user signs up or a new coach opens a business; a banner lists everything waiting
  (clubs, team-management requests, account deletions, new feedback); a short pop-up appears in the
  app for every new notification, for all users. SQL: `iplays-admin-attention-alerts.sql`.
- Accessibility (IS 5568 / WCAG 2.2 AA), in the code: "skip to content", a main area and heading
  on every screen, page titles per screen, menus and sheets that work from the keyboard (focus in,
  Escape, focus back), arrow keys in tab rows, stronger contrast for white-on-violet, names that
  match the visible text, calendar and home page usable at 320 px and with larger text spacing.
  Automated checks in `tools/studio-qa/audit-a11y*.cjs`; rules in `docs/accessibility.md`.
- English: the whole app is translated and offered in the language picker; screens switch to
  left-to-right. Player positions stay stored in Hebrew and are shown translated.
- Procedure files: `CLAUDE.md` (working rules), `RELEASE_CHECKLIST.md`, `SECURITY.md` and this
  change log.
- Sign in with Google next to email + password (hidden until `VITE_GOOGLE_LOGIN=1`; setup in
  `docs/google-login.md`). Existing accounts with the same email keep their data and roles.
- Marketing home page as the signed-out entry, with an interactive parent demo (sample data only).
- Language infrastructure for 10 languages (Hebrew default; English, Arabic, Spanish, French,
  German, Portuguese, Russian, Dutch, Italian): the page flips RTL/LTR, dates and numbers follow
  the language, and all UI text now lives in `src/i18n/locales/he.json` (see `docs/i18n.md`).
  Only Hebrew is offered until a translation is complete; nothing changes for Hebrew users.

### Changed
- Joining a team: a coach approves new parents; on a team with no coach, a parent already in the
  team approves. Only the first parent of a team with no coach joins right away.
- Security hardening: security headers on the website (content security policy, no framing,
  no type sniffing), build-tool dependency updates, and tighter database access checks.
- Passwords need at least 6 characters (was 8), still with a letter and a digit. 6 is the lowest
  Supabase Auth accepts.

### Fixed
- Signing in on a new device or browser (for example with Google) no longer asks an existing account
  "coach or parent" again: the choice is kept on the account, the role picked at sign-up counts, and an
  account that is both a coach and a parent opens the side it last used (the coach side if none). No SQL.
- The "save to home screen" popup no longer covers the sign-in screen: the screen makes room for it.

## History before versioning

Until December 2026 changes went live one pull request at a time, without version numbers. This
summary is grouped by period; each pull request on GitHub has the details.

### December 2026

- Coach assistant: coaches type a request in free text and confirm a card before anything is
  saved, behind a feature flag (#152, #153).
- Store app: Capacitor shell, native push notifications, in-app account deletion and live web
  updates (#141).
- Football-association (IFA) features hidden as the first step toward an international app (#149).
- Coach upgrade: football and basketball, new coach navigation, exercise library, training
  builder, programs and home practice (#137); coach price list (#136).
- Free launch for everyone; clubs need Super Admin approval before opening Club OS (#135, #145).
- One design across the app; parents join a team without approval; unverified clubs do not
  manage teams (#142, #143).
- Super Admin: coach card editing, closing a business, user and activity drill-downs (#144, #146,
  #154).
- Coach Studio: punch cards, fixed weekly sessions, self-booking with waitlist, rides, reminders,
  messages, public coach page with trial requests and health declaration, body metrics shared by
  choice, training boards, club staff, importing trainees from Excel or WhatsApp (#102 to #129).
- Sign-up with one clear role (coach, parent or player, club) (#133, #134).
- Fixes for new accounts stuck on the first screen and for a coach's own invite link (#150, #151).
- Security: functions that anyone could call were closed, and new clubs can no longer take over
  teams before they are verified (#130, #131).

### November 2026

- Coach Studio and Family workspaces for private coaches (#93 to #101).
- Club OS pilot for clubs: exercise library, session plans, training day mode, director dashboard
  and decision cockpit, behind a flag (#80 to #91). Backup and restore procedures (#82).
- Team life: contacts directory, gallery links, feedback form, share links, header personal card
  (#67 to #79).
- Schedule import from screenshots, PDF, Excel or CSV with free in-browser text reading (#61, #64,
  #65, #73, #78).
- Player-owned profiles; a child's profile moves with them between teams (#56, #60, #63).
- Club finances and camp registration; unified calendar with absences and attendance reports
  (#39, #44).
- Career page: positions, history, parent-only body metrics, self-reported goals and assists
  (#25, #30, #40, #53, #62).
- Live match reporting with a shared clock, approved reports and cards (#21, #41).
- Clubs, programs, player assignments and transfers, a permission tree enforced in the database,
  search and join requests, matches, lineups and attendance (#4 to #11).
- Team fund, family members and permissions, carpools, notifications bell, optional password
  sign-in, Super Admin panel (#20 to #27).
- Football-association data imported from saved pages, league tables and team links (#12, #14,
  #32 to #38, #42 to #55); hidden again in December (#149).

### October 2026

- First version: brand, child-first home, team screen and live match center (#1).
- Sign-up, teams and invite links on Supabase (#2).
