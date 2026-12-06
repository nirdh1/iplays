// The coach books a trainee by hand from the session sheet, and takes him off again. The family is told each time.
const { chromium } = require('playwright');
const { page, srv, pool, findOnBoard } = require('./qa.cjs');
const q = (s, a) => pool.query(s, a).then((r) => r.rows);
const shots = process.env.QA_SHOTS || '';
let fails = 0;
const step = async (n, fn) => { try { await fn(); console.log('PASS', n); } catch (e) { fails++; console.log('FAIL', n, '-', e.message.split('\n')[0]); } };
const expect = (c, m) => { if (!c) throw new Error(m); };
const S = 'c0000000-0000-4000-8000-000000000002';
const PARENT = 'a0000000-0000-4000-8000-0000000000a1';
(async () => {
  const [{ id: P1 }] = await q(`select p.id from players p join player_guardians g on g.player_id = p.id where g.user_id = $1 and p.first_name = 'נועם'`, [PARENT]);
  const b = await chromium.launch();
  const o = await page(b, 'coach');
  const open = async () => {
    await o.goto('about:blank'); await o.goto('http://localhost:4201/#studio/coach/calendar'); await o.waitForTimeout(1800);
    await (await findOnBoard(o, S)).click(); await o.waitForTimeout(1000);
    return o.getByRole('dialog');
  };
  await step('coach books a trainee for a session', async () => {
    const d = await open();
    await d.getByRole('button', { name: 'רישום שחקן לאימון' }).click(); await o.waitForTimeout(800);
    await d.getByLabel('שחקן').selectOption({ label: 'נועם לוי' });
    await d.getByRole('button', { name: 'רישום', exact: true }).click(); await o.waitForTimeout(1500);
    const r = await q(`select status from coaching_bookings where session_id = $1 and player_id = $2`, [S, P1]);
    expect(r[0]?.status === 'booked', 'not booked: ' + JSON.stringify(r));
    expect((await d.innerText()).includes('נועם נרשם/ה'), 'no confirmation');
    expect((await q(`select count(*)::int n from notification_outbox where user_id = $1 and title = 'נקבע אימון לנועם'`, [PARENT]))[0].n === 1, 'family not told');
    if (shots) await d.screenshot({ path: `${shots}/coach-book.png` });
  });
  await step('coach takes the trainee off, after a confirm', async () => {
    const d = await open();
    await d.getByRole('button', { name: 'רישום שחקן לאימון' }).click(); await o.waitForTimeout(800);
    await d.getByRole('button', { name: 'הסרת נועם מהאימון' }).click();
    await d.getByRole('button', { name: 'הורדה' }).click(); await o.waitForTimeout(1500);
    const r = await q(`select status, late_cancel from coaching_bookings where session_id = $1 and player_id = $2`, [S, P1]);
    expect(r[0]?.status === 'cancelled' && !r[0].late_cancel, JSON.stringify(r));
    expect((await q(`select count(*)::int n from notification_outbox where user_id = $1 and title like 'המאמן ביטל%'`, [PARENT]))[0].n === 1, 'family not told of cancel');
    expect(!(await q(`select 1 from notification_outbox where user_id = 'a0000000-0000-4000-8000-0000000000c1' and title like 'נועם%'`)).length, 'coach told of own action');
  });
  console.log(fails ? fails + ' FAILED' : 'ALL PASS');
  await b.close(); srv.close(); pool.end(); process.exit(fails ? 1 : 0);
})();
