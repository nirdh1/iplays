// Body metrics: the player and the parent fill in weight, height and girths; the private coach
// sees them only after the family shares them with that coach.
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
const body = (p) => p.locator('section[aria-label="מדדי גוף"]');
(async () => {
  const P1 = (await q(`select id from players where first_name='נועם'`))[0].id;
  const P3 = (await q(`select id from players where first_name='איתי'`))[0].id;
  // "newbie" is Itai himself (his own account), next to his parent (parent2)
  await q(`insert into player_guardians (player_id, user_id, relation) values ($1, 'a0000000-0000-4000-8000-0000000000e1', 'self')`, [P3]);
  // an older measurement so the card shows a change and a line
  await q(`insert into player_measurements (player_id, measured_on, height_cm, weight_kg, arm_cm, chest_cm, thigh_cm, created_by)
           values ($1, current_date - 60, 150, 40, 21, 68, 40, 'a0000000-0000-4000-8000-0000000000a1')`, [P1]);

  const b = await chromium.launch();
  const f1 = await page(b, 'parent1');
  const c = await page(b, 'coach');
  await step('parent sees body metrics on the player card, not shared', async () => {
    await go(f1, 'studio/family/card');
    const t = await body(f1).innerText();
    expect(t.includes('משקל') && t.includes('היקף חזה'), 'no card');
    expect(!(await body(f1).getByRole('checkbox').isChecked()), 'shared by default');
  });
  await step('parent adds a measurement: all five values and BMI', async () => {
    await body(f1).getByRole('button', { name: 'מדידה חדשה' }).click();
    await body(f1).getByRole('textbox', { name: /^משקל/ }).fill('41,5');
    await body(f1).getByRole('textbox', { name: /^גובה/ }).fill('152');
    await body(f1).getByRole('textbox', { name: /^היקף זרוע/ }).fill('22');
    await body(f1).getByRole('textbox', { name: /^היקף חזה/ }).fill('70');
    await body(f1).getByRole('textbox', { name: /^היקף ירך/ }).fill('42');
    await body(f1).getByRole('button', { name: 'שמירה' }).click(); await f1.waitForTimeout(1200);
    const r = await q(`select * from player_measurements where player_id=$1 and measured_on=current_date`, [P1]);
    expect(r.length === 1 && Number(r[0].weight_kg) === 41.5 && Number(r[0].chest_cm) === 70, 'not saved');
    const t = await body(f1).innerText();
    expect(t.includes('18') && t.includes('מהקודמת'), 'no BMI / change: ' + t.slice(0, 200));
    await shot(f1, 'family-body');
  });
  await step('an impossible value is refused with a clear message', async () => {
    await body(f1).getByRole('button', { name: 'מדידה חדשה' }).click();
    await body(f1).getByRole('textbox', { name: /^משקל/ }).fill('400');
    await body(f1).getByRole('button', { name: 'שמירה' }).click(); await f1.waitForTimeout(300);
    expect((await body(f1).innerText()).includes('מספר בין 10 ל-200'), 'no message');
    await body(f1).getByRole('button', { name: 'ביטול' }).click();
  });
  await step('coach sees it is private before the family shares', async () => {
    await go(c, `studio/coach/trainees/${P1}`);
    await c.getByRole('tab', { name: 'התפתחות' }).click(); await c.waitForTimeout(800);
    const t = await body(c).innerText();
    expect(t.includes('פרטי') && !t.includes('41.5'), 'leak before sharing');
  });
  await step('parent shares with the coach: coach sees the values', async () => {
    await go(f1, 'studio/family/card');
    await body(f1).getByRole('checkbox').check(); await f1.waitForTimeout(800);
    await go(c, `studio/coach/trainees/${P1}`);
    await c.getByRole('tab', { name: 'התפתחות' }).click(); await c.waitForTimeout(800);
    const t = await body(c).innerText();
    expect(t.includes('41.5') && t.includes('70'), 'not visible after sharing');
    await shot(c, 'coach-body');
  });
  await step('parent stops sharing: coach sees nothing again', async () => {
    await go(f1, 'studio/family/card');
    await body(f1).getByRole('checkbox').uncheck(); await f1.waitForTimeout(800);
    await go(c, `studio/coach/trainees/${P1}`);
    await c.getByRole('tab', { name: 'התפתחות' }).click(); await c.waitForTimeout(800);
    expect(!(await body(c).innerText()).includes('41.5'), 'still visible');
  });
  await step('parent removes a mistaken measurement', async () => {
    await go(f1, 'studio/family/card');
    await body(f1).getByRole('button', { name: /^מחיקת המדידה/ }).first().click();
    await body(f1).getByRole('button', { name: 'מחיקה' }).click(); await f1.waitForTimeout(1000);
    expect((await q(`select count(*)::int n from player_measurements where player_id=$1 and deleted_at is null`, [P1]))[0].n === 1, 'not removed');
  });
  await step('the player fills in their own measurement', async () => {
    const me = await page(b, 'newbie');
    await go(me, 'studio/family/card');
    expect((await body(me).innerText()).includes('עוד לא רשמת'), 'self empty text');
    await body(me).getByRole('button', { name: 'מדידה חדשה' }).click();
    await body(me).getByRole('textbox', { name: /^משקל/ }).fill('45');
    await body(me).getByRole('textbox', { name: /^היקף זרוע/ }).fill('24');
    await body(me).getByRole('button', { name: 'שמירה' }).click(); await me.waitForTimeout(1200);
    expect((await q(`select count(*)::int n from player_measurements where player_id=$1`, [P3]))[0].n === 1, 'not saved');
    expect((await body(me).innerText()).includes('אתה וההורים שלך'), 'privacy line');
  });
  await step('the other parent of that player sees it; another family does not', async () => {
    const f2 = await page(b, 'parent2');
    await go(f2, 'studio/family/card');
    const chip = f2.getByRole('tab', { name: 'איתי' });
    if (await chip.count()) { await chip.click(); await f2.waitForTimeout(800); }
    expect((await body(f2).innerText()).includes('45'), 'parent of the player does not see it');
    expect((await body(f1).innerText()).indexOf('45') === -1, 'leak to another family');
  });
  for (const x of res) console.log(x);
  console.log('page errors', JSON.stringify(log.filter((e) => e.kind !== 'api').slice(0, 10)));
  await b.close(); srv.close(); pool.end();
})();
