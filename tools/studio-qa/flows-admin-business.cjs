// Super Admin: edit a coach's business card and close / reopen it (#studio/admin/coach/<id>).
const { chromium } = require('playwright');
const { page, log, srv, pool } = require('./qa.cjs');
const res = [];
const q = async (sql, v) => (await pool.query(sql, v)).rows;
async function step(name, fn) {
  const before = log.length; console.error(name);
  try { await fn(); const errs = log.slice(before); res.push((errs.length ? 'WARN ' : 'PASS ') + name + (errs.length ? ' :: ' + errs.map((e) => e.kind + ' ' + (e.url || e.msg) + ' ' + (e.body || '')).join(' || ').slice(0, 300) : '')); }
  catch (e) { res.push('FAIL ' + name + ' :: ' + e.message.split('\n')[0].slice(0, 200)); }
}
const expect = (ok, msg) => { if (!ok) throw new Error(msg); };
const go = async (p, h) => { await p.goto('about:blank'); await p.goto('http://localhost:4201/#' + h); await p.waitForTimeout(1800); };
const shots = process.env.QA_SHOTS || '';
const ADMIN = 'a0000000-0000-4000-8000-0000000000a2';
const BIZ = 'b0000000-0000-4000-8000-000000000001';
(async () => {
  await q(`insert into platform_admins (user_id) values ($1) on conflict do nothing`, [ADMIN]);
  const b = await chromium.launch();
  const a = await page(b, 'parent2');
  const c = await page(b, 'coach');
  await step('admin edits the business name', async () => {
    await go(a, 'studio/admin/coach/' + BIZ);
    await a.getByRole('button', { name: 'עריכת פרטי העסק' }).click();
    await a.getByLabel('שם העסק').fill('דני אימונים QA');
    await a.getByRole('button', { name: 'שמירה' }).click(); await a.waitForTimeout(1500);
    expect((await q(`select name from coaching_businesses where id = $1`, [BIZ]))[0].name === 'דני אימונים QA', 'not saved');
    expect((await a.locator('body').innerText()).includes('דני אימונים QA'), 'card not refreshed');
  });
  await step('admin closes the business with a reason', async () => {
    await a.getByRole('button', { name: 'סגירת העסק' }).click();
    await a.getByLabel(/סיבה/).fill('חשבון בדיקה');
    await a.getByRole('button', { name: 'סגירת העסק' }).last().click(); await a.waitForTimeout(1500);
    expect((await q(`select closed_at from coaching_businesses where id = $1`, [BIZ]))[0].closed_at, 'not closed');
    expect((await a.locator('body').innerText()).includes('העסק סגור'), 'no closed tag');
    if (shots) await a.screenshot({ path: `${shots}/admin-business-closed.png`, fullPage: true });
  });
  await step('coach sees the closed screen, data kept', async () => {
    await go(c, 'studio/coach');
    expect((await c.locator('body').innerText()).includes('סגור'), 'coach not blocked');
    expect((await q(`select count(*)::int n from coaching_player_links where business_id = $1`, [BIZ]))[0].n > 0, 'trainees gone');
  });
  await step('admin reopens, coach is back', async () => {
    await go(a, 'studio/admin/coach/' + BIZ);
    await a.getByRole('button', { name: 'פתיחת העסק מחדש' }).click(); await a.waitForTimeout(1500);
    await go(c, 'studio/coach');
    expect(!(await c.locator('body').innerText()).includes('העסק "'), 'still closed');
  });
  for (const x of res) console.log(x);
  await b.close(); srv.close(); pool.end();
})();
