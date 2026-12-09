// Coach plan during the free launch (LAUNCH_FREE, user decision 2026-12-07): nobody is locked, whatever the
// trial on the server says; the price is shown struck through with "free"; no countdown, no coupon, no card.
const { chromium } = require('playwright');
const { page, srv, pool } = require('./qa.cjs');
const q = (s, a) => pool.query(s, a).then((r) => r.rows);
const shots = process.env.QA_SHOTS || '';
const B = 'b0000000-0000-4000-8000-000000000001';
let fails = 0;
const step = async (n, fn) => { try { await fn(); console.log('PASS', n); } catch (e) { fails++; console.log('FAIL', n, '-', e.message.split('\n')[0]); } };
const expect = (c, m) => { if (!c) throw new Error(m); };
const setTrial = (daysAgo, coupon) => q(`update coaching_businesses set trial_started_at = now() - make_interval(days => $2), coupon_code = $3, coupon_at = case when $3::text is null then null else now() end where id = $1`, [B, daysAgo, coupon]);
(async () => {
  const b = await chromium.launch();
  try {
    const c = await page(b, 'coach');
    const lock = c.getByRole('region', { name: 'פתיחת סביבת המאמן' });
    const open = async (h) => { await c.goto('about:blank'); await c.goto('http://localhost:4201/#' + h); await c.waitForTimeout(1800); };

    await step('a coach long past the trial, without a coupon, is not locked', async () => {
      await setTrial(90, null);
      for (const h of ['studio/coach', 'studio/coach/money']) {
        await open(h);
        expect(await lock.count() === 0, 'locked at ' + h);
        expect(await c.getByRole('navigation').count() > 0, 'no app nav at ' + h);
      }
    });
    await step('settings: "free" and NO list price (user 2026-12-09), no countdown, no coupon field', async () => {
      await open('studio/coach/settings');
      const card = c.getByRole('region', { name: 'המנוי שלי' });
      const t = await card.innerText();
      expect(!t.includes('79') && t.includes('חינם') && t.includes('בלי כרטיס אשראי'), 'card: ' + t);
      expect(await card.locator('s').count() === 0, 'no struck-through price');
      expect(!/ימים|התנסות|קופון|פיילוט/.test(t), 'trial/coupon wording: ' + t);
      expect(await card.getByLabel('קוד קופון').count() === 0, 'coupon field shown');
      if (shots) await card.screenshot({ path: `${shots}/plan-free.png` });
    });
    await step('no trial note on the home screen', async () => {
      await setTrial(25, null);
      await open('studio/coach');
      expect(!(await c.locator('body').innerText()).includes('לתקופת ההתנסות'), 'trial note shown');
    });
    await step('parent is not locked', async () => {
      const f = await page(b, 'parent1');
      await f.goto('http://localhost:4201/#studio/family'); await f.waitForTimeout(1800);
      expect(await f.getByRole('region', { name: 'פתיחת סביבת המאמן' }).count() === 0, 'parent locked');
      expect(await f.getByRole('navigation').count() > 0, 'family app not shown');
    });
    await step('new coach: setup without a coupon field, "free, no limit, no card", straight into the app', async () => {
      const n = await page(b, 'newbie');
      await n.goto('http://localhost:4201/#studio/coach'); await n.waitForTimeout(1800);
      const t1 = await n.locator('body').innerText();
      expect(t1.includes('בוא נקים את העסק שלך') && t1.includes('חינם, בלי הגבלה ובלי כרטיס אשראי'), 'setup: ' + t1.slice(0, 300));
      expect(await n.getByLabel('קוד קופון (לא חובה)').count() === 0, 'coupon field shown');
      await n.getByRole('radio', { name: /כדורגל/ }).first().click(); await n.getByRole('button', { name: 'המשך' }).click(); await n.waitForTimeout(600);
      await n.getByRole('button', { name: 'דלג, אצור אימונים אחר כך' }).click(); await n.waitForTimeout(2000);
      await n.goto('http://localhost:4201/#studio/coach'); await n.waitForTimeout(1800);
      expect(await n.getByRole('region', { name: 'פתיחת סביבת המאמן' }).count() === 0, 'new coach locked');
      expect(await n.getByRole('navigation').count() > 0, 'no app nav');
      if (shots) await n.screenshot({ path: `${shots}/plan-new-coach.png` });
    });
  } finally {
    await setTrial(0, 'vipco');
  }
  console.log(fails ? fails + ' FAILED' : 'ALL PASS');
  await b.close(); srv.close(); pool.end(); process.exit(fails ? 1 : 0);
})();
