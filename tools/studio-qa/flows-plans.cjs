// Training boards: the private coach uses the exercise library, builds a plan, assigns it to a session
// and runs it with a timer; families see only the plan title and goal.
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
const body = (p) => p.locator('section[aria-label="מדדי גוף"]');
const SESSION = 'c0000000-0000-4000-8000-000000000001';
(async () => {
  const b = await chromium.launch();
  const c = await page(b, 'coach');
  await step('coach opens the exercise library: base exercises are there', async () => {
    await go(c, 'studio/coach/library');
    await c.waitForTimeout(800);
    const t = await c.locator('body').innerText();
    expect(t.includes('ספריית תרגילי כדורגל') && !t.includes('כדרור במקום'), 'no football library: ' + t.slice(0, 200));
    await shot(c, 'coach-library');
  });
  await step('coach opens an exercise: drawing and copy to my exercises', async () => {
    await c.locator('a.st-excard__link').first().click(); await c.waitForTimeout(1200);
    expect(await c.locator('svg').count() > 0, 'no drawing');
    await shot(c, 'coach-exercise');
    await c.getByRole('button', { name: /שכפול לעותק אישי/ }).first().click(); await c.waitForTimeout(1500);
    expect(/library\/[0-9a-f-]+\/edit/.test(c.url()), 'not in editor: ' + c.url());
    await c.getByRole('button', { name: /שמירה|שמור/ }).first().click(); await c.waitForTimeout(1500);
    const n = (await q(`select count(*)::int n from exercises where scope='personal' and owner_id='a0000000-0000-4000-8000-0000000000c1'`))[0].n;
    expect(n === 1, 'personal copy not saved: ' + n);
  });
  await step('coach builds a plan: exercise, break, stations', async () => {
    await go(c, 'studio/coach/plans');
    expect((await c.locator('body').innerText()).includes('עוד אין מערכי אימון'), 'empty state');
    await c.getByRole('link', { name: /מערך חדש/ }).click(); await c.waitForTimeout(800);
    await c.getByLabel('שם המערך').fill('מסירה ראשונה');
    await c.getByLabel(/^מטרה/).fill('פתיחת גוף לפני הקבלה');
    await c.getByRole('button', { name: 'תרגיל', exact: false }).first().click(); await c.waitForTimeout(1000);
    await c.locator('.st-pick-sheet button.st-pick').first().click(); await c.waitForTimeout(300);
    await c.getByRole('button', { name: /הפסקה/ }).click();
    await c.getByRole('button', { name: /תחנות/ }).click();
    const st = c.locator('section[aria-label="שלב 3"]');
    for (let k = 1; k <= 4; k++) await st.getByLabel(`תחנה ${k}: כותרת`).fill(`תחנה ${k}`);
    await shot(c, 'coach-plan-editor');
    await c.getByRole('button', { name: 'שמירת המערך' }).click(); await c.waitForTimeout(1500);
    const r = await q(`select title, jsonb_array_length(blocks) n from coaching_plans`);
    expect(r.length === 1 && r[0].n === 3, 'plan not saved: ' + JSON.stringify(r));
  });
  await step('a bad plan is refused with a clear message', async () => {
    await go(c, 'studio/coach/plans/new');
    await c.getByRole('button', { name: 'שמירת המערך' }).click(); await c.waitForTimeout(300);
    expect((await c.locator('body').innerText()).includes('צריך שם למערך'), 'no message');
  });
  await step('coach assigns the plan to a session from the calendar', async () => {
    await go(c, 'studio/coach/calendar');
    await (await findOnBoard(c, SESSION)).click(); await c.waitForTimeout(1000);
    await c.getByRole('button', { name: /מערך אימון/ }).first().click(); await c.waitForTimeout(800);
    await c.getByRole('button', { name: /מסירה ראשונה/ }).first().click(); await c.waitForTimeout(1200);
    expect((await q(`select count(*)::int n from coaching_plan_assignments where session_id=$1`, [SESSION]))[0].n === 1, 'not assigned');
    expect((await c.getByRole('link', { name: 'מצב אימון' }).count()) > 0, 'no training mode link');
    await shot(c, 'coach-session-plan');
  });
  await step('training mode: block by block with a timer', async () => {
    await go(c, `studio/coach/run/${SESSION}`);
    let t = await c.locator('body').innerText();
    expect(t.includes('1 / 3') && t.includes('התחלה'), 'run screen');
    await c.getByRole('button', { name: 'התחלה' }).click(); await c.waitForTimeout(1300);
    expect((await c.getByRole('button', { name: 'עצירה' }).count()) === 1, 'timer not running');
    await shot(c, 'coach-run');
    await c.getByRole('button', { name: /השלב הבא/ }).click(); await c.waitForTimeout(300);
    await c.getByRole('button', { name: /השלב הבא/ }).click(); await c.waitForTimeout(300);
    t = await c.locator('body').innerText();
    expect(t.includes('3 / 3') && t.includes('קבוצה 1') && t.includes('סיום ודוח אימון'), 'stations view: ' + t.slice(0, 300));
  });
  await step('families see the topic only, never the exercises', async () => {
    const f2 = await page(b, 'parent2');
    await go(f2, 'studio/family/home');
    let t = await f2.locator('body').innerText();
    if (!t.includes('נושא האימון')) { await f2.getByRole('tab', { name: 'יעל' }).click().catch(() => undefined); await f2.waitForTimeout(800); t = await f2.locator('body').innerText(); }
    expect(t.includes('נושא האימון') && t.includes('מסירה ראשונה'), 'no topic: ' + t.slice(0, 400));
    expect(!t.includes('תחנה 1'), 'exercise details leaked');
    await shot(f2, 'family-topic');
  });
  for (const x of res) console.log(x);
  console.log('page errors', JSON.stringify(log.filter((e) => e.kind !== 'api').slice(0, 10)));
  await b.close(); srv.close(); pool.end();
})();
