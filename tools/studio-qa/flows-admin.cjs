// Platform admin user tools (#studio/admin/users): find a user, unlink / undo, staff place, login link.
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
const ADMIN = 'a0000000-0000-4000-8000-0000000000a2';
const P1 = 'a0000000-0000-4000-8000-0000000000a1';
const BIZ = 'b0000000-0000-4000-8000-000000000001';
(async () => {
  await q(`insert into platform_admins (user_id) values ($1)`, [ADMIN]);
  await q(`insert into coaching_staff (business_id, user_id) values ($1, $2)`, [BIZ, P1]);
  const b = await chromium.launch();
  const a = await page(b, 'parent2');
  const c = await page(b, 'coach');
  await step('not an admin: the users screen is closed', async () => {
    await go(c, 'studio/admin/users');
    expect((await c.locator('body').innerText()).includes('רק למנהלי המערכת'), 'open to a coach');
  });
  await step('admin: find a user by email and open the card', async () => {
    await go(a, 'studio/admin/users');
    await a.getByLabel('חיפוש משתמש').fill('parent1');
    await a.waitForTimeout(1200);
    const list = a.getByRole('region', { name: 'משתמשים' });
    expect(await list.getByRole('link').count() === 1, 'results: ' + await list.getByRole('link').count());
    await shot(a, 'admin-users-search');
    await list.getByRole('link').first().click(); await a.waitForTimeout(1500);
    const text = await a.locator('body').innerText();
    expect(text.includes('מיכל לוי') && text.includes('נועם') && text.includes('בצוות'), 'card: ' + text.slice(0, 300));
    await shot(a, 'admin-user-card');
  });
  await step('admin: send a login link (no new account)', async () => {
    let sent = null;
    a.on('request', (r) => { if (r.url().includes('/auth/v1/otp')) sent = r.postDataJSON(); });
    await a.getByRole('button', { name: 'שליחת קישור כניסה למייל' }).click(); await a.waitForTimeout(800);
    expect(sent && sent.email === 'parent1@qa.invalid' && sent.create_user === false, 'request: ' + JSON.stringify(sent));
    expect(await a.getByRole('status').filter({ hasText: 'קישור כניסה נשלח' }).count() === 1, 'no confirmation');
  });
  await step('admin: separate staff from parent, then undo', async () => {
    const card = a.getByRole('region', { name: 'מאמן וצוות' });
    await card.getByRole('button', { name: 'הסרה מהצוות' }).click();
    expect(await card.getByRole('button', { name: 'הסרה מהצוות' }).isDisabled(), 'no reason needed');
    await card.getByLabel(/סיבה/).fill('ביקשה להפריד');
    await card.getByRole('button', { name: 'הסרה מהצוות' }).click(); await a.waitForTimeout(1200);
    expect((await q(`select status from coaching_staff where user_id = $1`, [P1]))[0].status === 'removed', 'not removed');
    expect((await q(`select count(*)::int n from player_guardians where user_id = $1`, [P1]))[0].n === 1, 'child lost');
    const logCard = a.getByRole('region', { name: 'יומן פעולות' });
    expect((await logCard.innerText()).includes('ביקשה להפריד'), 'reason not in log');
    await shot(a, 'admin-user-log');
    await logCard.getByRole('button', { name: 'ביטול' }).click(); await a.waitForTimeout(1200);
    expect((await q(`select status from coaching_staff where user_id = $1`, [P1]))[0].status === 'active', 'not restored');
  });
  await step('admin: unlink from the child, then undo with the same details', async () => {
    const before = await q(`select relation, kinship, can_report, can_rides, can_pay from player_guardians where user_id = $1`, [P1]);
    const fam = a.getByRole('region', { name: 'שחקנים וילדים' });
    await fam.getByRole('button', { name: 'ניתוק מהשחקן' }).click();
    await fam.getByLabel(/סיבה/).fill('חשבון כפול');
    await fam.getByRole('button', { name: 'ניתוק מהשחקן' }).click(); await a.waitForTimeout(1200);
    expect((await q(`select count(*)::int n from player_guardians where user_id = $1`, [P1]))[0].n === 0, 'still linked');
    expect((await q(`select count(*)::int n from players where first_name = 'נועם'`))[0].n === 1, 'player gone');
    await a.getByRole('region', { name: 'יומן פעולות' }).getByRole('button', { name: 'ביטול' }).click(); await a.waitForTimeout(1200);
    const after = await q(`select relation, kinship, can_report, can_rides, can_pay from player_guardians where user_id = $1`, [P1]);
    expect(JSON.stringify(after) === JSON.stringify(before), 'restored differently: ' + JSON.stringify([before, after]));
  });
  await step('coach without a player profile can open one from the menu', async () => {
    await go(c, 'studio/coach/dash');
    await c.locator('.st-avatar, [aria-label="תפריט"], button[aria-label*="תפריט"]').first().click().catch(() => undefined);
    await c.waitForTimeout(500);
    const has = await c.getByRole('button', { name: /אני גם שחקן או הורה/ }).count();
    const kids = (await q(`select count(*)::int n from player_guardians where user_id = 'a0000000-0000-4000-8000-0000000000c1'`))[0].n;
    expect(kids > 0 ? has === 0 : has === 1, `menu entry ${has} with ${kids} kids`);
  });
  for (const x of res) console.log(x);
  console.log('page errors', JSON.stringify(log.filter((e) => e.kind !== 'api').slice(0, 10)));
  await b.close(); srv.close(); pool.end();
})();
