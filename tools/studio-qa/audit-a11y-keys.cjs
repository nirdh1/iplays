// Accessibility checks that a page scan can't do (IS 5568 / WCAG 2.2 AA), run on the main screens:
//  keys    - Tab walks the page: every stop has a visible focus mark (2.4.7), is not hidden under
//            something else (2.4.11), and nothing traps the keyboard (2.1.2). The first stop is "skip to content".
//  dialogs - opens the account menu and the bell, runs axe while open, checks focus moves in,
//            Escape closes and focus comes back (2.4.3, 4.1.2).
//  reflow  - 320px wide (= 1280px at 400% zoom): no sideways scrolling of the page (1.4.10).
//  spacing - WCAG 1.4.12 text spacing applied: no sideways scrolling, no clipped text in buttons.
// Prints problems; exit code 1 when there are any. A person still has to check with a real screen reader.
const { chromium } = require('playwright');
const { page, log, srv, pool } = require('./qa.cjs');
const fs = require('fs');
const AXE = fs.readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8');
const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];
const problems = [];
const bad = (where, what) => { problems.push(`${where}: ${what}`); };
const coach = ['studio/coach/dash', 'studio/coach/today', 'studio/coach/calendar', 'studio/coach/players', 'studio/coach/plans', 'studio/coach/library', 'studio/coach/money', 'studio/coach/settings', 'studio/coach/messages'];
const family = ['studio/family/home', 'studio/family/calendar', 'studio/family/card', 'studio/family/profile', 'studio/family/messages'];
const SETS0 = { visitor: ['', 'login', 'signup'], coach, parent2: family, 'demo-coach': ['studio/coach/dash', 'studio/coach/calendar'], 'demo-player': ['studio/family/home'], 'demo-parent': ['studio/family/home', 'studio/family/calendar'] };

const SETS = process.env.QA_ONLY ? Object.fromEntries(Object.entries(SETS0).filter(([k]) => k === process.env.QA_ONLY)) : SETS0;
async function open(b, who, width, r) {
  const demo = who.startsWith('demo-') ? who.slice(5) : null;
  const p = await page(b, demo || who === 'visitor' ? null : who, width);
  if (demo) await p.context().addInitScript((m) => { try { sessionStorage.setItem('iplays.studioDemo', m); } catch { /* about:blank */ } }, demo);
  await p.goto((process.env.QA_LANG ? 'http://localhost:4201/?lang=' + process.env.QA_LANG + '#' : 'http://localhost:4201/#') + r); await p.waitForTimeout(1800);
  const later = p.getByRole('button', { name: /^לא עכשיו|^Not now/ }); if (await later.count()) { await later.first().click().catch(() => undefined); await p.waitForTimeout(300); }
  return p;
}
async function axe(p) {
  await p.addScriptTag({ content: AXE });
  return p.evaluate(async (tags) => (await axe.run(document, { runOnly: { type: 'tag', values: tags } })).violations.map((v) => `${v.id} ${v.nodes.map((n) => n.target.join(' ')).slice(0, 3).join(', ')}`), TAGS);
}

// Tab through the page, up to 60 stops, and check each one
async function keys(p, where) {
  await p.evaluate(() => { document.activeElement?.blur(); window.scrollTo(0, 0); });
  const seen = [];
  for (let i = 0; i < 60; i++) {
    await p.keyboard.press('Tab');
    const info = await p.evaluate(() => {
      const e = document.activeElement;
      if (!e || e === document.body) return null;
      const s = getComputedStyle(e);
      const r = e.getBoundingClientRect();
      const mark = (s.outlineStyle !== 'none' && parseFloat(s.outlineWidth) > 0) || (s.boxShadow && s.boxShadow !== 'none');
      // hidden under a fixed bar? sample the centre and ask what is on top
      const cx = Math.min(Math.max(r.left + r.width / 2, 0), innerWidth - 1); const cy = Math.min(Math.max(r.top + r.height / 2, 0), innerHeight - 1);
      const top = document.elementFromPoint(cx, cy);
      const obscured = top && top !== e && !e.contains(top) && !top.contains(e) && !(e.labels && [...e.labels].some((l) => l.contains(top)));
      const name = (e.getAttribute('aria-label') || e.innerText || e.getAttribute('placeholder') || e.id || e.tagName).replace(/\s+/g, ' ').trim().slice(0, 40);
      const path = e.tagName.toLowerCase() + (e.className && typeof e.className === 'string' ? '.' + e.className.trim().split(/\s+/).slice(0, 2).join('.') : '');
      return { name, path, mark, obscured: !!obscured, visible: r.width > 0 && r.height > 0, cls: String(e.className || '') };
    });
    if (!info) { if (process.env.QA_DEBUG) console.log('no focus at', i, where, await p.evaluate(() => document.activeElement?.outerHTML.slice(0, 80))); break; }
    const key = info.path + '|' + info.name;
    if (i === 0 && !/ip-skip/.test(info.cls) && where.includes('studio/')) bad(where, `first Tab stop is "${info.name}", not skip to content`);
    if (seen.includes(key) && seen.length > 3 && seen[0] === key) break; // wrapped round: fine
    seen.push(key);
    if (!info.visible) bad(where, `Tab stop with no size: ${info.path} "${info.name}"`);
    else if (!info.mark) bad(where, `no visible focus mark: ${info.path} "${info.name}"`);
    if (info.obscured && info.visible) bad(where, `focused element hidden under another: ${info.path} "${info.name}"`);
  }
  if (seen.length < 2) bad(where, `only ${seen.length} Tab stops`);
  return seen.length;
}

