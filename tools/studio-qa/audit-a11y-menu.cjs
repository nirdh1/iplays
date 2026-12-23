// The accessibility button and menu (src/components/A11yMenu.tsx), on the main screens:
//  - the button is on every screen, visible, and covers no fixed control (bottom bar, nav)
//  - keyboard only: Tab reaches it, Enter opens the menu, focus moves in, every setting works,
//    Escape closes, focus comes back to the button
//  - each setting changes the page and is still on after a reload; reset clears them
//  - at 150% text no screen scrolls sideways; axe finds nothing with 150% + high contrast
// QA_LANG=en runs it in English. Exit code 1 when anything fails.
const { chromium } = require('playwright');
const { page, log, srv, pool } = require('./qa.cjs');
const fs = require('fs');
const AXE = fs.readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8');
const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];
const BASE = process.env.QA_LANG ? `http://localhost:4201/?lang=${process.env.QA_LANG}#` : 'http://localhost:4201/#';
const EN = process.env.QA_LANG === 'en';
const L = EN
  ? { open: 'Accessibility menu', contrast: 'High contrast', still: 'Stop motion', links: 'Underline links', reset: 'Reset settings' }
  : { open: 'תפריט נגישות', contrast: 'ניגודיות גבוהה', still: 'עצירת תנועה', links: 'קו תחתון לקישורים', reset: 'איפוס ההגדרות' };
const problems = [];
const bad = (w, m) => problems.push(`${w}: ${m}`);
const coach = ['studio/coach/dash', 'studio/coach/today', 'studio/coach/calendar', 'studio/coach/players', 'studio/coach/plans', 'studio/coach/money', 'studio/coach/settings', 'studio/coach/messages'];
const family = ['studio/family/home', 'studio/family/calendar', 'studio/family/card', 'studio/family/profile', 'studio/family/messages'];
const SETS = { visitor: ['', 'login', 'signup', 'terms', 'c/qa-coach'], coach, parent2: family, 'demo-parent': ['studio/family/home'], 'demo-coach': ['studio/coach/dash'] };

async function open(b, who, width, r) {
  const demo = who.startsWith('demo-') ? who.slice(5) : null;
  const p = await page(b, demo || who === 'visitor' ? null : who, width);
  if (demo) await p.context().addInitScript((m) => { try { sessionStorage.setItem('iplays.studioDemo', m); } catch { /* about:blank */ } }, demo);
  await p.goto(BASE + r); await p.waitForTimeout(1800);
  const later = p.getByRole('button', { name: /^לא עכשיו|^Not now/ }); if (await later.count()) { await later.first().click().catch(() => undefined); await p.waitForTimeout(300); }
  return p;
}
const fab = (p) => p.getByRole('button', { name: L.open });
async function axe(p) {
  await p.addScriptTag({ content: AXE });
  return p.evaluate(async (tags) => (await axe.run(document, { runOnly: { type: 'tag', values: tags } })).violations.map((v) => `${v.id} ${v.nodes.map((n) => n.target.join(' ')).slice(0, 3).join(', ')}`), TAGS);
}
// fixed controls (bottom bar, side nav, sticky header) that the button sits on top of
async function covers(p) {
  return p.evaluate(() => {
    const f = document.querySelector('.a11y-fab'); if (!f) return ['no button'];
    const a = f.getBoundingClientRect();
    const fixed = (e) => { for (let x = e; x && x !== document.body; x = x.parentElement) { const s = getComputedStyle(x).position; if (s === 'fixed' || s === 'sticky') return true; } return false; };
    return [...document.querySelectorAll('#root a[href], #root button, #root input, #root select, #root [role="tab"]')].filter((e) => {
      if (!e.getClientRects().length || !fixed(e)) return false;
      const r = e.getBoundingClientRect();
      return r.left < a.right && r.right > a.left && r.top < a.bottom && r.bottom > a.top;
    }).map((e) => (e.getAttribute('aria-label') || e.innerText || e.tagName).replace(/\s+/g, ' ').trim().slice(0, 30));
  });
}

