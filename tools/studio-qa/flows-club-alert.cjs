// Super Admin alert: a banner on every screen while a club waits for approval, gone once handled.
const { chromium } = require('playwright');
const { page, log, srv, pool } = require('./qa.cjs');
const res = [];
const q = async (sql, v) => (await pool.query(sql, v)).rows;
async function step(name, fn) {
  const before = log.length; console.error(name);
  try { await fn(); const errs = log.slice(before); res.push((errs.length ? 'WARN ' : 'PASS ') + name + (errs.length ? ' :: ' + errs.map((e) => e.kind + ' ' + (e.url || e.msg) + ' ' + (e.body || '')).join(' || ').slice(0, 400) : '')); }
  catch (e) { res.push('FAIL ' + name + ' :: ' + e.message.split('\n')[0].slice(0, 200)); }
}
const expect = (ok, msg) => { if (!ok) throw new Error(msg); };
const go = async (p, h) => { await p.goto('about:blank'); await p.goto('http://localhost:4201/#' + h); await p.waitForTimeout(1800); };
const shots = process.env.QA_SHOTS || '';
const ADMIN = 'a0000000-0000-4000-8000-0000000000a2';
const COACH_EMAIL_USER = 'coach';
(async () => {
  await q(`insert into platform_admins (user_id) values ($1)`, [ADMIN]);
  const [club] = await q(`insert into clubs (name, city, kind, status, source) values ('הפועל בדיקה', 'רמת גן', 'club', 'pending_verification', 'manual') returning id`);
  const b = await chromium.launch();
  const a = await page(b, 'parent2');
  const c = await page(b, COACH_EMAIL_USER);
  await step('admin: banner on the studio home', async () => {
    await go(a, 'studio');
    const alert = a.locator('.ip-admin-alert');
    expect(await alert.count() === 1, 'no banner');
    expect((await alert.innerText()).includes('הפועל בדיקה'), 'text: ' + await alert.innerText());
    if (shots) await a.screenshot({ path: `${shots}/admin-alert.png` });
  });
  await step('admin: bell notification queued by the trigger', async () => {
    const n = await q(`select count(*)::int n from notification_outbox where ref_id = $1 and user_id = $2`, [club.id, ADMIN]);
    expect(n[0].n === 1, 'outbox ' + n[0].n);
  });
  await step('coach (not admin): no banner', async () => {
    await go(c, 'studio');
    expect(await c.locator('.ip-admin-alert').count() === 0, 'banner shown to a coach');
  });
  await step('admin: banner opens the requests screen and hides there', async () => {
    await go(a, 'studio');
    await a.locator('.ip-admin-alert').click(); await a.waitForTimeout(1800);
    expect(a.url().includes('#clubrequests'), 'url ' + a.url());
    expect(await a.locator('.ip-admin-alert').count() === 0, 'banner still on requests screen');
  });
  await step('admin: after approval the banner is gone', async () => {
    await q(`update clubs set status = 'verified' where id = $1`, [club.id]);
    await go(a, 'studio');
    expect(await a.locator('.ip-admin-alert').count() === 0, 'banner still shown');
  });
  await b.close(); srv.close(); pool.end();
  console.log(res.join('\n'));
})();
