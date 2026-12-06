// Coach plan: 79 ₪ a month, coupon VIPCO gives 100% off, wrong code refused, coupon can be removed.
const { chromium } = require('playwright');
const { page, srv, pool } = require('./qa.cjs');
const q = (s, a) => pool.query(s, a).then((r) => r.rows);
const shots = process.env.QA_SHOTS || '';
let fails = 0;
const step = async (n, fn) => { try { await fn(); console.log('PASS', n); } catch (e) { fails++; console.log('FAIL', n, '-', e.message.split('\n')[0]); } };
const expect = (c, m) => { if (!c) throw new Error(m); };
(async () => {
  const b = await chromium.launch();
  const c = await page(b, 'coach');
  await c.goto('http://localhost:4201/#studio/coach/settings'); await c.waitForTimeout(1800);
  const card = c.getByRole('region', { name: 'המנוי שלי' });
  await step('coach sees 79 ₪ a month', async () => {
    expect((await card.innerText()).includes('₪79'), 'no price: ' + await card.innerText());
    if (shots) await card.screenshot({ path: `${shots}/plan-price.png` });
  });
  await step('wrong coupon is refused', async () => {
    await card.getByLabel('קוד קופון').fill('nothing'); await card.getByRole('button', { name: 'הפעלה' }).click(); await c.waitForTimeout(800);
    expect((await card.innerText()).includes('קוד הקופון לא תקין'), 'no error');
  });
  await step('VIPCO gives 100% off and is saved', async () => {
    await card.getByLabel('קוד קופון').fill('VIPCO'); await card.getByRole('button', { name: 'הפעלה' }).click(); await c.waitForTimeout(800);
    const t = await card.innerText();
    expect(t.includes('₪0') && t.includes('100% הנחה'), 'not applied: ' + t);
    const r = await q(`select coupon_code from coaching_businesses where id = 'b0000000-0000-4000-8000-000000000001'`);
    expect(r[0].coupon_code === 'vipco', 'not saved');
    if (shots) await card.screenshot({ path: `${shots}/plan-vipco.png` });
  });
  await step('remove the coupon: back to 79 ₪', async () => {
    await card.getByRole('button', { name: 'הסרה' }).click(); await c.waitForTimeout(800);
    expect((await card.innerText()).includes('₪79') && !(await card.innerText()).includes('הנחה'), 'not removed');
  });
  console.log(fails ? fails + ' FAILED' : 'ALL PASS');
  await b.close(); srv.close(); pool.end(); process.exit(fails ? 1 : 0);
})();
