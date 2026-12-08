// The calendar as a board of hours: tap an hour to add, tap an item to edit or delete.
// Coach: sessions. Family: their own items ("שלי"), which nobody else sees.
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
const shots = process.env.QA_SHOTS || '';
const shot = async (p, name) => { const later = p.getByRole('button', { name: /^לא עכשיו/ }); if (await later.count()) await later.first().click().catch(() => undefined); if (shots) await p.screenshot({ path: `${shots}/${name}.png`, fullPage: true }); };
const sheet = (p) => p.getByRole('dialog');
// tomorrow on the phone board: next week when today is Saturday, then the day in the strip
async function tomorrow(p) {
  const t = new Date(Date.now() + 86400000);
  if (t.getDay() === 0) { await p.getByRole('button', { name: 'השבוע הבא' }).click(); await p.waitForTimeout(800); }
  await p.getByRole('tablist', { name: 'בחירת יום' }).getByRole('tab').nth(t.getDay()).click();
  await p.waitForTimeout(300);
}
(async () => {
  const b = await chromium.launch();
  const c = await page(b, 'coach');
  await step('coach: tap 18:00 tomorrow opens a new session at that hour', async () => {
    await go(c, 'studio/coach/calendar');
    await tomorrow(c);
    await c.getByRole('button', { name: /בשעה 18:00$/ }).click();
    expect(await sheet(c).count() === 1, 'no sheet');
    expect(await sheet(c).getByLabel('שעה').inputValue() === '18:00', 'time not prefilled');
    await sheet(c).getByLabel('שם האימון').fill('לוח QA');
    await sheet(c).getByLabel('מקום', { exact: true }).fill('מגרש הלוח');
    await shot(c, 'coach-new-from-board');
    await sheet(c).getByRole('button', { name: 'יצירה' }).click(); await c.waitForTimeout(1500);
    const r = await q(`select to_char(starts_at at time zone 'Asia/Jerusalem', 'HH24:MI') t, (starts_at at time zone 'Asia/Jerusalem')::date = (now() at time zone 'Asia/Jerusalem')::date + 1 d from coaching_sessions where title = 'לוח QA'`);
    expect(r.length === 1 && r[0].t === '18:00' && r[0].d, 'wrong time: ' + JSON.stringify(r));
    expect(await sheet(c).count() === 0, 'sheet still open');
  });
  await step('coach: the new session shows on the board; tap it, edit the title', async () => {
    await c.getByRole('button', { name: /לוח QA/ }).click();
    expect((await sheet(c).innerText()).includes('לוח QA'), 'sheet without the session');
    await sheet(c).getByRole('button', { name: 'עריכה' }).click();
    await sheet(c).getByLabel('שם האימון').fill('לוח QA ערוך');
    await sheet(c).getByRole('button', { name: /^שמירה/ }).click(); await c.waitForTimeout(1500);
    expect((await q(`select count(*)::int n from coaching_sessions where title = 'לוח QA ערוך'`))[0].n === 1, 'not edited');
    await shot(c, 'coach-board-day');
  });
  await step('coach: delete a session nobody booked', async () => {
    await go(c, 'studio/coach/calendar');
    await tomorrow(c);
    await c.getByRole('button', { name: /לוח QA ערוך/ }).click();
    await sheet(c).getByRole('button', { name: /מחיקת האימון/ }).click();
    await sheet(c).getByRole('button', { name: 'למחוק לגמרי?' }).click(); await c.waitForTimeout(1500);
    expect((await q(`select count(*)::int n from coaching_sessions where title like 'לוח QA%'`))[0].n === 0, 'not deleted');
    expect(await sheet(c).count() === 0, 'sheet still open');
  });
  await step('coach: a session with bookings offers cancel, not delete', async () => {
    const s = (await q(`select s.id, s.starts_at from coaching_sessions s where s.status = 'scheduled' and s.starts_at > now()
                        and exists (select 1 from coaching_bookings x where x.session_id = s.id and x.status = 'booked') order by s.starts_at limit 1`))[0];
    expect(!!s, 'no booked session in the seed');
    await q(`select 1`);
    const w = await page(b, 'coach', 1280);
    await go(w, 'studio/coach/calendar');
    const start = new Date(); start.setHours(0, 0, 0, 0); start.setDate(start.getDate() - start.getDay());
    const weeks = Math.floor((new Date(s.starts_at).getTime() - start.getTime()) / (7 * 86400000));
    for (let i = 0; i < weeks; i++) { await w.getByRole('button', { name: 'השבוע הבא' }).click(); await w.waitForTimeout(600); }
    await shot(w, 'coach-board-week');
    await w.locator(`[data-id="${s.id}"]`).click(); await w.waitForTimeout(1200);
    expect(!(await sheet(w).innerText()).includes('אין נרשמים'), 'no bookings shown');
    expect(await sheet(w).getByRole('button', { name: /מחיקת האימון/ }).count() === 0, 'delete offered for a booked session');
    expect(await sheet(w).getByRole('button', { name: /ביטול האימון/ }).count() === 1, 'no cancel');
  });

  const f = await page(b, 'parent1');
  const P1 = (await q(`select id from players where first_name='נועם'`))[0].id;
  await step('family: tap an hour, add the player\'s own training', async () => {
    await go(f, 'studio/family/calendar');
    await tomorrow(f);
    await f.getByRole('button', { name: /בשעה 17:00$/ }).click();
    await sheet(f).getByRole('button', { name: 'אימון קבוצה' }).click();
    await sheet(f).getByLabel('שם').fill('ריצה בפארק');
    await shot(f, 'family-add-from-board');
    await sheet(f).getByRole('button', { name: 'הוספה ליומן' }).click(); await f.waitForTimeout(1500);
    const r = await q(`select kind, to_char(starts_at at time zone 'Asia/Jerusalem', 'HH24:MI') t, player_id from studio_player_events where title = 'ריצה בפארק' and deleted_at is null`);
    expect(r.length === 1 && r[0].kind === 'team' && r[0].t === '17:00', 'not saved: ' + JSON.stringify(r));
    expect((await f.locator('.st-tg-ev.mine.team').innerText()).includes('ריצה בפארק'), 'not on the board');
    await shot(f, 'family-board-day');
  });
  await step('family: tap the item, edit it', async () => {
    await f.locator('.st-tg-ev.mine', { hasText: 'ריצה בפארק' }).click();
    await sheet(f).getByLabel('שם').fill('ריצה ארוכה');
    await sheet(f).getByRole('button', { name: 'שמירה' }).click(); await f.waitForTimeout(1200);
    expect((await q(`select count(*)::int n from studio_player_events where title = 'ריצה ארוכה' and deleted_at is null`))[0].n === 1, 'not edited');
  });
  await step('the coach and another family do not see it', async () => {
    const f2 = await page(b, 'parent2');
    await go(f2, 'studio/family/calendar');
    expect(!(await f2.content()).includes('ריצה ארוכה'), 'another family sees it');
    await go(c, 'studio/coach/calendar');
    await tomorrow(c);
    expect(!(await c.content()).includes('ריצה ארוכה'), 'the coach sees it');
  });
  await step('family: delete the item', async () => {
    await f.locator('.st-tg-ev.mine', { hasText: 'ריצה ארוכה' }).click();
    await sheet(f).getByRole('button', { name: /מחיקה מהיומן/ }).click();
    await sheet(f).getByRole('button', { name: 'למחוק?' }).click(); await f.waitForTimeout(1200);
    expect((await q(`select count(*)::int n from studio_player_events where player_id = $1 and deleted_at is null`, [P1]))[0].n === 0, 'not removed');
    expect(await f.locator('.st-tg-ev.mine').count() === 0, 'still on the board');
  });
  await step('family: the list view shows own items too', async () => {
    await q(`insert into studio_player_events (player_id, kind, title, starts_at, ends_at, created_by)
             values ($1, 'training', 'אימון בעיטות', now() + interval '2 days', now() + interval '2 days 1 hour', 'a0000000-0000-4000-8000-0000000000a1')`, [P1]);
    await go(f, 'studio/family/calendar');
    await f.getByRole('tab', { name: 'רשימה' }).click(); await f.waitForTimeout(800);
    expect((await f.getByRole('main').innerText()).includes('אימון בעיטות'), 'not in the list');
  });
  for (const x of res) console.log(x);
  console.log('page errors', JSON.stringify(log.filter((e) => e.kind !== 'api').slice(0, 10)));
  await b.close(); srv.close(); pool.end();
})();
