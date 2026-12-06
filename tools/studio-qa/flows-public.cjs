// The coach's public page (#c/<slug>, no login) with a trial request, and the health declaration.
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
const BIZ = 'b0000000-0000-4000-8000-000000000001';
(async () => {
  await q(`insert into coaching_availability (business_id, weekday, start_time, end_time, slot_minutes, venue)
           select $1, d, '17:00', '19:00', 60, '' from generate_series(0, 6) d`, [BIZ]);
  const b = await chromium.launch();
  const c = await page(b, 'coach');
  const v = await page(b, null);
  await step('coach: the dashboard points to the public page while there is none', async () => {
    await go(c, 'studio/coach/dash');
    expect(await c.getByRole('link', { name: /דף ציבורי למשפחות חדשות/ }).count() === 1, 'no nudge');
  });
  await step('coach: set up and open the public page in settings', async () => {
    await go(c, 'studio/coach/settings');
    const card = c.getByRole('region', { name: 'הדף הציבורי שלי' });
    await card.getByLabel('כתובת הדף').fill('QA Coach!');
    expect(await card.getByLabel('כתובת הדף').inputValue() === 'qacoach', 'slug not cleaned');
    await card.getByLabel('כתובת הדף').fill('qa-coach');
    await card.getByLabel(/אזור/).fill('רמת גן');
    await card.getByLabel(/כפתור וואטסאפ/).check();
    await card.getByLabel(/פתוח לכל מי שיש לו את הקישור/).check();
    await card.getByRole('button', { name: 'שמירה' }).click(); await c.waitForTimeout(1200);
    const r = await q(`select slug, published, area, show_phone from coaching_public_pages where business_id = $1`, [BIZ]);
    expect(r.length === 1 && r[0].slug === 'qa-coach' && r[0].published && r[0].area === 'רמת גן' && r[0].show_phone, 'not saved: ' + JSON.stringify(r));
    expect((await card.innerText()).includes('#c/qa-coach'), 'no link shown');
    await shot(c, 'coach-public-settings');
  });
  await step('visitor (no account): the page shows the coach in the iPlays frame', async () => {
    await go(v, 'c/qa-coach');
    const text = await v.locator('body').innerText();
    const name = (await q(`select name from coaching_businesses where id = $1`, [BIZ]))[0].name;
    expect(text.includes(name), 'no coach name');
    expect(text.includes('רמת גן'), 'no area');
    expect(text.includes('מופעל על ידי') && text.includes('iPlays'), 'no iPlays brand');
    expect(await v.getByRole('button', { name: 'שליחת בקשה' }).count() === 1, 'no form');
    expect(!(text.includes('כניסה') && text.includes('סיסמה')), 'login screen shown');
    await shot(v, 'public-page');
  });
  await step('visitor: send a trial request with a preferred time', async () => {
    await v.getByLabel('השם שלכם').fill('רונית אבן');
    await v.getByLabel('טלפון').fill('052-7654321');
    await v.getByLabel('שם המתאמן').fill('איתי');
    await v.getByLabel(/שנת לידה/).fill('2015');
    const slot = v.getByRole('button', { pressed: false }).filter({ hasText: /\d\d:\d\d/ }).first();
    await slot.click();
    await v.getByRole('button', { name: 'שליחת בקשה' }).click(); await v.waitForTimeout(600);
    expect((await v.locator('body').innerText()).includes('צריך לאשר'), 'adult box not required');
    await v.getByLabel(/אני ההורה/).check();
    await v.getByRole('button', { name: 'שליחת בקשה' }).click(); await v.waitForTimeout(1200);
    expect(await v.getByRole('status').filter({ hasText: 'הבקשה נשלחה' }).count() === 1, 'not sent');
    const r = await q(`select child_name, birth_year, preferred_at is not null p, status, created_by from coaching_trial_requests`);
    expect(r.length === 1 && r[0].child_name === 'איתי' && r[0].birth_year === 2015 && r[0].p && r[0].status === 'new' && r[0].created_by === null, 'bad row: ' + JSON.stringify(r));
    await shot(v, 'public-sent');
  });
  await step('visitor: an unknown address says the page is not available', async () => {
    await go(v, 'c/no-such-coach');
    expect((await v.locator('body').innerText()).includes('הדף לא זמין'), 'no message');
  });
  await step('coach: the request is on the dashboard and can be approved: the child is added and the parent gets a personal link', async () => {
    await go(c, 'studio/coach/dash');
    const card = c.getByRole('region', { name: 'בקשות לאימון ניסיון' });
    const text = await card.innerText();
    expect(text.includes('איתי') && text.includes('רונית אבן') && text.includes('1 חדשות'), 'request not shown: ' + text.slice(0, 200));
    await shot(c, 'coach-trial-inbox');
    await card.getByRole('button', { name: 'אישור והוספה כמתאמן' }).click(); await c.waitForTimeout(1500);
    expect((await q(`select status from coaching_trial_requests`))[0].status === 'joined', 'status not set');
    const t = await q(`select p.first_name, p.birth_year, d.contact_name, d.contact_phone from coaching_player_links l join players p on p.id = l.player_id
      join coaching_trainee_details d on d.business_id = l.business_id and d.player_id = l.player_id where p.first_name = 'איתי' and p.birth_year = 2015`);
    expect(t.length === 1 && t[0].contact_name === 'רונית אבן', 'trainee not added: ' + JSON.stringify(t));
    expect((await q(`select count(*)::int n from coaching_invites where player_id is not null and max_uses = 1 and expires_at > now()`))[0].n >= 1, 'no personal link');
    const wa = await card.getByRole('link', { name: /שליחת קישור הצטרפות להורה/ }).getAttribute('href');
    expect(wa.includes('private-coach%2Fjoin%2F') || wa.includes('private-coach/join/'), 'no join link in whatsapp: ' + wa);
    await shot(c, 'coach-trial-approved');
    const n = await q(`select count(*)::int n from notification_outbox where title = 'בקשה לאימון ניסיון'`);
    expect(n[0].n === 1, 'coach not notified');
  });
  await step('coach: closing the page hides it from visitors', async () => {
    await go(c, 'studio/coach/settings');
    const card = c.getByRole('region', { name: 'הדף הציבורי שלי' });
    await card.getByLabel(/פתוח לכל מי שיש לו את הקישור/).uncheck();
    await card.getByRole('button', { name: 'שמירה' }).click(); await c.waitForTimeout(1000);
    await go(v, 'c/qa-coach');
    expect((await v.locator('body').innerText()).includes('הדף לא זמין'), 'closed page still open');
  });

  const f = await page(b, 'parent1');
  const P1 = (await q(`select id from players where first_name='נועם'`))[0].id;
  await step('family: home reminds about the health declaration', async () => {
    await go(f, 'studio/family/home');
    expect(await f.getByRole('link', { name: /הצהרת בריאות למאמן/ }).count() === 1, 'no nudge');
  });
  await step('family: fill and sign the health declaration', async () => {
    await go(f, 'studio/family/profile');
    const card = f.getByRole('region', { name: 'הצהרת בריאות' });
    expect((await card.innerText()).includes('חסרה'), 'not marked missing');
    await card.getByRole('button', { name: 'מילוי הצהרה' }).click();
    const groups = card.getByRole('group');
    const n = await groups.count();
    expect(n === 8, 'questions: ' + n);
    for (let i = 0; i < n; i++) await groups.nth(i).getByRole('button', { name: i === 3 ? 'כן' : 'לא' }).click();
    await card.getByLabel(/מה המאמן צריך לדעת/).fill('משאף לפני ריצה');
    await card.getByLabel('שם מלא לחתימה').fill('מיכל לוי');
    await card.getByRole('button', { name: 'חתימה ושמירה' }).click(); await f.waitForTimeout(600);
    expect((await card.innerText()).includes('צריך לאשר'), 'declaration box not required');
    await card.getByRole('checkbox').check();
    await shot(f, 'family-health-form');
    await card.getByRole('button', { name: 'חתימה ושמירה' }).click(); await f.waitForTimeout(1200);
    const r = await q(`select any_yes, details, signer_relation, (answers->>'lungs')::boolean lungs from coaching_health_declarations where player_id = $1`, [P1]);
    expect(r.length === 1 && r[0].any_yes && r[0].lungs && r[0].details === 'משאף לפני ריצה' && r[0].signer_relation === 'parent', 'bad row: ' + JSON.stringify(r));
    expect((await card.innerText()).includes('חתומה'), 'not marked signed');
    await shot(f, 'family-health-signed');
    await go(f, 'studio/family/home');
    expect(await f.getByRole('link', { name: /הצהרת בריאות/ }).count() === 0, 'nudge still shown');
  });
  await step('coach: the trainee card shows what to read', async () => {
    await go(c, `studio/coach/players/${P1}`);
    const card = c.getByRole('region', { name: 'הצהרת בריאות' });
    const text = await card.innerText();
    expect(text.includes('יש מה לקרוא') && text.includes('אסתמה') && text.includes('משאף לפני ריצה'), 'coach view: ' + text.slice(0, 200));
    await shot(c, 'coach-health');
  });
  await step('another family cannot read it', async () => {
    const cl = await pool.connect();
    let r = 'read';
    try {
      await cl.query(`begin; set local role authenticated; select set_config('request.jwt.claim.sub', 'a0000000-0000-4000-8000-0000000000a2', true);`);
      await cl.query(`select studio_health($1)`, [P1]);
    } catch (e) { r = e.message; } finally { await cl.query('rollback'); cl.release(); }
    expect(String(r).includes('not authorized'), 'other family: ' + r);
  });
  for (const x of res) console.log(x);
  console.log('page errors', JSON.stringify(log.filter((e) => e.kind !== 'api').slice(0, 10)));
  await b.close(); srv.close(); pool.end();
})();
