// Back arrow in the studio header: shown on every page except the first tab when opened directly; steps back, else goes home.
const { chromium } = require('playwright');
const { page, srv, pool } = require('./qa.cjs');
const shots = process.env.QA_SHOTS || '';
let fails = 0;
const step = async (n, fn) => { try { await fn(); console.log('PASS', n); } catch (e) { fails++; console.log('FAIL', n, '-', e.message.split('\n')[0]); } };
const expect = (c, m) => { if (!c) throw new Error(m); };
const back = (p) => p.getByRole('button', { name: 'חזרה', exact: true });
(async () => {
  const b = await chromium.launch();
  const c = await page(b, 'coach');
  await step('coach: no arrow on the first tab opened directly, arrow after moving', async () => {
    await c.goto('http://localhost:4201/#studio/coach/dash'); await c.waitForTimeout(1500);
    expect(await back(c).count() === 0, 'arrow on home');
    await c.getByRole('link', { name: 'תשלומים' }).click(); await c.waitForTimeout(800);
    expect(await back(c).count() === 1, 'no arrow on payments');
    if (shots) await c.screenshot({ path: `${shots}/coach-money-back.png` });
    await c.getByRole('link', { name: 'מתאמנים' }).click(); await c.waitForTimeout(800);
    await back(c).click(); await c.waitForTimeout(800);
    expect(c.url().endsWith('#studio/coach/payments'), 'back went to ' + c.url());
    await back(c).click(); await c.waitForTimeout(800);
    expect(c.url().endsWith('#studio/coach/dash'), 'second back went to ' + c.url());
  });
  await step('coach: a page opened from a link goes home', async () => {
    await c.goto('about:blank'); await c.goto('http://localhost:4201/#studio/coach/settings'); await c.waitForTimeout(1500);
    await back(c).click(); await c.waitForTimeout(800);
    expect(/#studio\/coach(\/dash)?$/.test(c.url()), 'went to ' + c.url());
  });
  const f = await page(b, 'parent2');
  await step('family: arrow on the calendar, back to home', async () => {
    await f.goto('http://localhost:4201/#studio/family/home'); await f.waitForTimeout(1500);
    await f.getByRole('navigation').getByRole('link', { name: 'יומן' }).first().click(); await f.waitForTimeout(800);
    if (shots) await f.screenshot({ path: `${shots}/family-calendar-back.png` });
    await back(f).click(); await f.waitForTimeout(800);
    expect(f.url().endsWith('#studio/family/home'), 'went to ' + f.url());
  });
  console.log(fails ? fails + ' FAILED' : 'ALL PASS');
  await b.close(); srv.close(); pool.end(); process.exit(fails ? 1 : 0);
})();
