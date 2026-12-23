// Accessibility audit (IS 5568 / WCAG 2.2 AA, automated part): runs axe-core on every main screen
// as visitor, demo coach, demo player, coach, family and admin, at phone and desktop width.
// Prints one line per rule violation and writes the full results to $QA_A11Y (default /var/tmp/a11y).
// Needs `npm install --no-save axe-core` next to pg (see run.sh). Build with VITE_GOOGLE_LOGIN=1 to check the Google button. Exit code 1 when anything fails.
// Automated checks find only part of the problems: the manual check (keyboard, screen reader,
// zoom) is still required, see docs/accessibility/.
const { chromium } = require('playwright');
const { page, log, srv, pool } = require('./qa.cjs');
const fs = require('fs');
const AXE = fs.readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8');
const OUT = process.env.QA_A11Y || '/var/tmp/a11y';
const ONLY = process.env.QA_A11Y_ONLY; // a substring of route names, to re-run only those
const WIDTHS = (process.env.QA_A11Y_WIDTHS || '390,1280').split(',').map(Number);
const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', ...(process.env.QA_A11Y_BP ? ['best-practice'] : [])];
const q = (s, a) => pool.query(s, a).then((r) => r.rows);
const BIZ = 'b0000000-0000-4000-8000-000000000001';

async function axe(p) {
  await p.addScriptTag({ content: AXE });
  return p.evaluate(async (tags) => {
    // eslint-disable-next-line no-undef
    const r = await axe.run(document, { runOnly: { type: 'tag', values: tags }, resultTypes: ['violations', 'incomplete'] });
    const pack = (v) => ({ id: v.id, impact: v.impact, help: v.help, nodes: v.nodes.map((n) => ({ target: n.target.join(' '), html: n.html.slice(0, 160), summary: (n.failureSummary || '').slice(0, 240) })) });
    return { violations: r.violations.map(pack), incomplete: r.incomplete.filter((v) => v.id === 'color-contrast').map(pack) };
  }, TAGS);
}

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  await q(`insert into coaching_invites (business_id, created_by) values ($1, 'a0000000-0000-4000-8000-0000000000c1')`, [BIZ]).catch(() => undefined);
  const tok = (await q(`select token from coaching_invites order by created_at desc limit 1`))[0]?.token;
  await q(`insert into coaching_public_pages (business_id, slug, published) values ($1, 'qa-coach', true)`, [BIZ]).catch(() => undefined);
  const kid = (await q(`select player_id from player_guardians where user_id = 'a0000000-0000-4000-8000-0000000000a2' limit 1`))[0].player_id;
  const coachScreens = ['studio/coach/dash', 'studio/coach/today', 'studio/coach/calendar', 'studio/coach/players', 'studio/coach/plans', 'studio/coach/library', 'studio/coach/money', 'studio/coach/settings', 'studio/coach/messages', 'studio/coach/share'];
  const familyScreens = ['studio/family/home', 'studio/family/calendar', 'studio/family/card', 'studio/family/file', 'studio/family/profile', 'studio/family/messages'];
  const routes = {
    visitor: ['', 'login', 'signup', 'terms', 'privacy', 'c/qa-coach', 'private-coach/join/' + tok],
    'demo-coach': coachScreens,
    'demo-player': familyScreens,
    'demo-parent': familyScreens,
    newbie: ['studio', 'studio/coach', 'studio/family'],
    coach: [...coachScreens, 'studio/coach/trainees/' + kid, 'studio/coach/run/c0000000-0000-4000-8000-000000000001', 'studio/coach/report/c0000000-0000-4000-8000-000000000003', 'me', 'feedback'],
    parent2: [...familyScreens, 'studio/family/add-child', 'me', 'feedback'],
  };
  const b = await chromium.launch();
  const rows = [];
  for (const width of WIDTHS) for (const [who, list] of Object.entries(routes)) {
    const demo = who.startsWith('demo-') ? who.slice(5) : null;
    const p = await page(b, demo || who === 'visitor' ? null : who, width);
    if (demo) await p.context().addInitScript((m) => { try { sessionStorage.setItem('iplays.studioDemo', m); } catch { /* about:blank */ } }, demo);
    for (const r of list) {
      const name = `${width}-${who}-${r.replace(/[/]/g, '_').replace(/[0-9a-f-]{36}/, 'id').slice(0, 50) || 'root'}`;
      if (ONLY && !name.includes(ONLY)) continue;
      await p.goto('about:blank'); await p.goto((process.env.QA_LANG ? 'http://localhost:4201/?lang=' + process.env.QA_LANG + '#' : 'http://localhost:4201/#') + r); await p.waitForTimeout(1800);
      const later = p.getByRole('button', { name: /^לא עכשיו|^Not now/ }); if (await later.count()) await later.first().click().catch(() => undefined);
      await p.waitForTimeout(300);
      const res = await axe(p);
      rows.push({ name, url: p.url().split('#')[1] || '', ...res });
    }
    await p.context().close();
  }
  fs.writeFileSync(`${OUT}/a11y.json`, JSON.stringify({ rows, log }, null, 1));
  // one line per rule, with the screens and the first few elements
  const byRule = {};
  for (const row of rows) for (const v of row.violations) {
    const k = byRule[v.id] || (byRule[v.id] = { impact: v.impact, help: v.help, screens: new Set(), targets: new Map() });
    k.screens.add(row.name);
    for (const n of v.nodes) if (!k.targets.has(n.target)) k.targets.set(n.target, n.html);
  }
  let total = 0;
  for (const [id, k] of Object.entries(byRule)) {
    total += k.targets.size;
    console.log(`\n[${k.impact}] ${id}: ${k.help} | ${k.screens.size} screens, ${k.targets.size} elements`);
    for (const [t, h] of [...k.targets].slice(0, 8)) console.log('   ', t, '|', h.replace(/\s+/g, ' ').slice(0, 140));
  }
  console.log(`\nA11Y screens=${rows.length} rules=${Object.keys(byRule).length} elements=${total}`);
  await b.close(); srv.close(); pool.end();
  process.exitCode = total ? 1 : 0;
})();
