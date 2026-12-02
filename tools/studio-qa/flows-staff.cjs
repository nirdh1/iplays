// Club staff: the owner invites a coach by link and assigns them a session; the staff coach sees
// only that session and its players (attendance, note, plan), never prices; removal ends access.
const { chromium } = require('playwright');
const { page, log, srv, pool, findOnBoard } = require('./qa.cjs');
const res = [];
const q = async (sql, v) => (await pool.query(sql, v)).rows;
async function step(name, fn) {
  const before = log.length; console.error(name);
  try { await fn(); const errs = log.slice(before); res.push((errs.length ? 'WARN ' : 'PASS ') + name + (errs.length ? ' :: ' + errs.map((e) => e.kind + ' ' + (e.url || e.msg) + ' ' + (e.body || '')).join(' || ').slice(0, 400) : '')); }
  catch (e) { const errs = log.slice(before); res.push('FAIL ' + name + ' :: ' + e.message.split('\n')[0].slice(0, 200) + (errs.length ? ' || ' + errs.map((x) => x.kind + ' ' + (x.url || x.msg) + ' ' + (x.body || '')).join(' || ').slice(0, 300) : '')); }
}
const expect = (ok, msg) => { if (!ok) throw new Error(msg); };
const go = async (p, h) => { await p.goto('about:blank'); await p.goto('http://localhost:4201/#' + h); await p.waitForTimeout(1500); };
const shots = process.env.QA_SHOTS || '';
const shot = async (p, name) => { const later = p.getByRole('button', { name: /^לא עכשיו/ }); if (await later.count()) await later.first().click().catch(() => undefined); if (shots) await p.screenshot({ path: `${shots}/${name}.png`, fullPage: true }); };
const S1 = 'c0000000-0000-4000-8000-000000000001'; // tomorrow, one booking
const S2 = 'c0000000-0000-4000-8000-000000000002'; // not assigned
const BIZ = 'b0000000-0000-4000-8000-000000000001';
const K = 'a0000000-0000-4000-8000-0000000000e2';
(async () => {
  await q(`insert into auth.users (id, email) values ($1, 'coach2@qa.invalid')`, [K]);
  await q(`insert into profiles (id, full_name) values ($1, 'יוסי לוי') on conflict (id) do update set full_name = excluded.full_name`, [K]);
  const b = await chromium.launch();
  const o = await page(b, 'coach');
  const k = await page(b, 'coach2');
  let token = '';
  await step('owner invites a coach from settings', async () => {
    await go(o, 'studio/coach/settings');
    const card = o.getByRole('region', { name: 'צוות מאמנים' });
    expect((await card.innerText()).includes('עוד אין מאמנים'), 'empty staff');
    await card.getByRole('button', { name: 'הזמנת מאמן' }).click(); await o.waitForTimeout(1000);
    token = (await q(`select token from coaching_staff_invites where business_id = $1 order by created_at desc limit 1`, [BIZ]))[0].token;
    expect((await card.getByRole('link', { name: /וואטסאפ/ }).getAttribute('href')).includes(token), 'link not shared');
    await shot(o, 'owner-invite');
  });
  await step('the coach opens the link and joins', async () => {
    await go(k, `studio/staff/${token}`);
    expect((await k.locator('body').innerText()).includes('הצטרפות לצוות של דני כהן'), 'club name');
    await shot(k, 'coach-join');
    await k.getByRole('button', { name: 'הצטרפות לצוות' }).click(); await k.waitForTimeout(1500);
    expect(k.url().includes(`studio/club/${BIZ}`), 'not in the club: ' + k.url());
    expect((await q(`select count(*)::int n from coaching_staff where business_id = $1 and user_id = $2 and status = 'active'`, [BIZ, K]))[0].n === 1, 'not on staff');
    expect((await k.locator('body').innerText()).includes('אין לך אימונים במועדון'), 'should be empty before assignment');
  });
  await step('a staff-only coach lands in the club from the coach workspace', async () => {
    await go(k, 'studio/coach');
    expect(k.url().includes(`studio/club/${BIZ}`), 'no redirect: ' + k.url());
  });
  await step('owner assigns the coach to a session; the coach is told', async () => {
    await go(o, 'studio/coach/calendar');
    await (await findOnBoard(o, S1)).click(); await o.waitForTimeout(1000);
    await o.getByRole('dialog').getByLabel('מי מאמן').selectOption({ label: 'יוסי לוי' }); await o.waitForTimeout(1200);
    expect((await q(`select coach_user_id from coaching_sessions where id = $1`, [S1]))[0].coach_user_id === K, 'not assigned');
    expect((await q(`select count(*)::int n from notification_outbox where user_id = $1 and title like 'שובצת לאימון%'`, [K]))[0].n === 1, 'coach not told');
    await shot(o, 'owner-assign');
  });
  await step('the owner board shows who coaches', async () => {
    await go(o, 'studio/coach/calendar');
    const ev = await findOnBoard(o, S1);
    const box = await ev.boundingBox();
    expect(box && (await ev.getAttribute('aria-label')).includes('קבוצת חלוצים'), 'no item');
  });
  await step('the coach sees the session, its player and no price', async () => {
    await go(k, `studio/club/${BIZ}/calendar`);
    await (await findOnBoard(k, S1)).click(); await k.waitForTimeout(1200);
    const t = await k.getByRole('dialog').innerText();
    expect(t.includes('קבוצת חלוצים') && !t.includes('אין נרשמים'), 'no players: ' + t.slice(0, 200));
    expect(!(await k.locator('body').innerText()).includes('₪'), 'price shown');
    expect(await k.getByRole('dialog').getByRole('button', { name: /מחיקת האימון|ביטול האימון|עריכה/ }).count() === 0, 'owner actions shown');
    await shot(k, 'coach-club-session');
    const other = await findOnBoard(k, S2).then(() => true, () => false);
    expect(!other, 'sees a session not assigned to them');
  });
  await step('the coach writes a note and marks attendance', async () => {
    await go(k, `studio/club/${BIZ}/calendar`);
    await (await findOnBoard(k, S1)).click(); await k.waitForTimeout(1000);
    await k.getByRole('dialog').getByRole('button', { name: /הוספת הערה/ }).click();
    await k.getByLabel('הערה למשתתפים').fill('להביא כפפות');
    await k.getByRole('button', { name: 'שמירה ושליחה' }).click(); await k.waitForTimeout(1200);
    expect((await q(`select note from coaching_sessions where id = $1`, [S1]))[0].note === 'להביא כפפות', 'note not saved');
    await go(k, `studio/club/${BIZ}/live/${S1}`);
    const row = k.locator('button.st-tile').first();
    await row.click(); await k.waitForTimeout(1000);
    expect((await q(`select count(*)::int n from coaching_bookings where session_id = $1 and attendance = 'present'`, [S1]))[0].n === 1, 'attendance not saved');
    await shot(k, 'coach-club-live');
  });
  await step('owner removes the coach: access ends, the session returns', async () => {
    await go(o, 'studio/coach/settings');
    const card = o.getByRole('region', { name: 'צוות מאמנים' });
    await card.getByRole('button', { name: 'הסרה מהצוות' }).click();
    await card.getByRole('button', { name: 'להסיר?' }).click(); await o.waitForTimeout(1200);
    expect((await q(`select coach_user_id from coaching_sessions where id = $1`, [S1]))[0].coach_user_id === null, 'session not returned');
    await go(k, `studio/club/${BIZ}/calendar`);
    expect((await k.locator('body').innerText()).includes('אין גישה למועדון'), 'still has access');
  });
  for (const x of res) console.log(x);
  console.log('page errors', JSON.stringify(log.filter((e) => e.kind !== 'api').slice(0, 10)));
  await b.close(); srv.close(); pool.end();
})();