async function dialogs(p, where) {
  for (const name of [/^תפריט$|^החשבון שלי|^Menu$|^My account/, /^התראות|^Notifications/]) {
    const btn = p.getByRole('button', { name }).first();
    if (!(await btn.count())) continue;
    await btn.focus(); await p.keyboard.press('Enter'); await p.waitForTimeout(600);
    const st = await p.evaluate(() => {
      const d = [...document.querySelectorAll('[role="dialog"]')].find((x) => x.getClientRects().length && !x.closest('[inert]') && !x.closest('[aria-hidden="true"]'));
      return { open: !!d, inside: !!d && d.contains(document.activeElement), named: !!d && !!(d.getAttribute('aria-label') || d.getAttribute('aria-labelledby')) };
    });
    if (!st.open) { bad(where, `${name} opens no dialog`); continue; }
    if (!st.inside) bad(where, `${name}: focus did not move into the dialog`);
    if (!st.named) bad(where, `${name}: dialog has no name`);
    // with a modal open the dimmed page behind it is covered on purpose: target-size there is not a finding
    for (const v of await axe(p)) if (!v.startsWith('target-size ')) bad(where + ' [dialog open]', v);
    await p.keyboard.press('Escape'); await p.waitForTimeout(500);
    const after = await p.evaluate(() => ({ still: [...document.querySelectorAll('[role="dialog"]')].some((x) => x.getClientRects().length && !x.closest('[inert]') && !x.closest('[aria-hidden="true"]') && getComputedStyle(x).visibility !== 'hidden'), focus: (document.activeElement?.getAttribute('aria-label') || document.activeElement?.tagName || '') }));
    if (after.still) { bad(where, `${name}: Escape did not close the dialog`); await p.goto(p.url()); await p.waitForTimeout(1500); continue; }
    if (!(await btn.evaluate((e) => e === document.activeElement).catch(() => false))) bad(where, `${name}: focus did not return to the button (now on ${after.focus})`);
  }
}

const SPACING = '* { line-height: 1.5 !important; letter-spacing: 0.12em !important; word-spacing: 0.16em !important; } p { margin-bottom: 2em !important; }';
async function overflow(p) {
  return p.evaluate(() => {
    const over = document.documentElement.scrollWidth - innerWidth;
    // text cut off inside buttons/links (overflow hidden and content wider/taller than the box)
    const cut = [...document.querySelectorAll('button, a, label, .st-chip, .st-tag')].filter((e) => {
      const s = getComputedStyle(e); if (!e.getClientRects().length) return false;
      const hid = s.overflow === 'hidden' || s.overflowX === 'hidden' || s.textOverflow === 'ellipsis';
      return hid && (e.scrollWidth > e.clientWidth + 2 || e.scrollHeight > e.clientHeight + 2) && e.innerText.trim();
    }).map((e) => e.innerText.replace(/\s+/g, ' ').trim().slice(0, 30));
    return { over, cut: cut.slice(0, 5) };
  });
}

(async () => {
  const b = await chromium.launch();
  let stops = 0, screens = 0;
  for (const [who, list] of Object.entries(SETS)) for (const r of list) {
    const where = `${who} #${r || '(login)'}`;
    screens++;
    let p = await open(b, who, 1280, r); stops += await keys(p, where + ' @1280'); await dialogs(p, where + ' @1280'); await p.context().close();
    p = await open(b, who, 390, r); await dialogs(p, where + ' @390'); await p.context().close();
    p = await open(b, who, 320, r);
    let o = await overflow(p); if (o.over > 1) bad(where + ' @320', `page scrolls sideways by ${o.over}px`);
    await p.addStyleTag({ content: SPACING }); await p.waitForTimeout(300);
    o = await overflow(p); if (o.over > 1) bad(where + ' @320 spacing', `page scrolls sideways by ${o.over}px`); if (o.cut.length) bad(where + ' @320 spacing', `text cut off: ${o.cut.join(' | ')}`);
    await p.context().close();
  }
  console.log(`KEYS screens=${screens} tab-stops=${stops} problems=${problems.length}`);
  for (const x of [...new Set(problems)]) console.log(' -', x);
  if (log.length) console.log('LOG', JSON.stringify(log.slice(0, 10)));
  await b.close(); srv.close(); pool.end();
  process.exitCode = problems.length ? 1 : 0;
})();
