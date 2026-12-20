// Coach updates reach the families: a new session with a note, a note on a booked session, a
// home task; the phone-notification row; each user sees only their own environment.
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
const BIZ = 'b0000000-0000-4000-8000-000000000001';
const shots = process.env.QA_SHOTS || '';
const shot = async (p, name) => { const later = p.getByRole('button', { name: /^לא עכשיו/ }); if (await later.count()) await later.first().click().catch(() => undefined); if (shots) await p.screenshot({ path: `${shots}/${name}.png`, fullPage: true }); };
const A1 = 'a0000000-0000-4000-8000-0000000000a1', A2 = 'a0000000-0000-4000-8000-0000000000a2';
const notes = async (u, like) => (await q(`select count(*)::int n from notification_outbox where user_id=$1 and title like $2`, [u, like]))[0].n;
(async () => {
  const b = await chromium.launch();
  const c = await page(b, 'coach');
  const f1 = await page(b, 'parent1');
  const f2 = await page(b, 'parent2');
  await step('coach creates a session with a note: every family is told', async () => {
    await go(c, 'studio/coach/calendar');
    await c.getByRole('button', { name: 'אימון חדש' }).click();
    await c.getByLabel('שם האימון').fill('סדנת בעיטות');
    await c.getByLabel('מקום', { exact: true }).fill('מגרש הדר יוסף');
    await c.getByLabel(/הערה למשתתפים/).fill('להגיע עם נעלי ספורט');
    await shot(c, 'coach-new-session-note');
    await c.getByRole('button', { name: 'יצירה', exact: true }).click(); await c.waitForTimeout(1500);
    expect((await q(`select note from coaching_sessions where title='סדנת בעיטות'`))[0]?.note === 'להגיע עם נעלי ספורט', 'note not saved');
    expect(await notes(A1, 'אימון חדש: סדנת בעיטות') === 1 && await notes(A2, 'אימון חדש: סדנת בעיטות') === 1, 'families not told');
  });
  await step('family sees the note on the open session and the bell entry', async () => {
    await go(f1, 'studio/family/home');
    expect((await f1.locator('body').innerText()).includes('להגיע עם נעלי ספורט'), 'note not on home');
    await f1.getByRole('button', { name: /התראות/ }).click(); await f1.waitForTimeout(800);
    expect((await f1.locator('body').innerText()).includes('אימון חדש: סדנת בעיטות'), 'not in bell');
    await shot(f1, 'family-bell');
  });
  await step('coach adds a note to a booked session: only booked families told', async () => {
    await go(c, 'studio/coach/calendar');
    await (await findOnBoard(c, /קבוצת חלוצים/)).click(); await c.waitForTimeout(1000);
    await c.getByRole('button', { name: /הוספת הערה/ }).first().click();
    await c.getByLabel('הערה למשתתפים').fill('להביא מים');
    await c.getByRole('button', { name: 'שמירה ושליחה' }).click(); await c.waitForTimeout(1200);
    expect(await notes(A2, 'הערה לאימון: קבוצת חלוצים') === 1, 'booked family not told');
    expect(await notes(A1, 'הערה לאימון%') === 0, 'not booked but told');
    await shot(c, 'coach-session-note');
  });
  await step('coach adds a home task: family told', async () => {
    const P1 = (await q(`select id from players where first_name='נועם'`))[0].id;
    await go(c, 'studio/coach/players/' + P1);
    await c.getByRole('tab', { name: 'תרגול בבית' }).click(); await c.waitForTimeout(500);
    await c.getByLabel(/שם לתרגיל חופשי/).fill('קפיצות חבל'); await c.getByLabel(/^חזרות/).fill('3×50');
    await c.getByRole('button', { name: 'שליחה', exact: true }).click(); await c.waitForTimeout(1000);
    expect(await notes(A1, 'משימה חדשה לבית לנועם') === 1, 'no task notice');
  });
  await step('parent menu: no coach environment, only "I am also a coach"', async () => {
    await go(f1, 'studio/family/home');
    await f1.locator('.st-avatar, [aria-label*="תפריט"]').first().click(); await f1.waitForTimeout(600);
    const t = await f1.locator('.st-menu').innerText();
    expect(!t.includes('מעבר לסביבת המאמן'), 'coach switch shown to a parent');
    expect(t.includes('אני גם מאמן'), 'no way to open a business');
  });
  await step('coach menu: no family environment (no children)', async () => {
    await go(c, 'studio/coach');
    await c.locator('.st-avatar, [aria-label*="תפריט"]').first().click(); await c.waitForTimeout(600);
    expect(!(await c.locator('.st-menu').innerText()).includes('מעבר לסביבת ההורה'), 'family switch shown to a coach');
  });
  await step('a new device lands in the right environment', async () => {
    for (const [p, w] of [[c, 'coach'], [f2, 'family']]) {
      await p.goto('about:blank'); await p.goto('http://localhost:4201/');
      await p.evaluate(() => { try { for (const k of Object.keys(localStorage)) if (k.startsWith('iplays.studio.workspace')) localStorage.removeItem(k); } catch {} });
      await p.goto('about:blank'); await p.goto('http://localhost:4201/#studio'); await p.waitForTimeout(2500);
      expect(p.url().includes('#studio/' + w), w + ' landed on ' + p.url());
    }
  });
  for (const x of res) console.log(x);
  console.log('page errors', JSON.stringify(log.filter((e) => e.kind !== 'api').slice(0, 10)));
  await b.close(); srv.close(); pool.end();
})();
