// Avatar menu: "צוות מאמנים" opens the staff page (invite a coach); "העבר לאחר" shares iPlays.
const { chromium } = require('playwright');
const { page, log, srv, pool } = require('./qa.cjs');
const res = [];
async function step(name, fn) {
  const before = log.length; console.error(name);
  try { await fn(); const errs = log.slice(before); res.push((errs.length ? 'WARN ' : 'PASS ') + name + (errs.length ? ' :: ' + errs.map((e) => e.kind + ' ' + (e.url || e.msg)).join(' || ').slice(0, 300) : '')); }
  catch (e) { res.push('FAIL ' + name + ' :: ' + e.message.split('\n')[0].slice(0, 200)); }
}
const expect = (ok, msg) => { if (!ok) throw new Error(msg); };
const go = async (p, h) => { await p.goto('about:blank'); await p.goto('http://localhost:4201/#' + h); await p.waitForTimeout(1800); };
const shots = process.env.QA_SHOTS || '';
(async () => {
  const b = await chromium.launch();
  const c = await page(b, 'coach');
  const f = await page(b, 'parent1');
  await step('coach: menu -> staff page with invite button', async () => {
    await go(c, 'studio/coach');
    await c.getByRole('button', { name: 'תפריט' }).first().click();
    await c.getByRole('button', { name: /צוות מאמנים/ }).click(); await c.waitForTimeout(1500);
    expect(c.url().includes('#studio/coach/staff'), 'url ' + c.url());
    expect(await c.getByRole('button', { name: /הזמנת מאמן/ }).count() === 1, 'no invite button');
    await c.getByRole('button', { name: /הזמנת מאמן/ }).click(); await c.waitForTimeout(1200);
    expect(await c.getByRole('link', { name: /וואטסאפ/ }).count() >= 1, 'no whatsapp link');
    if (shots) await c.screenshot({ path: `${shots}/staff-page.png` });
  });
  await step('coach: share button calls the share sheet', async () => {
    await go(c, 'studio/coach');
    await c.evaluate(() => { window.__shared = null; navigator.share = async (d) => { window.__shared = d; }; });
    await c.getByRole('button', { name: 'תפריט' }).first().click();
    await c.getByRole('button', { name: /העבר לאחר/ }).click(); await c.waitForTimeout(500);
    const d = await c.evaluate(() => window.__shared);
    expect(d && d.url === 'https://iplays.io', 'shared ' + JSON.stringify(d));
  });
  await step('family: share button shown, no staff entry', async () => {
    await go(f, 'studio/family');
    await f.getByRole('button', { name: 'תפריט' }).first().click();
    expect(await f.getByRole('button', { name: /העבר לאחר/ }).count() === 1, 'no share');
    expect(await f.getByRole('button', { name: /צוות מאמנים/ }).count() === 0, 'staff shown to family');
  });
  for (const x of res) console.log(x);
  await b.close(); srv.close(); pool.end();
})();
