// UI audit: visits every studio screen as coach, family, newcomer and visitor at phone and desktop width,
// takes a screenshot and reports design leftovers (old V1 classes, fonts, colours, logo), RTL and overflow.
const { chromium } = require('playwright');
const { page, log, srv, pool } = require('./qa.cjs');
const fs = require('fs');
const OUT = process.env.QA_AUDIT || '/var/tmp/audit';
const q = (s, a) => pool.query(s, a).then((r) => r.rows);
const BIZ = 'b0000000-0000-4000-8000-000000000001';
const OLD = { 'rgb(11, 31, 59)': 'navy #0B1F3B', 'rgb(124, 242, 61)': 'lime #7CF23D', 'rgb(61, 165, 255)': 'blue #3DA5FF' };
async function audit(p) {
  return p.evaluate((OLD) => {
    const vis = (e) => { const r = e.getBoundingClientRect(); const s = getComputedStyle(e); return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none'; };
    const all = [...document.querySelectorAll('body *')].filter(vis);
    const ip = all.filter((e) => [...e.classList].some((c) => c.startsWith('ip-'))).map((e) => [...e.classList].filter((c) => c.startsWith('ip-'))[0]);
    const fonts = {}; const cols = {};
    for (const e of all) {
      const own = [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim());
      const s = getComputedStyle(e);
      if (own) { const f = s.fontFamily.split(',')[0].replace(/["']/g, '').trim(); fonts[f] = (fonts[f] || 0) + 1; if (f !== 'Rubik' && f !== 'Barlow Condensed' && !fonts['@' + f]) fonts['@' + f] = (e.className && String(e.className.baseVal ?? e.className).slice(0, 30)) || e.tagName; }
      for (const k of ['color', 'backgroundColor', 'borderTopColor']) { const v = s[k].replace(/rgba\((\d+), (\d+), (\d+), 1\)/, 'rgb($1, $2, $3)'); if (OLD[v] && (k !== 'borderTopColor' || parseFloat(s.borderTopWidth) > 0)) { const key = OLD[v] + ' ' + k; cols[key] = cols[key] || (e.className && String(e.className).slice(0, 40)) || e.tagName; } }
    }
    const text = document.body.innerText;
    const words = ['iplays', 'Club OS', 'מועדון', 'קבוצה', 'ליגה', 'IFA', 'התאחדות', 'אקדמיה', 'סגל', 'מנהל מקצועי'].filter((w) => w === 'iplays' ? /(^|[^P])iplays/.test(text) : text.includes(w));
    const imgs = [...document.querySelectorAll('img,svg[aria-label]')].filter(vis).map((i) => i.getAttribute('src') || i.getAttribute('aria-label')).filter((s) => /logo|iplays/i.test(s || ''));
    return { dir: document.documentElement.dir || getComputedStyle(document.body).direction, bodyBg: getComputedStyle(document.body).backgroundColor, overflowX: document.documentElement.scrollWidth - innerWidth,
      ip: [...new Set(ip)].slice(0, 12), ipCount: ip.length, fonts, cols, words, imgs, h1: (document.querySelector('h1,h2') || {}).innerText };
  }, OLD);
}
(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  await q(`insert into coaching_invites (business_id, created_by) values ($1, 'a0000000-0000-4000-8000-0000000000c1')`, [BIZ]).catch((e) => console.log('invite', e.message));
  const tok = (await q(`select token from coaching_invites order by created_at desc limit 1`))[0]?.token;
  await q(`insert into coaching_public_pages (business_id, slug, published) values ($1, 'qa-coach', true)`, [BIZ]).catch((e) => console.log('page', e.message));
  const kid = (await q(`select player_id from player_guardians where user_id = 'a0000000-0000-4000-8000-0000000000a2' limit 1`))[0].player_id;
  const routes = {
    visitor: ['', 'c/qa-coach', 'private-coach/join/' + tok, 'studio/coach'],
    newbie: ['', 'studio', 'studio/coach', 'studio/family'],
    coach: ['studio/coach/dash', 'studio/coach/today', 'studio/coach/calendar', 'studio/coach/players', 'studio/coach/trainees/' + kid, 'studio/coach/plans', 'studio/coach/library', 'studio/coach/money', 'studio/coach/settings', 'studio/coach/messages', 'studio/coach/share', 'studio/coach/run/c0000000-0000-4000-8000-000000000001', 'studio/coach/report/c0000000-0000-4000-8000-000000000003', 'me', 'feedback', 'c/qa-coach'],
    parent2: ['studio/family/home', 'studio/family/calendar', 'studio/family/card', 'studio/family/file', 'studio/family/profile', 'studio/family/messages', 'studio/family/add-child', 'private-coach/join/' + tok, 'me', 'feedback'],
  };
  const b = await chromium.launch();
  const rows = [];
  for (const width of [390, 1280]) for (const [who, list] of Object.entries(routes)) {
    const p = await page(b, who === 'visitor' ? null : who, width);
    for (const r of list) {
      await p.goto('about:blank'); await p.goto('http://localhost:4201/#' + r); await p.waitForTimeout(1800);
      const later = p.getByRole('button', { name: /^לא עכשיו/ }); if (await later.count()) await later.first().click().catch(() => undefined);
      const a = await audit(p);
      const name = `${width}-${who}-${r.replace(/[\/]/g, '_').replace(/[0-9a-f-]{36}/, 'id').slice(0, 50) || 'root'}`;
      await p.screenshot({ path: `${OUT}/${name}.png`, fullPage: true });
      rows.push({ name, url: p.url().split('#')[1] || '', ...a });
    }
    await p.context().close();
  }
  fs.writeFileSync(`${OUT}/audit.json`, JSON.stringify({ rows, log }, null, 1));
  for (const x of rows) console.log(x.name, '→', x.url, '| h:', (x.h1 || '').slice(0, 30).replace(/\n/g, ' '), '| ip:', x.ipCount, x.ip.join(','), '| fonts:', JSON.stringify(x.fonts), '| old:', JSON.stringify(x.cols), '| words:', x.words.join(','), '| ovf:', x.overflowX, '| bg:', x.bodyBg, x.dir);
  console.log('LOG', JSON.stringify(log.slice(0, 30)));
  await b.close(); srv.close(); pool.end();
})();
