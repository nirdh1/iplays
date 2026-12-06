// "Players your age": the player's weekly rhythm next to the same birth year.
// Default (fewer than 30 players) -> a recommendation; 30+ -> real medians; ahead -> praise + band.
const { chromium } = require('playwright');
const { page, log, srv, pool } = require('./qa.cjs');
const res = [];
const q = async (sql, v) => (await pool.query(sql, v)).rows;
async function step(name, fn) {
  const before = log.length; console.error(name);
  try { await fn(); const errs = log.slice(before); res.push((errs.length ? 'WARN ' : 'PASS ') + name + (errs.length ? ' :: ' + errs.map((e) => e.kind + ' ' + (e.url || e.msg) + ' ' + (e.body || '')).join(' || ').slice(0, 400) : '')); }
  catch (e) { res.push('FAIL ' + name + ' :: ' + e.message.split('\n')[0].slice(0, 200)); }
}
const expect = (ok, msg) => { if (!ok) throw new Error(msg); };
const go = async (p, h) => { await p.goto('about:blank'); await p.goto('http://localhost:4201/#' + h); await p.waitForTimeout(1800); };
const shots = process.env.QA_SHOTS || '';
const card = (p) => p.getByRole('region', { name: 'הקצב מול בני הגיל' });
const shot = async (p, name) => { if (!shots) return; await card(p).evaluate((e) => window.scrollTo(0, e.getBoundingClientRect().top + window.scrollY - 70)); await p.waitForTimeout(300); await card(p).screenshot({ path: `${shots}/${name}.png` }); };
const full = async (p, name) => { if (shots) await p.screenshot({ path: `${shots}/${name}.png`, fullPage: true }); };
(async () => {
  const b = await chromium.launch();
  const p = await page(b, 'parent1');
  const noam = (await q(`select id from players where first_name = 'נועם'`))[0].id;
  await step('family: few players born 2013 -> the 3 + 1 recommendation, said as a recommendation', async () => {
    await go(p, 'studio/family/home');
    const t = await card(p).innerText();
    expect(t.includes('היעד המומלץ לגיל') && t.includes('3 אימוני קבוצה') && t.includes('בני 2013'), 'no recommendation: ' + t);
    expect(!t.includes('עושים בדרך כלל'), 'claims what others do without data');
    await shot(p, 'rhythm-default');
  });
  await step('family: 35 active players born 2013 -> real figures, a nudge and a booking button', async () => {
    await q(`insert into teams (id, name, created_by) values ('d0000000-0000-4000-8000-0000000000e1', 'הפועל QA', 'a0000000-0000-4000-8000-0000000000c1')`);
    await q(`insert into training_sessions (team_id, starts_at)
             select 'd0000000-0000-4000-8000-0000000000e1', date_trunc('hour', now()) - make_interval(days => d) + interval '1 hour'
             from generate_series(-5, 26, 2) d where d % 7 <> 5`);
    await q(`insert into players (id, first_name, last_name, birth_year)
             select ('d0000000-0000-4000-8000-' || lpad(i::text, 12, '0'))::uuid, 'עמית' || i, 'ק', 2013 from generate_series(1, 34) i`);
    await q(`insert into player_assignments (player_id, team_id, is_primary)
             select ('d0000000-0000-4000-8000-' || lpad(i::text, 12, '0'))::uuid, 'd0000000-0000-4000-8000-0000000000e1', true from generate_series(1, 34) i
             union all select $1::uuid, 'd0000000-0000-4000-8000-0000000000e1'::uuid, true`, [noam]);
    // 20 of them train privately once a week (own calendar items stand in for the coach here)
    await q(`insert into studio_player_events (player_id, kind, title, starts_at, ends_at)
             select ('d0000000-0000-4000-8000-' || lpad(i::text, 12, '0'))::uuid, 'training', 'פרטי',
                    now() - make_interval(days => w * 7 + 2), now() - make_interval(days => w * 7 + 2) + interval '1 hour'
             from generate_series(1, 20) i, generate_series(0, 3) w`);
    await go(p, 'studio/family/home');
    const t = await card(p).innerText();
    expect(t.includes('עושים בדרך כלל') && t.includes('לפי 35 שחקנים'), 'no real figures: ' + t);
    expect(t.includes('רוצים לעלות רמה') || t.includes('השבוע כבר בקצב'), 'no nudge: ' + t);
    expect(await card(p).getByRole('link', { name: /הרשמה לאימון פרטי/ }).count() === 1, 'no booking button');
    expect(!/עמית/.test(await p.locator('body').innerText()), 'a name leaked');
    await shot(p, 'rhythm-data-nudge');
    await full(p, 'rhythm-home-390');
    await card(p).getByRole('link', { name: /הרשמה לאימון פרטי/ }).click(); await p.waitForTimeout(800);
    const y = await p.locator('#open-sessions').evaluate((e) => e.getBoundingClientRect().top);
    expect(y < 300, 'did not scroll to open sessions: ' + y);
  });
  await step('family: Noam adds two extra trainings a week -> praise and an anonymous band', async () => {
    await q(`insert into studio_player_events (player_id, kind, title, starts_at, ends_at)
             select $1, 'fitness', 'ריצה', now() - make_interval(days => d * 3 + 1), now() - make_interval(days => d * 3 + 1) + interval '40 minutes'
             from generate_series(0, 7) d`, [noam]);
    await go(p, 'studio/family/home');
    const t = await card(p).innerText();
    expect(t.includes('כל הכבוד'), 'no praise: ' + t);
    expect(/10%|25%/.test(t), 'no band: ' + t);
    await shot(p, 'rhythm-ahead');
  });
  await step('family: "hide for the week" removes the card and it stays hidden', async () => {
    await card(p).getByRole('button', { name: 'הסתרה לשבוע' }).click();
    expect(await card(p).count() === 0, 'still shown');
    await go(p, 'studio/family/home');
    expect(await card(p).count() === 0, 'came back');
  });
  await step('family desktop: card in the home layout', async () => {
    const d = await page(b, 'parent1', 1440);
    await q(`delete from studio_player_events where player_id = $1 and title = 'ריצה'`, [noam]);
    await go(d, 'studio/family/home');
    expect(await card(d).count() === 1, 'no card on desktop');
    await full(d, 'rhythm-home-1440');
  });
  await b.close(); srv.close(); await pool.end();
  console.log(res.join('\n'));
  if (res.some((r) => r.startsWith('FAIL'))) process.exit(1);
})();
