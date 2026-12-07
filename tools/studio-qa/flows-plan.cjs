// Coach plan: a free trial (a month; two months with the VIPCO coupon), then the coach app closes.
// 79 ₪ a month is shown, nothing is charged; parents are never locked.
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

    await step('day 1 without a coupon: the coach app is open (one-month trial), settings show 79 ₪ and 30 days', async () => {
      await setTrial(0, null);
      await open('studio/coach');
      expect(await lock.count() === 0, 'locked during the trial');
      expect(await c.getByRole('navigation').count() > 0, 'no app nav');
      await open('studio/coach/settings');
      const t = await c.getByRole('region', { name: 'המנוי שלי' }).innerText();
      expect(t.includes('₪79') && t.includes('התנסות חינם') && /עוד 30 ימים/.test(t), 'card: ' + t);
      expect(!/פיילוט|מה יהיה אחריה/.test(t), 'old pilot wording: ' + t);
      if (shots) await c.getByRole('region', { name: 'המנוי שלי' }).screenshot({ path: `${shots}/plan-trial.png` });
    });
    await step('last week of the trial: a note on the home screen', async () => {
      await setTrial(25, null);
      await open('studio/coach');
      expect((await c.locator('body').innerText()).includes('נשארו 5 ימים לתקופת ההתנסות'), 'no note');
    });
    await step('day 31 without a coupon: closed, 79 ₪, data kept message, no tab by link', async () => {
      await setTrial(31, null);
      await open('studio/coach');
      expect(await lock.count() === 1, 'not locked');
      const t = await c.locator('body').innerText();
      expect(t.includes('תקופת ההתנסות הסתיימה') && t.includes('₪79') && t.includes('הנתונים שלך שמורים'), 'lock text: ' + t.slice(0, 200));
      expect(await c.getByRole('navigation').count() === 0, 'app nav behind the lock');
      if (shots) await c.screenshot({ path: `${shots}/plan-expired.png` });
      await open('studio/coach/money');
      expect(await lock.count() === 1, 'money tab opened while locked');
    });
    await step('wrong coupon is refused', async () => {
      await lock.getByLabel('קוד קופון').fill('nothing'); await lock.getByRole('button', { name: 'כניסה' }).click(); await c.waitForTimeout(800);
      expect((await lock.innerText()).includes('קוד הקופון לא תקין'), 'no error');
    });
    await step('day 31 + VIPCO: open again (two-month trial), saved', async () => {
      await lock.getByLabel('קוד קופון').fill(' VipCo '); await lock.getByRole('button', { name: 'כניסה' }).click(); await c.waitForTimeout(1500);
      expect(await lock.count() === 0, 'still locked');
      const r = await q(`select coupon_code from coaching_businesses where id = $1`, [B]);
      expect(r[0].coupon_code === 'vipco', 'not saved');
      await open('studio/coach/settings');
      const t = await c.getByRole('region', { name: 'המנוי שלי' }).innerText();
      expect(t.includes('VIPCO') && /עוד 29 ימים/.test(t), 'card: ' + t);
    });
    await step('day 61 with VIPCO: closed; VIPCO again does not reopen', async () => {
      await setTrial(61, 'vipco');
      await open('studio/coach');
      expect(await lock.count() === 1, 'not locked');
      await lock.getByLabel('קוד קופון').fill('vipco'); await lock.getByRole('button', { name: 'כניסה' }).click(); await c.waitForTimeout(1000);
      expect(await lock.count() === 1 && (await lock.innerText()).includes('כבר לא פותח'), 'reopened or no message');
    });
    await step('parent is not locked while the coach is closed', async () => {
      const f = await page(b, 'parent1');
      await f.goto('http://localhost:4201/#studio/family'); await f.waitForTimeout(1800);
      expect(await f.getByRole('region', { name: 'פתיחת סביבת המאמן' }).count() === 0, 'parent locked');
      expect(await f.getByRole('navigation').count() > 0, 'family app not shown');
    });
    await step('new coach signs up with VIPCO: wrong code stops, VIPCO gives two months', async () => {
      const n = await page(b, 'newbie');
      await n.goto('http://localhost:4201/#studio/coach'); await n.waitForTimeout(1800);
      expect((await n.locator('body').innerText()).includes('בוא נקים את העסק שלך'), 'no setup');
      const t1 = await n.locator('body').innerText();
      expect(t1.includes('חודש התנסות חינם, בלי כרטיס אשראי'), 'no trial line');
      await n.getByLabel('קוד קופון (לא חובה)').fill('bad-code'); await n.getByRole('button', { name: 'המשך' }).click(); await n.waitForTimeout(800);
      expect((await n.locator('body').innerText()).includes('קוד הקופון לא תקין'), 'bad code passed');
      await n.getByLabel('קוד קופון (לא חובה)').fill('VIPCO'); await n.getByRole('button', { name: 'המשך' }).click(); await n.waitForTimeout(800);
      expect((await n.locator('body').innerText()).includes('חודשיים התנסות חינם עם הקופון'), 'step 2 text: ' + (await n.locator('body').innerText()).slice(0, 300));
      if (shots) await n.screenshot({ path: `${shots}/plan-signup-coupon.png` });
      await n.getByRole('button', { name: 'דלג, אצור אימונים אחר כך' }).click();
      await n.waitForTimeout(2000);
      const r = await q(`select coupon_code, trial_started_at > now() - interval '1 minute' as fresh from coaching_businesses where owner_id = 'a0000000-0000-4000-8000-0000000000e1'`);
      expect(r.length === 1 && r[0].coupon_code === 'vipco' && r[0].fresh, 'business: ' + JSON.stringify(r));
      await n.goto('http://localhost:4201/#studio/coach/settings'); await n.waitForTimeout(1800);
      expect(/עוד 60 ימים/.test(await n.getByRole('region', { name: 'המנוי שלי' }).innerText()), '60 days not shown');
    });
  } finally {
    await setTrial(0, 'vipco');
  }
  console.log(fails ? fails + ' FAILED' : 'ALL PASS');
  await b.close(); srv.close(); pool.end(); process.exit(fails ? 1 : 0);
})();