async function fullFlow(b, who, r, width) {
  const where = `${who} #${r || '(home)'} @${width}`;
  const p = await open(b, who, width, r);
  if (!(await fab(p).count())) { bad(where, 'no accessibility button'); await p.context().close(); return; }
  // keyboard: Tab until the button has focus (it is the last stop)
  let reached = false;
  for (let i = 0; i < 120 && !reached; i++) { await p.keyboard.press('Shift+Tab'); reached = await fab(p).evaluate((e) => e === document.activeElement); }
  if (!reached) bad(where, 'Tab does not reach the button');
  await fab(p).focus(); await p.keyboard.press('Enter'); await p.waitForTimeout(300);
  const inside = await p.evaluate(() => !!document.activeElement?.closest('[role="dialog"]'));
  if (!inside) bad(where, 'focus did not move into the menu');
  for (const v of await axe(p)) if (!v.startsWith('target-size ')) bad(where + ' [menu open]', v);
  // every setting by keyboard
  const press = async (name) => { const el = p.getByRole('button', { name, exact: false }).first(); await el.focus(); await p.keyboard.press('Enter'); await p.waitForTimeout(150); };
  await press('150%'); await press(L.contrast); await press(L.still); await press(L.links);
  const st = await p.evaluate(() => ({ cls: document.documentElement.className, zoom: getComputedStyle(document.getElementById('root')).zoom }));
  for (const c of ['a11y-contrast', 'a11y-still', 'a11y-links', 'a11y-zoom']) if (!st.cls.includes(c)) bad(where, `setting not applied: ${c}`);
  if (String(st.zoom) !== '1.5') bad(where, `text size not 150% (zoom ${st.zoom})`);
  await p.keyboard.press('Escape'); await p.waitForTimeout(300);
  if (await p.locator('.a11y-menu').count()) bad(where, 'Escape did not close the menu');
  if (!(await fab(p).evaluate((e) => e === document.activeElement))) bad(where, 'focus did not return to the button');
  // saved: still on after a reload
  await p.reload(); await p.waitForTimeout(1800);
  const after = await p.evaluate(() => document.documentElement.className);
  for (const c of ['a11y-contrast', 'a11y-still', 'a11y-links', 'a11y-zoom']) if (!after.includes(c)) bad(where, `not kept after reload: ${c}`);
  // reset
  await fab(p).click(); await p.waitForTimeout(200); await press(L.reset); await p.keyboard.press('Escape');
  const reset = await p.evaluate(() => ({ cls: document.documentElement.className, saved: localStorage.getItem('iplays.a11y') }));
  if (/a11y-(contrast|still|links|zoom)/.test(reset.cls) || reset.saved) bad(where, 'reset did not clear the settings');
  await p.context().close();
}

(async () => {
  const b = await chromium.launch();
  let screens = 0;
  // one full keyboard flow per area and width
  for (const width of [390, 1280]) for (const [who, r] of [['visitor', ''], ['visitor', 'login'], ['coach', 'studio/coach/dash'], ['parent2', 'studio/family/home'], ['demo-parent', 'studio/family/home']]) await fullFlow(b, who, r, width);
  // every screen: button present, covers no fixed control; at 150% + high contrast: no sideways scroll, axe clean
  for (const width of [390, 1280]) for (const [who, list] of Object.entries(SETS)) {
    const p = await open(b, who, width, list[0]);
    for (const r of list) {
      const where = `${who} #${r || '(home)'} @${width}`; screens++;
      await p.evaluate(() => localStorage.removeItem('iplays.a11y'));
      await p.goto('about:blank'); await p.goto(BASE + r); await p.waitForTimeout(1500);
      if (!(await fab(p).count())) { bad(where, 'no accessibility button'); continue; }
      const c = await covers(p); if (c.length) bad(where, `button covers: ${c.join(' | ')}`);
      await p.evaluate(() => localStorage.setItem('iplays.a11y', JSON.stringify({ size: 150, contrast: true, still: true, links: true })));
      await p.goto('about:blank'); await p.goto(BASE + r); await p.waitForTimeout(1500);
      const over = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth);
      if (over > 1) bad(where + ' 150%', `page scrolls sideways by ${over}px`);
      const c2 = await covers(p); if (c2.length) bad(where + ' 150%', `button covers: ${c2.join(' | ')}`);
      for (const v of await axe(p)) bad(where + ' 150%+contrast', v);
    }
    await p.context().close();
  }
  console.log(`MENU screens=${screens} problems=${problems.length}`);
  for (const x of [...new Set(problems)]) console.log(' -', x);
  if (log.length) console.log('LOG', JSON.stringify(log.filter((l) => l.kind !== 'api').slice(0, 10)));
  await b.close(); srv.close(); pool.end();
  process.exitCode = problems.length ? 1 : 0;
})();
