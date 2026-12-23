# Accessibility (IS 5568 / WCAG 2.2 AA)

iPlays aims at Israeli Standard 5568 (based on WCAG 2.0 AA) and checks against WCAG 2.2 AA.
Accessibility is built into the code. There is no overlay plugin, and none should be added.

Open findings are kept in the private tracker, not in this public repository.

## Rules for new screens

- Every screen has one main area (`<main>` or `role="main"`) and one `h1`. A screen without a
  visible heading uses `<Flow heading={…}>` or an `h1` with class `st-sr` (screen readers only).
- The page title follows the screen's `h1` automatically (`src/lib/a11y.ts`).
- Studio screens get "skip to content" from `Shell` (`src/components/SkipLink.tsx`).
- Modal windows (menus, sheets, pickers) use `ModalFrame` (`src/components/ModalFrame.tsx`): focus
  moves in, Tab stays inside, Escape closes, focus returns to the opener. `BottomSheet` does the
  same for the older screens.
- A button's accessible name contains its visible text (WCAG 2.5.3). Prefer visible text over
  `aria-label`. Avatar initials are drawn by CSS (`data-t`), so the button is named by its label.
- Tab rows (`role="tablist"`) answer the arrow keys, Home and End (global handler in
  `src/lib/a11y.ts`). A row of choosers that isn't tabs is `role="group"` with `aria-pressed`.
- Text contrast at least 4.5:1 (3:1 for large text and for focus marks and control borders).
  White text on violet uses `--st-vio-fill` (#7c4dff), not `--st-vio`.
- Touch targets at least 24×24 px with no overlap. Nothing scrolls sideways at 320 px wide or with
  WCAG 1.4.12 text spacing.
- Drag-and-drop always has a button alternative (e.g. move up / down in the session builder).
- New text goes in `he.json` and `en.json`; check the screen in English (left to right) too.

## Checks

Automated checks run against a local database with sample data (never production):

```sh
# once: local Postgres with every migration (see tools/studio-qa/run.sh), then
npm install --no-save --no-package-lock pg@8.13.1 axe-core@4
VITE_GOOGLE_LOGIN=1 VITE_SUPABASE_URL=http://stg.local VITE_SUPABASE_ANON_KEY=anon \
  npx vite build --base=./ --outDir /var/tmp/studio-qa/dist --emptyOutDir
cd tools/studio-qa
node audit-a11y.cjs            # axe-core, WCAG 2.0-2.2 A/AA, phone + desktop width
node audit-a11y-keys.cjs       # keyboard walk, focus marks, dialogs, 320 px, text spacing
QA_LANG=en node audit-a11y.cjs # the same in English, left to right
node audit-a11y-menu.cjs       # the accessibility button and menu on 40 screen states
```

## Accessibility button and menu

`src/components/A11yMenu.tsx` puts a fixed round button in the bottom corner of every screen
(above the bottom bar on phones). It opens a menu with: text size (100, 115, 130, 150%), high
contrast, stop motion, underline links, and reset. The choices are saved on the device
(`localStorage` key `iplays.a11y`, see `src/lib/a11y.ts`) and applied before the first screen
draws, as classes on `<html>`: `a11y-zoom`, `a11y-contrast`, `a11y-still`, `a11y-links`.

- It is our own code, not an overlay plugin; it adds to the accessible screens, it does not
  replace them.
- New animations check `reducedMotion()` from `src/lib/a11y.ts` (system setting or the menu).
- New colours that carry text need a high-contrast value under `html.a11y-contrast` in
  `src/theme/base.css` when they are close to the 4.5:1 limit.
- Text size uses CSS `zoom` on `#root`; media queries do not see it, so a new wide element needs
  a check at 150% on a 390 px phone (`audit-a11y-menu.cjs` does this).
- The link to the accessibility statement appears once `ACCESSIBILITY_STATEMENT_URL` in
  `A11yMenu.tsx` is set, after the statement is published.

Screens: `docs/accessibility-screens/menu-*.png`.

`QA_A11Y_BP=1` adds axe best-practice rules (landmarks, headings). Both scripts exit with 1 when
they find anything.

Automated checks find only part of the problems. Before a release, and before publishing or
updating the accessibility statement, a person checks the main flows with a screen reader
(NVDA + Chrome on Windows, VoiceOver on iPhone, TalkBack on Android), the keyboard alone, and 200%
browser zoom, and records the result in the tracker.
