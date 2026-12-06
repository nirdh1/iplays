// Fixed coach for a fixed session: the owner picks a staff coach once and every later session of the
// weekly series (and sessions the series adds later) gets him; one notice to the coach.
const { chromium } = require('playwright');
const { page, srv, pool, findOnBoard } = require('./qa.cjs');
const q = (s, a) => pool.query(s, a).then((r) => r.rows);
const shots = process.env.QA_SHOTS || '';
let fails = 0;
const step = async (n, fn) => { try { await fn(); console.log('PASS', n); } catch (e) { fails++; console.log('FAIL', n, '-', e.message.split('\n')[0]); } };
const expect = (c, m) => { if (!c) throw new Error(m); };
const BIZ = 'b0000000-0000-4000-8000-000000000001';
const K = 'a0000000-0000-4000-8000-0000000000e2';
const SER = 'd5000000-0000-4000-8000-000000000001';
const A = 'd5000000-0000-4000-8000-0000000000a1', B2 = 'd5000000-0000-4000-8000-0000000000a2', C = 'd5000000-0000-4000-8000-0000000000a3';
(async () => {
  await q(`insert into auth.users (id, email) values ($1, 'coach2@qa.invalid') on conflict do nothing`, [K]);
  await q(`insert into profiles (id, full_name) values ($1, 'יוסי לוי') on conflict (id) do update set full_name = excluded.full_name`, [K]);
  await q(`insert into coaching_staff (business_id, user_id) values ($1, $2) on conflict do nothing`, [BIZ, K]);
  await q(`insert into coaching_series (id, business_id, title, minutes, venue, capacity) values ($1, $2, 'קבוצה קבועה', 60, 'מגרש', 8)`, [SER, BIZ]);
  const at = (d) => { const x = new Date(); x.setDate(x.getDate() + d); x.setHours(18, 0, 0, 0); return x.toISOString(); };
  for (const [id, d] of [[A, 1], [B2, 8], [C, 15]])
    await q(`insert into coaching_sessions (id, business_id, series_id, title, starts_at, ends_at, venue, capacity) values ($1, $2, $3, 'קבוצה קבועה', $4, $4::timestamptz + interval '1 hour', 'מגרש', 8)`, [id, BIZ, SER, at(d)]);
  const b = await chromium.launch();
  const o = await page(b, 'coach');
  await step('owner sets a coach for all coming sessions of the fixed session', async () => {
    await o.goto('http://localhost:4201/#studio/coach/calendar'); await o.waitForTimeout(1800);
    await (await findOnBoard(o, A)).click(); await o.waitForTimeout(1000);
    const d = o.getByRole('dialog');
    expect(await d.getByLabel('לכל המפגשים הבאים באימון הקבוע').isChecked(), 'checkbox not on by default');
    await d.getByLabel('מי מאמן').selectOption({ label: 'יוסי לוי' }); await o.waitForTimeout(1500);
    const r = await q(`select count(*)::int n from coaching_sessions where series_id = $1 and coach_user_id = $2`, [SER, K]);
    expect(r[0].n === 3, 'assigned ' + r[0].n);
    expect((await d.innerText()).includes('עודכנו 3 מפגשים'), 'no confirmation');
    expect((await q(`select count(*)::int n from notification_outbox where user_id = $1 and title like 'שובצת לאימון קבוע%'`, [K]))[0].n === 1, 'coach not told once');
    if (shots) await d.screenshot({ path: `${shots}/series-coach.png` });
  });
  await step('unticked: only this session goes back to the owner', async () => {
    await o.goto('about:blank'); await o.goto('http://localhost:4201/#studio/coach/calendar'); await o.waitForTimeout(1800);
    await (await findOnBoard(o, A)).click(); await o.waitForTimeout(1000);
    const d = o.getByRole('dialog');
    await d.getByLabel('לכל המפגשים הבאים באימון הקבוע').uncheck();
    await d.getByLabel('מי מאמן').selectOption({ label: 'אני' }); await o.waitForTimeout(1500);
    const r = await q(`select id, coach_user_id from coaching_sessions where series_id = $1 order by starts_at`, [SER]);
    expect(r[0].coach_user_id === null && r[1].coach_user_id === K && r[2].coach_user_id === K, JSON.stringify(r));
  });
  console.log(fails ? fails + ' FAILED' : 'ALL PASS');
  await b.close(); srv.close(); pool.end(); process.exit(fails ? 1 : 0);
})();
