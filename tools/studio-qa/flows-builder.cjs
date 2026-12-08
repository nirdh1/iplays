// Coach upgrade stages 4-5: the coach library per sport, favourites, the training builder (phases, rests,
// duplicate, template), training mode marks and notes, a frozen snapshot, programs, home practice
// with the family's report and the coach's feedback.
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
const BIZ = 'b0000000-0000-4000-8000-000000000001';
const COACH = 'a0000000-0000-4000-8000-0000000000c1';
const A1 = 'a0000000-0000-4000-8000-0000000000a1';
const SESSION = 'c0000000-0000-4000-8000-000000000001';
const HOME_EX = 'c0ac4000-0000-4000-a000-0000000f0001'; // נגיעות בכדור במקום (football, safe at home)
const body = async (p) => p.locator('body').innerText();
(async () => {
  const b = await chromium.launch();
  const c = await page(b, 'coach');
  const f1 = await page(b, 'parent1');

  await step('library: football coach sees 50 football exercises, no basketball', async () => {
    await go(c, 'studio/coach/library');
    const t = await body(c);
    expect(t.includes('ספריית תרגילי כדורגל'), 'title');
    expect(!t.includes('כדרור במקום'), 'basketball exercise shown to a football coach');
    expect((await c.locator('li.st-excard').count()) === 50, 'count ' + await c.locator('li.st-excard').count());
    expect(t.includes('טרם אומת מקצועית'), 'no unverified tag');
    await shot(c, 'b-library');
  });
  await step('library: search and home filter', async () => {
    await c.getByLabel(/חיפוש/).first().fill('סוליה'); await c.waitForTimeout(300);
    expect((await c.locator('li.st-excard').count()) >= 1 && (await body(c)).includes('גלגול כדור עם הסוליה'), 'search');
    await c.getByLabel(/חיפוש/).first().fill(''); await c.waitForTimeout(200);
  });
  await step('favourite an exercise: saved for this coach', async () => {
    await go(c, `studio/coach/library/${HOME_EX}`);
    await c.getByRole('button', { name: 'שמירה במועדפים' }).click(); await c.waitForTimeout(800);
    expect((await q(`select count(*)::int n from exercise_favorites where user_id=$1 and exercise_id=$2`, [COACH, HOME_EX]))[0].n === 1, 'no favourite row');
  });
  await step('basketball coach sees only basketball, on a court', async () => {
    await q(`update coaching_businesses set sport='basketball' where id=$1`, [BIZ]);
    await go(c, 'studio/coach/library');
    const t = await body(c);
    expect(t.includes('ספריית תרגילי כדורסל') && t.includes('כדרור במקום') && !t.includes('גלגול כדור עם הסוליה'), 'basketball list');
    expect((await c.locator('.os-pitch__wood').count()) > 0, 'no court floor');
    await shot(c, 'b-library-basketball');
    await q(`update coaching_businesses set sport='football' where id=$1`, [BIZ]);
  });

  let planId = '';
  await step('builder: plan from an exercise, phase, rest, reps, duplicate block, timeline total', async () => {
    await go(c, `studio/coach/library/${HOME_EX}`);
    await c.getByRole('link', { name: 'שילוב במערך אימון חדש' }).click(); await c.waitForTimeout(1500);
    expect((await c.locator('section[aria-label="שלב 1"]').innerText()).includes('נגיעות בכדור במקום'), 'not prefilled');
    await c.getByLabel('שם המערך').fill('אימון שליטה');
    await c.getByLabel('גיל').selectOption({ label: '9–12' });
    await c.getByLabel('רמה').selectOption('1');
    await c.getByLabel('משתתפים').fill('6');
    const s1 = c.locator('section[aria-label="שלב 1"]');
    await s1.getByLabel('שלב באימון').selectOption('warmup');
    await s1.getByLabel('דקות', { exact: true }).fill('10');
    await s1.getByLabel(/מנוחה אחרי/).fill('2');
    if (await s1.getByRole('button', { name: 'חזרות, סטים והערות' }).count()) await s1.getByRole('button', { name: 'חזרות, סטים והערות' }).click();
    await s1.getByLabel('חזרות', { exact: true }).fill('30');
    await s1.getByLabel('הערות לשלב').fill('קצב איטי');
    await s1.getByRole('button', { name: 'שכפול שלב 1' }).click();
    await c.locator('section[aria-label="שלב 2"]').getByLabel('שלב באימון').selectOption('technical');
    await c.getByRole('button', { name: /הפסקה/ }).click();
    const t = await c.locator('section[aria-label="ציר זמן"]').innerText();
    expect(/סה״כ\s*27\s*דק/.test(t), 'total should be 10+2+10+2+3=27: ' + t);
    expect(t.includes('חימום') && t.includes('תרגול טכני'), 'legend');
    await c.getByLabel('תבנית לשימוש חוזר').check();
    await shot(c, 'b-builder');
    await c.getByRole('button', { name: 'שמירת המערך' }).click(); await c.waitForTimeout(1500);
    const r = await q(`select id, is_template, age_group, level, participants, blocks from coaching_plans where title='אימון שליטה'`);
    expect(r.length === 1, 'not saved');
    planId = r[0].id;
    const bl = r[0].blocks;
    expect(r[0].is_template && r[0].age_group === '9–12' && r[0].level === 1 && r[0].participants === 6, 'meta ' + JSON.stringify(r[0]).slice(0, 200));
    expect(bl.length === 3 && bl[0].phase === 'warmup' && bl[0].rest_min === 2 && bl[0].reps === 30 && bl[0].notes === 'קצב איטי' && bl[1].phase === 'technical', 'blocks ' + JSON.stringify(bl).slice(0, 300));
  });
  await step('builder: reorder with the arrows', async () => {
    await go(c, `studio/coach/plans/${planId}`);
    await c.locator('section[aria-label="שלב 3"]').getByRole('button', { name: 'הזזה למעלה' }).click();
    await c.getByRole('button', { name: 'שמירת המערך' }).click(); await c.waitForTimeout(1500);
    const bl = (await q(`select blocks from coaching_plans where id=$1`, [planId]))[0].blocks;
    expect(bl[1].kind === 'break', 'break not moved up: ' + bl.map((x) => x.kind).join(','));
  });
  await step('template: new plan from it, the template stays', async () => {
    await go(c, `studio/coach/plans/${planId}`);
    await c.getByRole('button', { name: /מערך חדש מהתבנית/ }).click(); await c.waitForTimeout(1500);
    const r = await q(`select title, is_template from coaching_plans order by created_at`);
    expect(r.length === 2 && r[1].title === 'אימון שליטה (עותק)' && !r[1].is_template && r[0].is_template, JSON.stringify(r));
    expect(/plans\/[0-9a-f-]{36}/.test(c.url()) && !c.url().includes(planId), 'not on the copy');
  });
  await step('assign, then edit the plan: the session keeps its snapshot', async () => {
    await go(c, 'studio/coach/calendar');
    await (await findOnBoard(c, SESSION)).click(); await c.waitForTimeout(1000);
    await c.getByRole('button', { name: /מערך אימון/ }).first().click(); await c.waitForTimeout(800);
    await c.getByRole('button', { name: /^אימון שליטה/ }).filter({ hasNotText: 'עותק' }).first().click(); await c.waitForTimeout(1200);
    expect((await q(`select count(*)::int n from coaching_plan_assignments where session_id=$1 and plan_id=$2`, [SESSION, planId]))[0].n === 1, 'not assigned');
    await go(c, `studio/coach/plans/${planId}`);
    await c.getByLabel('שם המערך').fill('אימון שליטה - גרסה 2');
    await c.getByRole('button', { name: 'שמירת המערך' }).click(); await c.waitForTimeout(1500);
    const snap = (await q(`select snapshot->>'title' t from coaching_plan_assignments where session_id=$1`, [SESSION]))[0].t;
    expect(snap === 'אימון שליטה', 'snapshot changed: ' + snap);
  });
  await step('training mode: mark blocks done and keep notes', async () => {
    await go(c, `studio/coach/run/${SESSION}`);
    await c.getByRole('button', { name: 'סימון השלב כבוצע' }).click(); await c.waitForTimeout(800);
    await c.getByRole('button', { name: /השלב הבא/ }).click(); await c.waitForTimeout(300);
    await c.getByRole('button', { name: /השלב הבא/ }).click(); await c.waitForTimeout(300);
    await c.getByRole('button', { name: 'סימון השלב כבוצע' }).click(); await c.waitForTimeout(800);
    await c.getByLabel(/הערות אחרי האימון/).fill('הילדים התקשו בקצב');
    await c.getByRole('button', { name: 'שמירת ההערות' }).click(); await c.waitForTimeout(800);
    const r = (await q(`select done_blocks, run_notes from coaching_plan_assignments where session_id=$1`, [SESSION]))[0];
    expect(JSON.stringify(r.done_blocks) === '[0,2]' && r.run_notes === 'הילדים התקשו בקצב', JSON.stringify(r));
    expect((await body(c)).includes('2 מתוך 3 שלבים בוצעו'), 'counter');
    await shot(c, 'b-run');
  });

  await step('program for a trainee with a progress note', async () => {
    const P1 = (await q(`select id from players where first_name='נועם'`))[0].id;
    await go(c, `studio/coach/trainees/${P1}`);
    await c.getByRole('link', { name: /^תוכנית$|\+ ?תוכנית|תוכנית/ }).first().click(); await c.waitForTimeout(1200);
    await c.getByLabel('שם התוכנית').fill('רגל חלשה בחודש');
    await c.getByLabel('מטרה').fill('מסירה מדויקת ברגל שמאל');
    await c.getByLabel('נקודת פתיחה').fill('3 מתוך 10 מסירות');
    await c.getByRole('button', { name: /^אימון שליטה/ }).first().click();
    await c.getByRole('button', { name: 'יצירת התוכנית' }).click(); await c.waitForTimeout(1500);
    const r = await q(`select id, player_id, array_length(plan_ids,1) n from coaching_programs`);
    expect(r.length === 1 && r[0].player_id === P1 && r[0].n === 1, JSON.stringify(r));
    await c.getByLabel('עדכון התקדמות').fill('5 מתוך 10 השבוע');
    await c.getByRole('button', { name: 'הוספה', exact: true }).click(); await c.waitForTimeout(1000);
    const pr = (await q(`select progress from coaching_programs`))[0].progress;
    expect(pr.length === 1 && pr[0].text === '5 מתוך 10 השבוע', JSON.stringify(pr));
    await shot(c, 'b-program');
  });

  await step('home practice from the library: card copied, family told', async () => {
    await go(c, `studio/coach/library/${HOME_EX}`);
    await c.getByRole('link', { name: 'שליחה כתרגול לבית' }).click(); await c.waitForTimeout(1800);
    await c.getByRole('button', { name: 'נועם', exact: false }).first().click();
    await c.getByLabel(/הערה מהמאמן/).fill('10 דקות כל יום');
    await shot(c, 'b-home-new');
    await c.getByRole('button', { name: 'שליחה', exact: true }).click(); await c.waitForTimeout(1500);
    const r = await q(`select title, exercise_id, diagram is not null d, cardinality(steps) s, safety_notes, coach_notes, sport from coaching_home_tasks`);
    expect(r.length === 1 && r[0].exercise_id === HOME_EX && r[0].d && r[0].s > 0 && r[0].safety_notes && r[0].coach_notes === '10 דקות כל יום' && r[0].sport === 'football', JSON.stringify(r).slice(0, 300));
    expect((await q(`select count(*)::int n from notification_outbox where user_id=$1 and title like 'משימה חדשה לבית%'`, [A1]))[0].n === 1, 'family not told');
  });
  await step('family sees the diagram, steps and safety; a bad video link is refused', async () => {
    await go(f1, 'studio/family/home');
    await f1.getByRole('button', { name: /נגיעות בכדור במקום/ }).first().click(); await f1.waitForTimeout(600);
    const t = await body(f1);
    expect(t.includes('איך עושים') && t.includes('בטיחות') && t.includes('10 דקות כל יום'), 'card: ' + t.slice(0, 300));
    expect((await f1.locator('.os svg').count()) > 0, 'no diagram');
    await f1.getByLabel(/קישור לסרטון/).fill('https://evil.example.com/x');
    await f1.getByRole('button', { name: 'עשיתי' }).click(); await f1.waitForTimeout(500);
    expect((await body(f1)).includes('רק מיוטיוב'), 'no link message');
    expect((await q(`select count(*)::int n from coaching_home_completions`))[0].n === 0, 'saved a bad link');
    await shot(f1, 'b-family-task');
  });
  await step('family reports done with a comment and a video link; coach told', async () => {
    await f1.getByLabel(/איך היה/).fill('הצלחתי 40 ברצף');
    await f1.getByLabel(/קישור לסרטון/).fill('https://youtu.be/abc123');
    await f1.getByRole('button', { name: 'עשיתי' }).click(); await f1.waitForTimeout(1500);
    const r = await q(`select comment, video_url, coach_feedback from coaching_home_completions`);
    expect(r.length === 1 && r[0].comment === 'הצלחתי 40 ברצף' && r[0].video_url === 'https://youtu.be/abc123' && r[0].coach_feedback === '', JSON.stringify(r));
    expect((await q(`select count(*)::int n from notification_outbox where user_id=$1 and title like 'תרגול בית בוצע%'`, [COACH]))[0].n === 1, 'coach not told');
  });
  await step('coach gives feedback and a follow-up task; family sees the feedback', async () => {
    await go(c, 'studio/coach/homework');
    expect((await body(c)).includes('מחכים למשוב שלך'), 'no waiting group');
    await c.getByRole('button', { name: /נגיעות בכדור במקום/ }).first().click(); await c.waitForTimeout(500);
    expect((await c.getByRole('link', { name: /סרטון שהמשפחה צירפה/ }).count()) === 1, 'no video link');
    await c.getByLabel('משוב למשפחה').fill('מעולה! עכשיו ברגל שמאל');
    await c.getByRole('button', { name: 'שליחת משוב' }).click(); await c.waitForTimeout(1200);
    expect((await q(`select coach_feedback from coaching_home_completions`))[0].coach_feedback === 'מעולה! עכשיו ברגל שמאל', 'no feedback');
    await c.getByRole('button', { name: /נגיעות בכדור במקום/ }).first().click().catch(() => undefined); await c.waitForTimeout(400);
    if (!(await c.getByRole('button', { name: 'משימת המשך' }).count())) { await c.getByRole('button', { name: /נגיעות בכדור במקום/ }).first().click(); await c.waitForTimeout(400); }
    await c.getByRole('button', { name: 'משימת המשך' }).click(); await c.waitForTimeout(800);
    await c.getByRole('button', { name: 'שליחה', exact: true }).click(); await c.waitForTimeout(1500);
    const r = await q(`select count(*)::int n from coaching_home_tasks where follow_up_of is not null and exercise_id=$1`, [HOME_EX]);
    expect(r[0].n === 1, 'no follow-up');
    await go(f1, 'studio/family/home');
    await f1.getByRole('button', { name: /^נגיעות בכדור במקום/ }).last().click(); await f1.waitForTimeout(600);
    expect((await body(f1)).includes('מעולה! עכשיו ברגל שמאל'), 'family does not see feedback');
  });

  for (const x of res) console.log(x);
  console.log('page errors', JSON.stringify(log.filter((e) => e.kind !== 'api').slice(0, 10)));
  await b.close(); srv.close(); pool.end();
})();
