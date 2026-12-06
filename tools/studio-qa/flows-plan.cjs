// Coach plan: a coach without a coupon is locked (79 ₪ a month shown), a wrong code is refused,
// VIPCO (100%) opens the coach app and is saved; the settings card then shows 0 ₪; parents are not locked.
const { chromium } = require('playwright');
const { page, srv, pool } = require('./qa.cjs');
const q = (s, a) => pool.query(s, a).then((r) => r.rows);
const shots = process.env.QA_SHOTS || '';
const B = 'b0000000-0000-4000-8000-000000000001';
let fails = 0;
const step = async (n, fn) => { try { await fn(); console.log('PASS', n); } catch (e) { fails++; console.log('FAIL', n, '-', e.message.split('\n')[0]); } };
const expect = (c, m) => { if (!c) throw new Error(m); };
(async () => {
  const b = await chromium.launch();
  await q(`update coaching_businesses set coupon_code = null, coupon_at = null where id = $1`, [B]);
  try {
    const c = await page(b, 'coach');
    await c.goto('http://localhost:4201/#studio/coach'); await c.waitForTimeout(1800);
    const lock = c.getByRole('region', { name: 'פתיחת סביבת המאמן' });
    await step('coach without a coupon is locked, sees 79 ₪ a month', async () => {
      expect(await lock.count() === 1, 'no lock screen');
      expect((await lock.innerText()).includes('₪79'), 'no price: ' + await lock.innerText());
      expect(await c.getByRole('navigation').count() === 0, 'app nav visible behind the lock');
      if (shots) await c.screenshot({ path: `${shots}/plan-locked.png` });
    });
    await step('a locked coach cannot reach a tab by link', async () => {
      await c.goto('http://localhost:4201/#studio/coach/money'); await c.waitForTimeout(1500);
      expect(await lock.count() === 1, 'money tab opened while locked');
    });
    await step('wrong coupon is refused', async () => {
      await lock.getByLabel('קוד קופון').fill('nothing'); await lock.getByRole('button', { name: 'כניסה' }).click(); await c.waitForTimeout(800);
      expect((await lock.innerText()).includes('קוד הקופון לא תקין'), 'no error');
    });
    await step('VIPCO opens the coach app and is saved', async () => {
      await lock.getByLabel('קוד קופון').fill('VIPCO'); await lock.getByRole('button', { name: 'כניסה' }).click(); await c.waitForTimeout(1500);
      expect(await lock.count() === 0, 'still locked');
      expect(await c.getByRole('navigation').count() > 0, 'no app nav');
      const r = await q(`select coupon_code from coaching_businesses where id = $1`, [B]);
      expect(r[0].coupon_code === 'vipco', 'not saved');
    });
    await step('settings card: 0 ₪ with VIPCO, no remove button', async () => {
      await c.goto('http://localhost:4201/#studio/coach/settings'); await c.waitForTimeout(1500);
      const card = c.getByRole('region', { name: 'המנוי שלי' });
      const t = await card.innerText();
      expect(t.includes('₪0') && t.includes('100% הנחה'), 'not shown: ' + t);
      expect(await card.getByRole('button', { name: 'הסרה' }).count() === 0, 'remove button shown');
      if (shots) await card.screenshot({ path: `${shots}/plan-vipco.png` });
    });
    await step('parent is not locked while the coach has no coupon', async () => {
      await q(`update coaching_businesses set coupon_code = null where id = $1`, [B]);
      const f = await page(b, 'parent1');
      await f.goto('http://localhost:4201/#studio/family'); await f.waitForTimeout(1800);
      expect(await f.getByRole('region', { name: 'פתיחת סביבת המאמן' }).count() === 0, 'parent locked');
      expect(await f.getByRole('navigation').count() > 0, 'family app not shown');
    });
  } finally {
    await q(`update coaching_businesses set coupon_code = 'vipco', coupon_at = now() where id = $1`, [B]);
  }
  console.log(fails ? fails + ' FAILED' : 'ALL PASS');
  await b.close(); srv.close(); pool.end(); process.exit(fails ? 1 : 0);
})();
