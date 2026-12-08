const { chromium } = require('playwright');
const { page, log, srv, pool } = require('./qa.cjs');
const P = { p1: null, p2: null, p3: null };
const res = [];
const q = async (sql, v) => (await pool.query(sql, v)).rows;
async function step(name, fn) {
  const before = log.length;
  try { await fn(); const errs = log.slice(before); res.push((errs.length ? 'WARN ' : 'PASS ') + name + (errs.length ? ' :: ' + errs.map((e) => e.kind + ' ' + (e.url || e.msg) + ' ' + (e.body || '')).join(' || ').slice(0, 400) : '')); }
  catch (e) { const errs = log.slice(before); res.push('FAIL ' + name + ' :: ' + e.message.split('\n')[0].slice(0, 200) + (errs.length ? ' || ' + errs.map((x) => x.kind + ' ' + (x.url || x.msg) + ' ' + (x.body || '')).join(' || ').slice(0, 300) : '')); }
}
const expect = (ok, msg) => { if (!ok) throw new Error(msg); };
const go = async (p, h) => { await p.goto('about:blank'); await p.goto('http://localhost:4201/#' + h); await p.waitForTimeout(1500); };
(async () => {
  for (const r of await q(`select id, first_name from players where first_name in ('נועם','יעל','איתי') order by first_name`)) { if (r.first_name === 'נועם') P.p1 = r.id; if (r.first_name === 'יעל') P.p2 = r.id; if (r.first_name === 'איתי') P.p3 = r.id; }
  const b = await chromium.launch();
  const c = await page(b, 'coach');
  await step('coach creates one-off session', async () => {
    await go(c, 'studio/coach/calendar');
    await c.getByRole('button', { name: 'אימון חדש' }).first().click();
    await c.getByLabel('שם האימון').fill('QA אימון יחיד'); await c.getByLabel('מקום', { exact: true }).first().fill('מגרש QA');
    await c.getByRole('button', { name: 'יצירה' }).click(); await c.waitForTimeout(1200);
    expect((await q(`select count(*)::int n from coaching_sessions where title='QA אימון יחיד'`))[0].n === 1, 'session not created');
  });
  await step('coach creates fixed session (4 weeks) with fixed trainee', async () => {
    await go(c, 'studio/coach/calendar');
    await c.getByRole('button', { name: 'אימון חדש' }).first().click();
    await c.getByLabel('שם האימון').fill('QA קבוע'); await c.getByLabel('מקום', { exact: true }).first().fill('מגרש QA');
    await c.getByLabel('חוזר').selectOption('4'); await c.waitForTimeout(300);
    await c.getByRole('button', { name: 'נועם לוי' }).click();
    await c.getByRole('button', { name: 'יצירה' }).click(); await c.waitForTimeout(1500);
    const r = await q(`select count(*)::int n, count(b.player_id)::int bk from coaching_sessions s left join coaching_bookings b on b.session_id=s.id and b.player_id=$1 where s.title='QA קבוע'`, [P.p1]);
    expect(r[0].n === 4 && r[0].bk === 4, 'series ' + JSON.stringify(r[0]));
  });
  await step('coach edits a session (price)', async () => {
    await go(c, 'studio/coach/calendar');
    await c.getByRole('tab', { name: 'רשימה' }).click(); await c.waitForTimeout(400);
    await c.locator('button.st-row', { hasText: 'QA אימון יחיד' }).first().click(); await c.waitForTimeout(800);
    await c.getByRole('button', { name: 'עריכה' }).click(); await c.waitForTimeout(400);
    await c.getByLabel('מחיר לשחקן (₪, לא חובה)').fill('175');
    await c.getByRole('button', { name: /שמירה/ }).click(); await c.waitForTimeout(1000);
    expect((await q(`select price from coaching_sessions where title='QA אימון יחיד'`))[0].price == 175, 'price not saved');
  });
  await step('coach settings save (cancel policy, self booking, reminder)', async () => {
    await go(c, 'studio/coach/settings');
    await c.getByLabel('ביטול בלי חיוב עד').selectOption('12');
    await c.getByLabel('מתאמנים יכולים לקבוע אימון אישי בשעות הפנויות שלי').check();
    await c.getByLabel('ההורים מקבלים תזכורת').selectOption('48');
    await c.getByRole('button', { name: 'שמירה' }).first().click(); await c.waitForTimeout(1000);
    const r = (await q(`select cancel_hours, self_booking, remind_hours from coaching_businesses where id='b0000000-0000-4000-8000-000000000001'`))[0];
    expect(r.cancel_hours === 12 && r.self_booking && r.remind_hours === 48, JSON.stringify(r));
  });
  await step('coach adds free hours', async () => {
    await go(c, 'studio/coach/settings');
    await c.getByRole('button', { name: 'הוספת שעות' }).click(); await c.waitForTimeout(400);
    const sec = c.locator('section', { hasText: 'שעות פנויות לקביעה' }).first();
    const days = sec.locator('button.st-toggle'); const n = await days.count(); for (let i = 0; i < n; i++) await days.nth(i).click();
    await sec.getByRole('button', { name: /שמירה|הוספה/ }).last().click(); await c.waitForTimeout(1000);
    expect((await q(`select count(*)::int n from coaching_availability`))[0].n >= 1, 'no availability');
  });
  await step('coach records cash payment from trainee card', async () => {
    await go(c, 'studio/coach/players/' + P.p1);
    await c.getByRole('button', { name: 'רישום תשלום' }).click(); await c.waitForTimeout(300);
    await c.getByLabel('סכום (₪)').fill('150');
    await c.getByRole('button', { name: 'שמירת תשלום' }).click(); await c.waitForTimeout(1000);
    const r = await q(`select amount, method from coaching_ledger where player_id=$1`, [P.p1]);
    expect(r.length === 1 && r[0].method === 'cash' && r[0].amount == 150, JSON.stringify(r));
  });
  await step('coach opens punch card (10)', async () => {
    await go(c, 'studio/coach/players/' + P.p1);
    await c.getByRole('button', { name: 'כרטיסייה חדשה' }).click(); await c.waitForTimeout(300);
    await c.getByRole('button', { name: '10', exact: true }).click().catch(() => undefined);
    await c.getByLabel(/מחיר הכרטיסייה/).fill('1000');
    await c.getByRole('button', { name: 'פתיחת כרטיסייה' }).click(); await c.waitForTimeout(1000);
    const r = await q(`select sessions_total, (select count(*)::int from coaching_package_uses u where u.package_id=p.id) used from coaching_packages p where player_id=$1`, [P.p1]);
    expect(r.length === 1 && r[0].sessions_total === 10, JSON.stringify(r));
  });
  await step('coach marks attendance (live) for past session', async () => {
    await go(c, 'studio/coach/live/c0000000-0000-4000-8000-000000000003'); await c.waitForTimeout(500);
    const t = c.locator('.st-live button, button.st-toggle').first(); await t.click(); await c.waitForTimeout(1000);
    const r = await q(`select attendance from coaching_bookings where session_id='c0000000-0000-4000-8000-000000000003'`);
    expect(r.some((x) => x.attendance !== 'pending'), JSON.stringify(r));
  });
  await step('punch card got punched by attendance', async () => {
    const r = await q(`select count(*)::int n from coaching_package_uses u join coaching_packages p on p.id=u.package_id where p.player_id=$1`, [P.p1]);
    const a = await q(`select attendance from coaching_bookings where session_id='c0000000-0000-4000-8000-000000000003' and player_id=$1`, [P.p1]);
    expect(a[0].attendance === 'pending' || r[0].n >= 1, 'att ' + a[0].attendance + ' uses ' + r[0].n);
  });
  await step('coach sends message to all', async () => {
    await go(c, 'studio/coach/messages');
    await c.getByLabel('ההודעה').fill('QA הודעה לכולם');
    await c.getByRole('button', { name: 'שליחה באפליקציה' }).click(); await c.waitForTimeout(1000);
    const r = await q(`select count(*)::int n from notification_outbox where kind='coaching_message'`);
    expect(r[0].n === 2, 'notified ' + r[0].n);
  });
  const f1 = await page(b, 'parent1'), f2 = await page(b, 'parent2');
  await step('parent2 books Itai to the full-ish session c1 (capacity 2)', async () => {
    await go(f2, 'studio/family/home');
    // switch child to איתי (default) then book from open list
    const sec = f2.locator('section.st-sec', { hasText: 'פתוחים להרשמה' });
    const row = sec.locator('.st-card', { hasText: 'קבוצת חלוצים' }).first();
    await row.getByRole('button', { name: 'הרשמה' }).click(); await f2.waitForTimeout(1000);
    const r = await q(`select count(*)::int n from coaching_bookings where session_id='c0000000-0000-4000-8000-000000000001' and status='booked'`);
    expect(r[0].n === 2, 'booked ' + r[0].n);
  });
  await step('parent1 sees c1 full and joins waitlist', async () => {
    await go(f1, 'studio/family/home');
    const btn = f1.getByRole('button', { name: /רשימת המתנה/ }).first(); await btn.click(); await f1.waitForTimeout(1000);
    expect((await q(`select count(*)::int n from coaching_waitlist`))[0].n === 1, 'no waitlist');
  });
  await step('parent2 cancels Itai (inside 12h? no, 26h) → parent1 promoted', async () => {
    await go(f2, 'studio/family/calendar');
    await f2.getByRole('tab', { name: 'רשימה' }).click().catch(() => undefined); await f2.waitForTimeout(400);
    const b1 = f2.getByRole('button', { name: 'ביטול', exact: true }).first(); await b1.click(); await f2.waitForTimeout(500);
    const conf = f2.getByRole('button', { name: 'לבטל בכל זאת' }); if (await conf.count()) await conf.first().click();
    await f2.waitForTimeout(1200);
    const r = await q(`select player_id, status from coaching_bookings where session_id='c0000000-0000-4000-8000-000000000001' order by player_id`);
    expect(r.some((x) => x.player_id === P.p1 && x.status === 'booked'), JSON.stringify(r));
  });
  await step('parent1 requests a ride for c1', async () => {
    await go(f1, 'studio/family/calendar');
    await f1.getByRole('tab', { name: 'רשימה' }).click().catch(() => undefined); await f1.waitForTimeout(400);
    await f1.locator('div', { hasText: 'קבוצת חלוצים', has: f1.getByRole('button', { name: 'טרמפ' }) }).last().getByRole('button', { name: 'טרמפ' }).click(); await f1.waitForTimeout(600);
    await f1.getByRole('button', { name: /צריך טרמפ/ }).first().click(); await f1.waitForTimeout(300);
    await f1.getByLabel('אזור מגורים').fill('רמת החייל'); await f1.getByLabel(/כתובת איסוף/).fill('הברזל 3');
    await f1.getByRole('button', { name: 'בקשת טרמפ' }).click(); await f1.waitForTimeout(1000);
    expect((await q(`select count(*)::int n from coaching_ride_needs where session_id='c0000000-0000-4000-8000-000000000001'`))[0].n === 1, 'no ride on c1');
  });
  await step('parent2 (Yael still booked) takes the ride', async () => {
    await go(f2, 'studio/family/calendar');
    await f2.getByRole('tab', { name: 'רשימה' }).click().catch(() => undefined); await f2.waitForTimeout(400);
    await f2.locator('div', { hasText: 'קבוצת חלוצים', has: f2.getByRole('button', { name: 'טרמפ' }) }).last().getByRole('button', { name: 'טרמפ' }).click(); await f2.waitForTimeout(800);
    await f2.getByRole('button', { name: 'אני אקח' }).first().click(); await f2.waitForTimeout(1000);
    expect((await q(`select taken_by from coaching_ride_needs`))[0].taken_by === 'a0000000-0000-4000-8000-0000000000a2', 'not taken');
  });
  await step('parent1 books a free slot (self booking)', async () => {
    await go(f1, 'studio/family/home');
    const sec = f1.locator('section', { hasText: 'קביעת אימון אישי' }).first();
    await sec.locator('button.st-toggle').filter({ hasText: /:/ }).first().click(); await f1.waitForTimeout(300);
    await sec.getByRole('button', { name: /קביעת האימון ל/ }).first().click(); await f1.waitForTimeout(1200);
    expect((await q(`select count(*)::int n from coaching_sessions where capacity=1`))[0].n >= 1, 'no slot session');
  });
  await step('parent1 bell shows notifications', async () => {
    await go(f1, 'studio/family/home');
    const badge = await f1.locator('.st-bell i').textContent().catch(() => '0');
    await f1.locator('.st-bell').click(); await f1.waitForTimeout(800);
    const items = await f1.locator('.st-inbox li').count();
    expect(items >= 2, 'items ' + items + ' badge ' + badge);
  });
  await step('parent1 sees coach message on home', async () => {
    await go(f1, 'studio/family/messages');
    expect(await f1.getByText('QA הודעה לכולם').count() === 1, 'no message');
  });
  await step('parent family card shows balance', async () => {
    await go(f1, 'studio/family/home');
    const t = await f1.locator('body').innerText();
    expect(/יתרה|זכות|חוב|מאוזן|אימונים נשארו|נשארו/.test(t), 'no balance text');
  });
  await step('coach cancels a session with reason', async () => {
    await go(c, 'studio/coach/calendar');
    await c.getByRole('tab', { name: 'רשימה' }).click(); await c.waitForTimeout(400);
    await c.locator('button.st-row', { hasText: 'QA אימון יחיד' }).first().click(); await c.waitForTimeout(800);
    await c.getByRole('button', { name: 'ביטול האימון' }).click(); await c.getByLabel(/סיבה/).fill('גשם');
    await c.getByRole('button', { name: 'אישור ביטול' }).click(); await c.waitForTimeout(1000);
    expect((await q(`select status from coaching_sessions where title='QA אימון יחיד'`))[0].status === 'cancelled', 'not cancelled');
  });
  await step('coach ends fixed series', async () => {
    await go(c, 'studio/coach/calendar');
    await c.getByRole('tab', { name: 'רשימה' }).click(); await c.waitForTimeout(400);
    await c.locator('button.st-row', { hasText: 'QA קבוע' }).first().click(); await c.waitForTimeout(800);
    await c.getByRole('button', { name: 'סיום האימון הקבוע' }).click(); await c.waitForTimeout(400);
    const conf = c.getByRole('button', { name: 'לסיים את כל המפגשים הבאים?' }); await conf.click(); await c.waitForTimeout(1000);
    expect((await q(`select count(*)::int n from coaching_sessions where title='QA קבוע' and status='scheduled'`))[0].n === 0, 'still scheduled');
  });
  for (const x of res) console.log(x);
  const other = log.filter((e) => e.kind !== 'api' || e.status >= 500);
  console.log('page errors', JSON.stringify(other.slice(0, 10)));
  await b.close(); srv.close(); pool.end();
})();
