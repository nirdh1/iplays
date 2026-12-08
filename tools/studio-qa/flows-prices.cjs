// Price list: the coach sets a single-session price and punch-card offers, opens a card for a trainee
// straight from the list, and the family and the public page see the list.
const { chromium } = require('playwright');
const { page, srv, pool } = require('./qa.cjs');
const q = (s, a) => pool.query(s, a).then((r) => r.rows);
const shots = process.env.QA_SHOTS || '';
let fails = 0;
const step = async (n, fn) => { try { await fn(); console.log('PASS', n); } catch (e) { fails++; console.log('FAIL', n, '-', e.message.split('\n')[0]); } };
const expect = (c, m) => { if (!c) throw new Error(m); };
const go = async (p, h) => { await p.goto('about:blank'); await p.goto('http://localhost:4201/#' + h); await p.waitForTimeout(1600); };
const BIZ = 'b0000000-0000-4000-8000-000000000001';
const PARENT = 'a0000000-0000-4000-8000-0000000000a1';
(async () => {
  const [{ id: P1 }] = await q(`select p.id from players p join player_guardians g on g.player_id = p.id where g.user_id = $1 and p.first_name = 'נועם'`, [PARENT]);
  const b = await chromium.launch();
  const c = await page(b, 'coach');
  const f = await page(b, 'parent1');
  await step('coach sets the single-session price in the price list', async () => {
    await go(c, 'studio/coach/settings');
    const card = c.getByRole('region', { name: 'מחירון' });
    await card.getByLabel('אימון בודד (₪)').fill('160');
    await card.getByRole('button', { name: 'שמירה' }).click(); await c.waitForTimeout(1000);
    expect(Number((await q(`select default_price from coaching_businesses where id = $1`, [BIZ]))[0].default_price) === 160, 'single not saved');
  });
  await step('saving business details keeps the price', async () => {
    await go(c, 'studio/coach/settings');
    await c.getByRole('button', { name: 'שמירה', exact: true }).first().click(); await c.waitForTimeout(1000);
    expect(Number((await q(`select default_price from coaching_businesses where id = $1`, [BIZ]))[0].default_price) === 160, 'price lost');
  });
  await step('coach adds two cards', async () => {
    await go(c, 'studio/coach/settings');
    const card = c.getByRole('region', { name: 'מחירון' });
    await card.getByRole('button', { name: 'הוספת כרטיסייה' }).click();
    await card.getByLabel('מספר אימונים').fill('10');
    await card.getByLabel(/מחיר הכרטיסייה/).fill('1400');
    await card.getByRole('button', { name: 'הוספה למחירון' }).click(); await c.waitForTimeout(1000);
    await card.getByRole('button', { name: 'הוספת כרטיסייה' }).click();
    await card.getByLabel('מספר אימונים').fill('5');
    await card.getByLabel(/מחיר הכרטיסייה/).fill('750');
    await card.locator('label', { hasText: 'תוקף' }).locator('select').selectOption({ label: 'חודשיים' });
    await card.getByRole('button', { name: 'הוספה למחירון' }).click(); await c.waitForTimeout(1000);
    const r = await q(`select sessions, price::int, valid_days from coaching_price_cards where business_id = $1 order by sessions`, [BIZ]);
    expect(r.length === 2 && r[0].sessions === 5 && r[0].valid_days === 60 && r[1].price === 1400 && r[1].valid_days === 120, JSON.stringify(r));
    const t = await card.innerText();
    expect(t.includes('₪140 לאימון') && t.includes('חיסכון ₪200'), 'no per-session / saving: ' + t);
    if (shots) await card.screenshot({ path: `${shots}/price-list.png` });
  });
  await step('coach opens a card for a trainee from the list', async () => {
    await go(c, 'studio/coach/players/' + P1);
    await c.getByRole('button', { name: 'כרטיסייה חדשה' }).click(); await c.waitForTimeout(400);
    await c.getByRole('group', { name: 'מהמחירון' }).getByRole('button', { name: /^5 אימונים/ }).click();
    await c.getByRole('button', { name: 'פתיחת כרטיסייה' }).click(); await c.waitForTimeout(1000);
    const r = await q(`select sessions_total, price::int, expires_on - started_on days from coaching_packages where player_id = $1`, [P1]);
    expect(r.length === 1 && r[0].sessions_total === 5 && r[0].price === 750 && r[0].days === 60, JSON.stringify(r));
  });
  await step('family sees the price list', async () => {
    await go(f, 'studio/family/home');
    const t = await f.locator('body').innerText();
    expect(t.includes('מחירון') && t.includes('אימון בודד') && t.includes('₪160') && t.includes('10 אימונים · ₪1,400'), 'no price list');
    if (shots) await f.getByLabel(/המחירון של/).screenshot({ path: `${shots}/family-prices.png` });
  });
  await step('coach removes a card', async () => {
    await go(c, 'studio/coach/settings');
    const card = c.getByRole('region', { name: 'מחירון' });
    await card.getByRole('button', { name: /עריכת 10 אימונים/ }).click();
    await card.getByRole('button', { name: 'הסרה' }).click();
    await card.getByRole('button', { name: 'להוריד מהמחירון?' }).click(); await c.waitForTimeout(1000);
    expect((await q(`select count(*)::int n from coaching_price_cards where business_id = $1`, [BIZ]))[0].n === 1, 'not removed');
  });
  console.log(fails ? fails + ' FAILED' : 'ALL PASS');
  await b.close(); srv.close(); pool.end(); process.exit(fails ? 1 : 0);
})();
