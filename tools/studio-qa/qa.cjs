process.env.QA_DB = process.env.QA_DB || 'iplays_qa';
const { chromium } = require('playwright'); const http = require('http'); const fs = require('fs'); const path = require('path');
const { handle, pool } = require('./rest.cjs');
const DIST = process.env.QA_DIST || '/var/tmp/studio-qa/dist';
const srv = http.createServer((q, r) => { let f = path.join(DIST, decodeURIComponent(q.url.split('?')[0])); if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) f = path.join(DIST, 'index.html');
  const ext = path.extname(f); r.setHeader('content-type', { '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html', '.svg': 'image/svg+xml' }[ext] || 'application/octet-stream'); r.end(fs.readFileSync(f)); }).listen(4201);
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const USERS = { coach: 'a0000000-0000-4000-8000-0000000000c1', parent1: 'a0000000-0000-4000-8000-0000000000a1', parent2: 'a0000000-0000-4000-8000-0000000000a2', newbie: 'a0000000-0000-4000-8000-0000000000e1', coach2: 'a0000000-0000-4000-8000-0000000000e2' };
const log = [];
async function page(browser, who, width) {
  // who = null: a visitor with no account (no session at all)
  const uid = who ? USERS[who] : null;
  const jwt = b64({ alg: 'HS256' }) + '.' + b64({ sub: uid, role: 'authenticated', exp: 4102444800 }) + '.sig';
  const session = uid ? { access_token: jwt, refresh_token: 'x', expires_at: 4102444800, expires_in: 3600, token_type: 'bearer', user: { id: uid, aud: 'authenticated', role: 'authenticated', email: who + '@qa.invalid', app_metadata: {}, user_metadata: { has_password: true } } } : null;
  const ctx = await browser.newContext({ viewport: { width: width || 390, height: 844 }, locale: 'he-IL', timezoneId: 'Asia/Jerusalem' });
  await ctx.addInitScript((s) => { try { if (s) localStorage.setItem('sb-stg-auth-token', JSON.stringify(s)); localStorage.setItem('iplays.a2hs.dismissed', '1'); if (s) localStorage.setItem('iplays.installHintClosed', 'installed'); } catch {} }, session);
  await ctx.route('http://stg.local/**', async (route) => {
    const req = route.request();
    const res = await handle({ method: req.method(), url: req.url(), headers: req.headers(), body: req.postData() });
    if (res.status >= 400) log.push({ who, kind: 'api', status: res.status, url: req.method() + ' ' + req.url().replace('http://stg.local', '').slice(0, 140), body: res.body.slice(0, 220), at: p.url() });
    await route.fulfill({ status: res.status, headers: res.headers, body: res.body });
  });
  const p = await ctx.newPage();
  p.on('pageerror', (e) => log.push({ who, kind: 'pageerror', msg: e.message.slice(0, 200), at: p.url() }));
  p.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) log.push({ who, kind: 'console', msg: m.text().slice(0, 200), at: p.url() }); });
  p.on('dialog', (d) => d.dismiss()); p.setDefaultTimeout(5000);
  return p;
}
/** On the phone calendar board (one day at a time): open days, this week then next, until an item matches
 * (a name pattern, or an item id as a string). */
async function findOnBoard(p, name) {
  for (let w = 0; w < 2; w++) {
    const tabs = p.getByRole('tablist', { name: 'בחירת יום' }).getByRole('tab');
    for (let i = 0; i < await tabs.count(); i++) {
      await tabs.nth(i).click(); await p.waitForTimeout(150);
      const hit = typeof name === 'string' ? p.locator(`[data-id="${name}"]`) : p.getByRole('button', { name });
      if (await hit.count()) return hit.first();
    }
    await p.getByRole('button', { name: 'השבוע הבא' }).click(); await p.waitForTimeout(1000);
  }
  throw new Error('not on the board: ' + name);
}
module.exports = { page, log, srv, pool, USERS, findOnBoard };
