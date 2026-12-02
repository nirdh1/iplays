// Payments: the coach sets Bit / PayBox / cash, the family reports a payment, the coach confirms
// or rejects, and only a confirmed report reaches the coach's books.
const { chromium } = require('playwright');
const { page, log, srv, pool } = require('./qa.cjs');
const res = [];
const q = async (sql, v) => (await pool.query(sql, v)).rows;
async function step(name, fn) {
  const before = log.length; console.error(name);
  try { await fn(); const errs = log.slice(before); res.push((errs.length ? 'WARN ' : 'PASS ') + name + (errs.length ? ' :: ' + errs.map((e) => e.kind + ' ' + (e.url || e.msg) + ' ' + (e.body || '')).join(' || ').slice(0, 400) : '')); }
  catch (e) { const errs = log.slice(before); res.push('FAIL ' + name + ' :: ' + e.message.split('\n')[0].slice(0, 200) + (errs.length ? ' || ' + errs.map((x) => x.kind + ' ' + (x.url || x.msg) + ' ' + (x.body || '')).join(' || ').slice(0, 300) : '')); }
}
const expect = (ok, msg) => { if (!ok) throw new Error(msg); };
const go = async (p, h) => { await p.goto('about:blank'); await p.goto('http://localhost:4201/#' + h); await p.waitForTimeout(1500); };
const BIZ = 'b0000000-0000-4000-8000-000000000001';
const shots = process.env.QA_SHOTS || '';
const shot = async (p, name) => { if (shots) await p.screenshot({ path: `${shots}/${name}.png`, fullPage: true }); };
(async () => {
  const b = await chromium.launch();
  const c = await page(b, 'coach');
  const f1 = await page(b, 'parent1');
  await step('family sees no pay button before the coach sets one up (cash only)', async () => {
    await q(`update coaching_businesses set pay_cash=false where id=$1`, [BIZ]);
    await go(f1, 'studio/family/home');
    expect(!(await f1.getByRole('button', { name: 'תשלום למאמן' }).count()), 'pay button shown with nothing set');
  });
  await step('coach sets Bit, PayBox and cash in settings', async () => {
    await go(c, 'studio/coach/settings');
    await c.getByLabel('מספר לביט').fill('050-1234567');
    await c.getByLabel('קישור PayBox').fill('https://payboxapp.page.link/abc');
    await c.getByLabel('מקבל גם מזומן').check();
    await shot(c, 'coach-settings');
    await c.getByRole('button', { name: 'שמירה', exact: true }).first().click(); await c.waitForTimeout(1000);
    const r = (await q(`select pay_bit_phone, pay_paybox_url, pay_cash from coaching_businesses where id=$1`, [BIZ]))[0];
    expect(r.pay_bit_phone === '050-1234567' && r.pay_paybox_url === 'https://payboxapp.page.link/abc' && r.pay_cash, 'not saved ' + JSON.stringify(r));
  });
  await step('coach settings rejects a non-https PayBox link', async () => {
    await go(c, 'studio/coach/settings');
    await c.getByLabel('קישור PayBox').fill('payboxapp.page.link/x');
    await c.getByRole('button', { name: 'שמירה', exact: true }).first().click(); await c.waitForTimeout(500);
    expect((await c.locator('body').innerText()).includes('https://'), 'no error shown');
  });
  await step('family reports a Bit payment', async () => {
    await go(f1, 'studio/family/home');
    await f1.getByRole('button', { name: 'תשלום למאמן' }).click(); await f1.waitForTimeout(300);
    await f1.getByLabel('סכום (₪)').fill('150');
    await f1.getByRole('radio', { name: 'ביט' }).click();
    expect((await f1.locator('body').innerText()).includes('050-1234567'), 'bit phone not shown');
    await f1.getByLabel(/הערה למאמן/).fill('אימון אישי');
    await shot(f1, 'family-pay-bit');
    await f1.getByRole('button', { name: 'שילמתי' }).click(); await f1.waitForTimeout(1000);
    expect((await q(`select count(*)::int n from coaching_pay_reports where method='bit' and amount=150 and status='pending'`))[0].n === 1, 'no report');
    expect((await q(`select count(*)::int n from notification_outbox where kind='payment' and user_id='a0000000-0000-4000-8000-0000000000c1'`))[0].n === 1, 'coach not notified');
    expect((await f1.locator('body').innerText()).includes('מחכה לאישור המאמן'), 'pending not shown');
    await shot(f1, 'family-pending');
  });
  await step('family PayBox shows the coach link', async () => {
    await go(f1, 'studio/family/home');
    await f1.getByRole('button', { name: 'תשלום למאמן' }).click(); await f1.waitForTimeout(300);
    await f1.getByRole('radio', { name: 'PayBox' }).click();
    expect(await f1.getByRole('link', { name: 'פתיחת PayBox של המאמן' }).getAttribute('href') === 'https://payboxapp.page.link/abc', 'paybox link');
  });
  await step('family reports cash, then withdraws it', async () => {
    await go(f1, 'studio/family/home');
    await f1.getByRole('button', { name: 'תשלום למאמן' }).click(); await f1.waitForTimeout(300);
    await f1.getByLabel('סכום (₪)').fill('100');
    await f1.getByRole('radio', { name: 'מזומן' }).click();
    await f1.getByRole('button', { name: 'שילמתי' }).click(); await f1.waitForTimeout(1000);
    expect((await q(`select count(*)::int n from coaching_pay_reports where status='pending'`))[0].n === 2, 'cash not reported');
    await go(f1, 'studio/family/home');
    await f1.getByRole('button', { name: 'ביטול הדיווח' }).first().click(); await f1.waitForTimeout(1000);
    expect((await q(`select count(*)::int n from coaching_pay_reports where status='pending'`))[0].n === 1, 'not withdrawn');
  });
  await step('coach bell shows the report and links to money', async () => {
    await go(c, 'studio/coach');
    await c.getByRole('button', { name: /התראות/ }).click(); await c.waitForTimeout(800);
    await c.getByRole('button', { name: /דיווח על תשלום/ }).first().click(); await c.waitForTimeout(1200);
    expect(c.url().includes('studio/coach/money'), 'not on money: ' + c.url());
  });
  await step('coach confirms with a corrected amount: ledger row written', async () => {
    await go(c, 'studio/coach/money');
    await shot(c, 'coach-reports');
    await c.getByRole('button', { name: 'סכום אחר' }).click();
    await c.getByLabel('הסכום שהתקבל').fill('140');
    await c.getByRole('button', { name: /אישור הסכום/ }).click(); await c.waitForTimeout(1200);
    expect((await q(`select count(*)::int n from coaching_ledger where amount=140 and method='bit' and kind='income'`))[0].n === 1, 'no ledger row');
    expect((await q(`select count(*)::int n from notification_outbox where kind='payment' and user_id='a0000000-0000-4000-8000-0000000000a1'`))[0].n === 1, 'family not told');
    expect((await c.locator('body').innerText()).includes('אושר'), 'decided list');
  });
  await step('coach rejects a second report: nothing written', async () => {
    await go(f1, 'studio/family/home');
    await f1.getByRole('button', { name: 'תשלום למאמן' }).click(); await f1.waitForTimeout(300);
    await f1.getByLabel('סכום (₪)').fill('90');
    await f1.getByRole('radio', { name: 'מזומן' }).click();
    await f1.getByRole('button', { name: 'שילמתי' }).click(); await f1.waitForTimeout(1000);
    await go(c, 'studio/coach/money');
    await c.getByRole('button', { name: 'לא קיבלתי' }).click(); await c.waitForTimeout(1200);
    expect((await q(`select count(*)::int n from coaching_ledger where amount=90`))[0].n === 0, 'rejected but written');
    expect((await q(`select status from coaching_pay_reports where amount=90`))[0].status === 'rejected', 'not rejected');
  });
  await step('other parent sees no report of this child', async () => {
    const f2 = await page(b, 'parent2');
    await go(f2, 'studio/family/home');
    expect(!(await f2.locator('body').innerText()).includes('מחכה לאישור המאמן'), 'leak');
  });
  for (const x of res) console.log(x);
  console.log('page errors', JSON.stringify(log.filter((e) => e.kind !== 'api').slice(0, 10)));
  await b.close(); srv.close(); pool.end();
})();
