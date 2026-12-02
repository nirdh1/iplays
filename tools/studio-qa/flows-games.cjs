// Team games: a parent loads the team's game schedule from a file, the games show in the family
// calendar, and the private coach sees them only after the family shares them.
const fs = require('fs');
const os = require('os');
const path = require('path');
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
const TEAM = 'e0000000-0000-4000-8000-000000000001';
const BIZ = 'b0000000-0000-4000-8000-000000000001';
const ymd = (d) => `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`;
(async () => {
  const P1 = (await q(`select id from players where first_name='נועם'`))[0].id;
  // the child's team: Noam plays in it and parent1 is a member (as a parent)
  await q(`insert into teams (id, name, created_by) values ($1, 'הפועל רמת גן', 'a0000000-0000-4000-8000-0000000000a1')`, [TEAM]);
  await q(`insert into player_assignments (player_id, team_id, is_primary) values ($1, $2, true)`, [P1, TEAM]);
  await q(`insert into team_members (team_id, user_id, role) values ($1, 'a0000000-0000-4000-8000-0000000000a1', 'parent')`, [TEAM]);
  // a schedule file, like one exported from the league site: dates in the next days
  const d1 = new Date(Date.now() + 2 * 864e5), d2 = new Date(Date.now() + 9 * 864e5);
  const file = path.join(os.tmpdir(), 'schedule.csv');
  fs.writeFileSync(file, `מחזור,תאריך,שעה,יריבה,בית/חוץ,מגרש\n1,${ymd(d1)},10:30,מכבי חיפה,בית,רמת גן\n2,${ymd(d2)},12:00,הפועל חולון,חוץ,חולון\n`);

  const b = await chromium.launch();
  const f1 = await page(b, 'parent1');
  const c = await page(b, 'coach');
  await step('family calendar shows the games card with the team', async () => {
    await go(f1, 'studio/family/calendar');
    expect((await f1.locator('body').innerText()).includes('לוח משחקים'), 'no card');
    expect((await f1.locator('body').innerText()).includes('הפועל רמת גן'), 'no team');
  });
  await step('parent loads the schedule file and saves both games', async () => {
    await f1.getByRole('button', { name: 'טעינת לוח משחקים' }).click();
    await f1.getByLabel('קובץ לוח משחקים').setInputFiles(file);
    await f1.waitForTimeout(2000);
    expect((await f1.locator('body').innerText()).includes('מצאנו 2 משחקים'), 'not read');
    await shot(f1, 'family-import-preview');
    await f1.getByRole('button', { name: /הוספת 2 משחקים ליומן/ }).click(); await f1.waitForTimeout(1500);
    expect((await q(`select count(*)::int n from team_matches where team_id=$1`, [TEAM]))[0].n === 2, 'not saved');
    expect((await q(`select home from team_matches where opponent='הפועל חולון'`))[0].home === false, 'away game saved as home');
    expect((await f1.locator('body').innerText()).includes('נוספו 2 משחקים'), 'no confirmation');
  });
  await step('the same file again: both games already in the schedule', async () => {
    await go(f1, 'studio/family/calendar');
    await f1.getByRole('button', { name: 'טעינת לוח משחקים' }).click();
    await f1.getByLabel('קובץ לוח משחקים').setInputFiles(file);
    await f1.waitForTimeout(2000);
    expect((await f1.getByText('כבר בלוח').count()) === 2, 'duplicates not recognized');
    expect(await f1.getByRole('button', { name: 'אין מה לשמור' }).isDisabled(), 'save should be off');
  });
  await step('games show in the family calendar (list)', async () => {
    await go(f1, 'studio/family/calendar');
    await f1.getByRole('tab', { name: 'רשימה' }).click(); await f1.waitForTimeout(500);
    const t = await f1.locator('body').innerText();
    expect(t.includes('משחק מול מכבי חיפה') && t.includes('משחק מול הפועל חולון'), 'not in calendar');
    await shot(f1, 'family-calendar');
  });
  await step('coach sees no games before the family shares', async () => {
    await go(c, 'studio/coach/calendar');
    expect(!(await c.locator('body').innerText()).includes('מול מכבי חיפה'), 'leak before consent');
  });
  await step('parent shares game times with the coach', async () => {
    await go(f1, 'studio/family/calendar');
    await f1.getByLabel(/רואה את מועדי המשחקים של נועם/).check(); await f1.waitForTimeout(800);
    expect((await q(`select share_games from coaching_player_links where business_id=$1 and player_id=$2`, [BIZ, P1]))[0].share_games === true, 'not shared');
    await shot(f1, 'family-share');
  });
  await step('coach week view shows the trainee game and its details', async () => {
    await go(c, 'studio/coach/calendar');
    // the first game is two days away: it may be next week
    let t = await c.locator('body').innerText();
    if (!t.includes('מול מכבי חיפה')) { await c.getByRole('button', { name: 'השבוע הבא' }).click(); await c.waitForTimeout(1200); t = await c.locator('body').innerText(); }
    expect(t.includes('משחק · נועם') && t.includes('מול מכבי חיפה'), 'game not in coach calendar');
    await c.getByRole('button', { name: /משחק · נועם/ }).first().click(); await c.waitForTimeout(300);
    expect((await c.locator('body').innerText()).includes('בבית מול מכבי חיפה'), 'details');
    await shot(c, 'coach-week');
  });
  await step('parent turns sharing off: coach sees nothing', async () => {
    await go(f1, 'studio/family/calendar');
    await f1.getByLabel(/רואה את מועדי המשחקים של נועם/).uncheck(); await f1.waitForTimeout(800);
    await go(c, 'studio/coach/calendar');
    let t = await c.locator('body').innerText();
    await c.getByRole('button', { name: 'השבוע הבא' }).click(); await c.waitForTimeout(1200);
    t += await c.locator('body').innerText();
    expect(!t.includes('מול מכבי חיפה'), 'still visible');
  });
  await step('parent of another child sees no games card for this team', async () => {
    const f2 = await page(b, 'parent2');
    await go(f2, 'studio/family/calendar');
    expect(!(await f2.locator('body').innerText()).includes('הפועל רמת גן'), 'leak');
  });
  for (const x of res) console.log(x);
  console.log('page errors', JSON.stringify(log.filter((e) => e.kind !== 'api').slice(0, 10)));
  await b.close(); srv.close(); pool.end();
})();
