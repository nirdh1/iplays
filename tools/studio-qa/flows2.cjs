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
(async () => {
  const P1 = (await q(`select id from players where first_name='נועם'`))[0].id;
  const b = await chromium.launch();
  const c = await page(b, 'coach');
  let link = '';
  await step('coach adds trainee manually', async () => {
    await go(c, 'studio/coach/players');
    await c.getByRole('button', { name: 'הוספת שחקן' }).click();
    await c.getByLabel('שם פרטי').fill('אלון'); await c.getByLabel('שם משפחה').fill('בדיקה'); await c.getByLabel('שנת לידה').fill('2014');
    await c.getByRole('button', { name: 'הוספה', exact: true }).click(); await c.waitForTimeout(1200);
    expect((await q(`select count(*)::int n from players where first_name='אלון'`))[0].n === 1, 'not added');
  });
  await step('coach creates join link (share)', async () => {
    await go(c, 'studio/coach/share'); await c.waitForTimeout(800);
    const t = await q(`select token from coaching_invites order by created_at desc limit 1`);
    expect(t.length, 'no invite'); link = '#private-coach/join/' + t[0].token;
    expect((await c.locator('body').innerText()).includes(t[0].token) || (await c.locator('[href*="' + t[0].token + '"], input').count()) > 0, 'link not shown');
  });
  await step('coach trainee details save', async () => {
    await go(c, 'studio/coach/players/' + P1);
    await c.locator('section', { hasText: 'פרטים אצל המאמן' }).getByRole('button', { name: /עריכה/ }).click();
    await c.getByLabel('שם איש קשר').fill('מיכל'); await c.getByLabel('טלפון').fill('050-1111111'); await c.getByLabel(/מחיר מוסכם/).fill('140');
    await c.locator('section', { hasText: 'פרטים אצל המאמן' }).getByRole('button', { name: 'שמירה' }).click(); await c.waitForTimeout(1000);
    expect((await q(`select price from coaching_trainee_details where player_id=$1`, [P1]))[0]?.price == 140, 'details not saved');
  });
  await step('coach adds measurement', async () => {
    await go(c, 'studio/coach/players/' + P1);
    await c.getByRole('tab', { name: 'התפתחות' }).click(); await c.waitForTimeout(500);
    await c.getByLabel('מה נמדד').fill('ספרינט 20 מ׳'); await c.getByLabel('ערך').fill('3.8'); await c.getByLabel('יחידה').fill('שנ׳');
    await c.getByRole('button', { name: /שמירה|הוספה/ }).first().click(); await c.waitForTimeout(1000);
    expect((await q(`select count(*)::int n from coaching_development where player_id=$1 and kind='measurement'`, [P1]))[0].n === 1, 'no measurement');
  });
  await step('coach adds home task', async () => {
    await go(c, 'studio/coach/players/' + P1);
    await c.getByRole('tab', { name: 'תרגול בבית' }).click(); await c.waitForTimeout(500);
    await c.getByLabel(/שם לתרגיל חופשי/).fill('נגיעות ברגל חלשה'); await c.getByLabel(/^חזרות/).fill('3×20');
    await c.getByRole('button', { name: 'שליחה', exact: true }).click(); await c.waitForTimeout(1000);
    expect((await q(`select count(*)::int n from coaching_home_tasks where player_id=$1`, [P1]))[0].n === 1, 'no task');
  });
  await step('coach money: add, edit, delete income', async () => {
    await go(c, 'studio/coach/money');
    await c.getByRole('button', { name: 'רישום הכנסה או הוצאה' }).click(); await c.waitForTimeout(300);
    await c.getByLabel('סכום (₪)').fill('300'); await c.getByRole('button', { name: 'שמירה' }).click(); await c.waitForTimeout(1000);
    expect((await q(`select count(*)::int n from coaching_ledger where amount=300`))[0].n === 1, 'no entry');
    await go(c, 'studio/coach/money');
    await c.getByRole('button', { name: 'תיקון רישום' }).first().click(); await c.waitForTimeout(300);
    await c.getByLabel('סכום (₪)').fill('320'); await c.getByRole('button', { name: 'שמירה' }).click(); await c.waitForTimeout(1000);
    expect((await q(`select count(*)::int n from coaching_ledger where amount=320`))[0].n === 1, 'not edited');
    await go(c, 'studio/coach/money');
    await c.getByRole('button', { name: 'מחיקת רישום' }).first().click(); await c.waitForTimeout(300);
    await c.getByRole('button', { name: 'מחק' }).click(); await c.waitForTimeout(1000);
    expect((await q(`select count(*)::int n from coaching_ledger where amount=320`))[0].n === 0, 'not deleted');
  });
  await step('coach training report after session', async () => {
    await go(c, 'studio/coach/live/c0000000-0000-4000-8000-000000000003'); await c.locator('button.st-tile').first().click(); await c.waitForTimeout(800);
    await go(c, 'studio/coach/report/c0000000-0000-4000-8000-000000000003'); await c.waitForTimeout(800);
    const btns = await c.locator('button').evaluateAll((els) => els.map((e) => e.textContent.trim()).filter(Boolean));
    await c.screenshot({ path: '/tmp/studio-qa-report.png', fullPage: true });
    await c.getByPlaceholder('מילה אישית לשחקן (לא חובה)').fill('עבודה טובה על הסיבוב'); await c.getByRole('button', { name: 'קבלה בסיבוב' }).click(); await c.waitForTimeout(200);
    const send = c.getByRole('button', { name: /שמור/ }).first(); await send.click(); await c.waitForTimeout(1200);
    const n = (await q(`select count(*)::int n from coaching_development where kind='feedback'`))[0].n;
    expect(n >= 1, 'no feedback rows; buttons: ' + btns.slice(-6).join(','));
  });
  const nb = await page(b, 'newbie');
  await step('new family joins through coach link and adds child', async () => {
    await nb.goto('about:blank'); await nb.goto('http://localhost:4201/' + link); await nb.waitForTimeout(2000);
    await nb.getByLabel('שם פרטי').fill('גיא'); await nb.getByLabel('שנת לידה').fill('2013');
    await nb.getByRole('button', { name: 'הוספה', exact: true }).click(); await nb.waitForTimeout(1500);
    await nb.getByRole('button', { name: /^הצטרפות עם/ }).click(); await nb.waitForTimeout(1500);
    const t = await nb.locator('body').innerText();
    const r = await q(`select count(*)::int n from coaching_player_links l join players p on p.id=l.player_id where p.first_name='גיא' and l.status='active'`);
    expect(r[0].n === 1, 'not linked; page: ' + t.slice(0, 160).replace(/\n/g, ' | '));
  });
  await step('new family sees coach sessions', async () => {
    await go(nb, 'studio/family/home');
    expect(/פתוחים להרשמה|טכניקה|קבוצת חלוצים/.test(await nb.locator('body').innerText()), 'no sessions');
  });
  const f1 = await page(b, 'parent1');
  await step('parent sets shirt number and position', async () => {
    await go(f1, 'studio/family/profile');
    await f1.getByLabel('מספר חולצה').first().fill('10');
    await f1.getByRole('button', { name: 'חלוץ', exact: true }).first().click().catch(() => undefined);
    await f1.getByRole('button', { name: 'שמירה' }).first().click(); await f1.waitForTimeout(1000);
    expect((await q(`select shirt_number from players where id=$1`, [P1]))[0].shirt_number === 10, 'shirt not saved');
  });
  await step('parent marks home task done', async () => {
    await go(f1, 'studio/family/home');
    await f1.getByRole('button', { name: /נגיעות ברגל חלשה/ }).first().click(); await f1.waitForTimeout(300);
    await f1.getByRole('button', { name: 'עשיתי' }).first().click(); await f1.waitForTimeout(1000);
    expect((await q(`select count(*)::int n from coaching_home_completions`))[0].n === 1, 'not done');
  });
  await step('parent player card shows measurement', async () => {
    await go(f1, 'studio/family/card');
    expect(/3\.8/.test(await f1.locator('body').innerText()), 'no 3.8');
  });
  const nc = await page(b, 'newbie');
  await step('new user sets up a coach business', async () => {
    await go(nc, 'studio/coach');
    await nc.getByRole('radio', { name: /כדורגל/ }).first().click(); await nc.getByRole('button', { name: 'המשך' }).click(); await nc.waitForTimeout(500);
    const skip = nc.getByRole('button', { name: /בלי|דלג|אחר כך|מאוחר/ }); 
    if (await skip.count()) await skip.first().click(); else { await nc.getByLabel(/מקום/).first().fill('מגרש'); await nc.getByRole('button', { name: /סיום|יצירה|יאללה/ }).last().click(); }
    await nc.waitForTimeout(1500);
    expect((await q(`select count(*)::int n from coaching_businesses where owner_id='a0000000-0000-4000-8000-0000000000e1'`))[0].n === 1, 'no business');
  });
  for (const x of res) console.log(x);
  console.log('page errors', JSON.stringify(log.filter((e) => e.kind !== 'api').slice(0, 10)));
  await b.close(); srv.close(); pool.end();
})();
