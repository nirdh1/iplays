// A coach's invite link (#private-coach/join/<token>): signed out, signed in, invalid links,
// sign-in by code and by the email link, and the two demo buttons after an invite visit.
const { page, log, srv, pool, USERS } = require('./qa.cjs');
const { chromium } = require('playwright');
const res = [];
const q = async (sql, v) => (await pool.query(sql, v)).rows;
async function step(name, fn) {
  const before = log.length; console.error(name);
  try { await fn(); const errs = log.slice(before); res.push((errs.length ? 'WARN ' : 'PASS ') + name + (errs.length ? ' :: ' + errs.map((e) => e.kind + ' ' + (e.url || e.msg) + ' ' + (e.body || '')).join(' || ').slice(0, 400) : '')); }
  catch (e) { const errs = log.slice(before); res.push('FAIL ' + name + ' :: ' + e.message.split('\n')[0].slice(0, 300) + (errs.length ? ' || ' + errs.map((x) => x.kind + ' ' + (x.url || x.msg) + ' ' + (x.body || '')).join(' || ').slice(0, 300) : '')); }
}
const expect = (ok, msg) => { if (!ok) throw new Error(msg); };
const BASE = 'http://localhost:4201/';
const go = async (p, h) => { await p.goto('about:blank'); await p.goto(BASE + (h ? '#' + h : '')); await p.waitForTimeout(1500); };
const shots = process.env.QA_SHOTS || '';
const shot = async (p, name) => { if (shots) await p.screenshot({ path: `${shots}/${name}.png`, fullPage: true }); };
const body = (p) => p.locator('body').innerText();
const BIZ = 'b0000000-0000-4000-8000-000000000001';
const T = { open: 'f1000000-0000-4000-8000-000000000001', expired: 'f1000000-0000-4000-8000-000000000002', used: 'f1000000-0000-4000-8000-000000000003', unknown: 'f1000000-0000-4000-8000-0000000000ff', personal: 'f1000000-0000-4000-8000-000000000005' };
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const sessionFor = (who) => {
  const uid = USERS[who];
  const jwt = b64({ alg: 'HS256' }) + '.' + b64({ sub: uid, role: 'authenticated', exp: 4102444800 }) + '.sig';
  return { access_token: jwt, refresh_token: 'x', expires_at: 4102444800, expires_in: 3600, token_type: 'bearer', user: { id: uid, aud: 'authenticated', role: 'authenticated', email: who + '@qa.invalid', app_metadata: {}, user_metadata: {} } };
};
/** The one-time code from the email: the fake server answers with a session for `who`. */
const acceptCodeAs = (p, who) => p.route('http://stg.local/auth/v1/verify**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(sessionFor(who)) }));

(async () => {
  const P3 = (await q(`select player_id from coaching_player_links where business_id = $1 order by player_id limit 1`, [BIZ]))[0].player_id;
  await q(`insert into players (id, first_name, last_name, birth_year) values ('f1000000-0000-4000-8000-0000000000aa', 'ילדסודי', 'בדיקה', 2016)`);
  await q(`insert into coaching_player_links (business_id, player_id, approved_by) values ($1, 'f1000000-0000-4000-8000-0000000000aa', $2)`, [BIZ, USERS.coach]);
  await q(`insert into coaching_invites (token, business_id, expires_at, max_uses, uses, player_id, relation) values
    ($1, $5, now() + interval '7 days', null, 0, null, null),
    ($2, $5, now() - interval '1 day', null, 0, null, null),
    ($3, $5, now() + interval '7 days', 1, 1, null, null),
    ($4, $5, now() + interval '14 days', 1, 0, 'f1000000-0000-4000-8000-0000000000aa', 'parent')`, [T.open, T.expired, T.used, T.personal, BIZ]);
  const coach = (await q(`select name from coaching_businesses where id = $1`, [BIZ]))[0].name;
  const b = await chromium.launch();

  // ---------------------------------------------------------------- signed out (a private window)
  const v = await page(b, null);
  await step('signed out: the invite shows at once (coach, kind of training, what you get), no login form', async () => {
    await go(v, `private-coach/join/${T.open}`);
    const t = await body(v);
    expect(t.includes(coach), 'no coach name: ' + t.slice(0, 200));
    expect(t.includes('אימון אישי') && t.includes('כדורגל'), 'no training kind');
    expect(t.includes('מה תקבלו אחרי ההצטרפות'), 'no benefits');
    expect(!t.includes('כתובת אימייל') && !t.includes('איך זה נראה למאמן'), 'login screen shown first');
    expect(await v.getByRole('button', { name: 'המשך לאישור ההזמנה' }).count() === 1, 'no continue button');
    await shot(v, 'invite-signed-out-390');
  });
  await step('signed out: the personal link does not show the child before sign-in', async () => {
    await go(v, `private-coach/join/${T.personal}`);
    const t = await body(v);
    expect(t.includes(coach) && t.includes('קישור אישי'), 'personal link not shown: ' + t.slice(0, 200));
    expect(!t.includes('ילדסודי') && !t.includes('2016'), 'child details before sign-in');
  });
  await step('signed out: continue asks for sign-in, names the coach, offers the way back', async () => {
    await go(v, `private-coach/join/${T.open}`);
    await v.getByRole('button', { name: 'המשך לאישור ההזמנה' }).click(); await v.waitForTimeout(400);
    const t = await body(v);
    expect(t.includes('כתובת אימייל') && t.includes(`ההזמנה של ${coach}`), 'no sign-in with invite context: ' + t.slice(0, 300));
    expect(!t.includes('איך זה נראה למאמן'), 'demo buttons inside the invite sign-in');
    await shot(v, 'invite-login-390');
    await v.getByRole('button', { name: 'חזרה להזמנה' }).click(); await v.waitForTimeout(300);
    expect((await body(v)).includes('מה תקבלו אחרי ההצטרפות'), 'back did not return to the invite');
  });
  await step('signed out → code from the email → back on the same invite, join completes', async () => {
    await acceptCodeAs(v, 'newbie');
    await v.getByRole('button', { name: 'המשך לאישור ההזמנה' }).click(); await v.waitForTimeout(300);
    await v.getByLabel('כתובת אימייל').fill('newbie@qa.invalid');
    await v.getByRole('button', { name: /שליחת לינק כניסה|שליחת קוד/ }).click(); await v.waitForTimeout(500);
    const code = v.getByRole('button', { name: 'יש לי קוד מהמייל' });
    if (await code.count()) await code.click();
    await v.getByLabel('קוד אימות').fill('123456');
    await v.getByRole('button', { name: 'כניסה' }).click(); await v.waitForTimeout(2500);
    expect(v.url().includes(`private-coach/join/${T.open}`), 'left the invite: ' + v.url());
    const t = await body(v);
    expect(t.includes('שלב 1 מתוך 2') && t.includes(coach), 'not on the join step: ' + t.slice(0, 300));
    await shot(v, 'invite-after-code-390');
    await v.getByLabel('שם פרטי').fill('תום');
    await v.getByLabel('שנת לידה').fill('2015');
    await v.getByRole('button', { name: 'הוספה' }).click(); await v.waitForTimeout(800);
    await v.getByRole('button', { name: /^הצטרפות עם/ }).click(); await v.waitForTimeout(1500);
    expect((await body(v)).includes('שלב 2 מתוך 2'), 'join did not complete');
    const r = await q(`select 1 from coaching_player_links l join player_guardians g on g.player_id = l.player_id where l.business_id = $1 and g.user_id = $2 and l.status = 'active'`, [BIZ, USERS.newbie]);
    expect(r.length === 1, 'no link in the database');
  });

  // ---------------------------------------------------------------- the email link (bare address, new tab)
  const w = await page(b, null);
  await step('signed out → email link (opens the bare address) → returns to the invite once', async () => {
    await go(w, `private-coach/join/${T.open}`);
    await w.getByRole('button', { name: 'המשך לאישור ההזמנה' }).click(); await w.waitForTimeout(300);
    await w.evaluate((s) => localStorage.setItem('sb-stg-auth-token', JSON.stringify(s)), sessionFor('parent1'));
    const tab = await w.context().newPage();
    await tab.goto(BASE); await tab.waitForTimeout(2500);
    expect(tab.url().includes(`private-coach/join/${T.open}`), 'not returned to the invite: ' + tab.url());
    expect((await body(tab)).includes('שלב 1 מתוך 2'), 'join screen not shown');
    await go(tab, ''); await tab.waitForTimeout(800);
    expect(!tab.url().includes('private-coach'), 'invite took over a later visit: ' + tab.url());
    await tab.close();
  });

  // ---------------------------------------------------------------- already signed in
  const p1 = await page(b, 'parent1');
  await step('signed in: the invite opens the join step directly', async () => {
    await go(p1, `private-coach/join/${T.open}`);
    const t = await body(p1);
    expect(t.includes('שלב 1 מתוך 2') && t.includes(coach) && t.includes('כדורגל'), 'no join step: ' + t.slice(0, 200));
    expect(!t.includes('כתובת אימייל'), 'login shown to a signed-in parent');
    await shot(p1, 'invite-signed-in-390');
  });
  await step('signed in: an expired link says so', async () => {
    await go(p1, `private-coach/join/${T.expired}`);
    const t = await body(p1);
    expect(t.includes('פג התוקף') && t.includes(coach), 'expired: ' + t.slice(0, 200));
  });

  // ---------------------------------------------------------------- invalid links, signed out
  await step('signed out: expired / used / unknown links explain what happened', async () => {
    const x = await page(b, null);
    await go(x, `private-coach/join/${T.expired}`);
    let t = await body(x);
    expect(t.includes('פג התוקף') && t.includes(coach) && !(await x.getByRole('button', { name: 'המשך לאישור ההזמנה' }).count()), 'expired: ' + t.slice(0, 200));
    await shot(x, 'invite-expired-390');
    await go(x, `private-coach/join/${T.used}`);
    t = await body(x);
    expect(t.includes('כבר נוצל'), 'used: ' + t.slice(0, 200));
    await go(x, `private-coach/join/${T.unknown}`);
    t = await body(x);
    expect(t.includes('לא מצאנו את ההזמנה'), 'unknown: ' + t.slice(0, 200));
    await x.context().close();
  });

  // ---------------------------------------------------------------- demo buttons after an invite visit
  const d = await page(b, null);
  await step('demo: after opening an invite (and pressing continue), "איך זה נראה למאמן" opens the coach demo', async () => {
    await go(d, `private-coach/join/${T.open}`);
    await d.getByRole('button', { name: 'המשך לאישור ההזמנה' }).click(); await d.waitForTimeout(300);
    await go(d, '');
    await d.getByRole('button', { name: 'איך זה נראה למאמן' }).click(); await d.waitForTimeout(2500);
    const t = await body(d);
    expect(t.includes('כך נראית האפליקציה למאמן') && !t.includes('הוזמנתם') && d.url().includes('#studio/coach'), 'coach demo: ' + d.url() + ' ' + t.slice(0, 200));
    await shot(d, 'demo-coach-after-invite-390');
  });
  await step('demo: then "איך זה נראה לשחקן" opens the player demo', async () => {
    await d.getByRole('button', { name: 'יציאה מההדגמה' }).first().click(); await d.waitForTimeout(2000);
    await d.getByRole('button', { name: 'איך זה נראה לשחקן' }).click(); await d.waitForTimeout(2500);
    const t = await body(d);
    expect(t.includes('כך נראית האפליקציה לשחקן') && !t.includes('הוזמנתם') && d.url().includes('#studio/family'), 'player demo: ' + d.url() + ' ' + t.slice(0, 200));
  });
  await step('demo: a second tab of the same browser (invite opened in the first) opens the coach demo', async () => {
    const one = await d.context().newPage();
    await one.goto(BASE + `#private-coach/join/${T.open}`); await one.waitForTimeout(1200);
    await one.getByRole('button', { name: 'המשך לאישור ההזמנה' }).click(); await one.waitForTimeout(300);
    const two = await d.context().newPage();
    await two.goto(BASE); await two.waitForTimeout(1200);
    await two.getByRole('button', { name: 'איך זה נראה למאמן' }).click(); await two.waitForTimeout(2500);
    let t = await body(two);
    expect(t.includes('כך נראית האפליקציה למאמן') && !t.includes('הוזמנתם'), 'second tab coach demo: ' + two.url() + ' ' + t.slice(0, 200));
    const three = await d.context().newPage();
    await three.goto(BASE); await three.waitForTimeout(1200);
    await three.getByRole('button', { name: 'איך זה נראה לשחקן' }).click(); await three.waitForTimeout(2500);
    t = await body(three);
    expect(t.includes('כך נראית האפליקציה לשחקן') && !t.includes('הוזמנתם'), 'third tab player demo: ' + three.url() + ' ' + t.slice(0, 200));
  });

  // ---------------------------------------------------------------- desktop layout
  await step('desktop: the continue button sits inside the invite card', async () => {
    const x = await page(b, null, 1440);
    await go(x, `private-coach/join/${T.open}`);
    const card = await x.locator('.st-invite-card').boundingBox();
    const btn = await x.getByRole('button', { name: 'המשך לאישור ההזמנה' }).boundingBox();
    expect(card && btn && btn.y >= card.y && btn.y + btn.height <= card.y + card.height, 'button outside the card');
    expect(btn.y < 700, 'button below the fold: ' + btn.y);
    await shot(x, 'invite-signed-out-1440');
    const y = await page(b, 'parent2', 1440);
    await go(y, `private-coach/join/${T.open}`);
    const hero = await y.locator('.st-hero').boundingBox();
    const join = await y.getByRole('button', { name: /^הצטרפות עם|^בחרו מי מתאמן/ }).boundingBox();
    expect(join && hero && join.y - (hero.y + hero.height) < 500, 'join button far from the card: ' + (join.y - hero.y));
    await shot(y, 'invite-signed-in-1440');
    await x.context().close(); await y.context().close();
  });

  for (const x of res) console.log(x);
  console.log('page errors', JSON.stringify(log.filter((e) => e.kind !== 'api').slice(0, 10)));
  void P3;
  await b.close(); srv.close(); pool.end();
})();
