// Sign-up, sign-in, sign-out and routing by account type, from the real login screen.
// Supabase Auth is stood in for at the network edge (/auth/v1/*): the app code runs unchanged.
const { chromium } = require('playwright');
const { page, log, srv, pool, USERS } = require('./qa.cjs');
const q = (s, a) => pool.query(s, a).then((r) => r.rows);
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const shots = process.env.QA_SHOTS || '';
const shot = async (p, name) => { if (shots) await p.screenshot({ path: `${shots}/${name}.png`, fullPage: true }); };
let fails = 0;
const step = async (name, fn) => { try { await fn(); console.log('PASS', name); } catch (e) { fails++; console.log('FAIL', name, '-', e.message.split('\n')[0]); } };
const expect = (c, m) => { if (!c) throw new Error(m); };
const NEW = 'a0000000-0000-4000-8000-0000000000f1';
const NEW2 = 'a0000000-0000-4000-8000-0000000000f2';
const NEW3 = 'a0000000-0000-4000-8000-0000000000f3';
function session(uid, email) {
  const jwt = b64({ alg: 'HS256' }) + '.' + b64({ sub: uid, role: 'authenticated', exp: 4102444800 }) + '.sig';
  return { access_token: jwt, refresh_token: 'r-' + uid, expires_in: 3600, expires_at: 4102444800, token_type: 'bearer',
    user: { id: uid, aud: 'authenticated', role: 'authenticated', email, app_metadata: {}, user_metadata: {}, created_at: new Date().toISOString() } };
}
/** A visitor's page with a scripted auth server. auth(path, body) returns [status, json]. */
async function visitor(b, width, auth) {
  const p = await page(b, null, width);
  const calls = [];
  await p.context().route('http://stg.local/auth/v1/**', async (route) => {
    const r = route.request(); const path = new URL(r.url()).pathname.replace('/auth/v1/', '');
    const body = r.postData() ? JSON.parse(r.postData()) : null; calls.push({ path, body });
    const [status, data] = auth(path, body, r) || [200, {}];
    await route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(data) });
  });
  return { p, calls };
}
const go = async (p, h) => { await p.goto('about:blank'); await p.goto('http://localhost:4201/' + (h ? '#' + h : '')); await p.waitForTimeout(1900);
  const later = p.locator('.ip-a2hs-later'); if (await later.count()) await later.first().click(); };
(async () => {
  await q(`insert into auth.users (id, email) values ($1, 'new@qa.invalid'), ($2, 'new2@qa.invalid'), ($3, 'new3@qa.invalid') on conflict do nothing`, [NEW, NEW2, NEW3]);
  const b = await chromium.launch();

  await step('login screen: new brand, Rubik, dark, no old logo', async () => {
    const { p } = await visitor(b, 390, () => null);
    await go(p, '');
    const s = await p.evaluate(() => ({ font: getComputedStyle(document.querySelector('h1')).fontFamily, bg: getComputedStyle(document.body).backgroundColor,
      logo: !!document.querySelector('[aria-label="iplays"]'), brand: document.body.innerText.includes('iPlays') }));
    expect(/^\s*"?Rubik/.test(s.font), 'font ' + s.font); expect(s.bg === 'rgb(7, 11, 24)', 'bg ' + s.bg); expect(!s.logo && s.brand, 'old logo / no brand');
    await shot(p, 'login-390');
    await p.context().close();
  });

  await step('email: invalid address is refused, nothing sent', async () => {
    const { p, calls } = await visitor(b, 390, () => null);
    await go(p, '');
    const btn = p.getByRole('button', { name: 'שליחת לינק כניסה' });
    expect(await btn.isDisabled(), 'submit enabled with empty email');
    await p.getByLabel('כתובת אימייל').fill('not-an-email'); await btn.click(); await p.waitForTimeout(300);
    expect((await p.getByRole('alert').innerText()).includes('כתובת המייל לא תקינה'), 'no validation error');
    expect(!calls.some((c) => c.path === 'otp'), 'otp was sent');
    await shot(p, 'login-invalid-email');
    await p.context().close();
  });

  await step('sign-up by email link: link sent, wrong code refused, right code opens the name step', async () => {
    const { p, calls } = await visitor(b, 390, (path, body) => {
      if (path === 'otp') return [200, {}];
      if (path === 'verify') return body.token === '123456' ? [200, session(NEW, 'new@qa.invalid')] : [403, { code: 'otp_expired', error_code: 'otp_expired', msg: 'Token has expired or is invalid' }];
      if (path === 'user') return [200, session(NEW, 'new@qa.invalid').user];
    });
    await go(p, '');
    await p.getByLabel('כתובת אימייל').fill('New@QA.invalid'); await p.getByRole('button', { name: 'שליחת לינק כניסה' }).click(); await p.waitForTimeout(600);
    const otp = calls.find((c) => c.path === 'otp');
    expect(otp && otp.body.email === 'new@qa.invalid' && otp.body.create_user === true, 'otp body ' + JSON.stringify(otp && otp.body));
    await shot(p, 'signup-link-sent');
    // the code field is shown right after sending (a code and a link are both in the email)
    expect(await p.locator('#auth-code').isVisible(), 'no code field after sending');
    const codeIn = p.locator('input[autocomplete="one-time-code"], input[inputmode="numeric"]').first();
    await codeIn.fill('000000'); await p.getByRole('button', { name: /^(כניסה|אישור|המשך)/ }).first().click(); await p.waitForTimeout(600);
    expect((await p.getByRole('alert').innerText()).includes('הקוד שגוי'), 'no wrong-code message');
    await codeIn.fill('123456'); await p.getByRole('button', { name: /^(כניסה|אישור|המשך)/ }).first().click(); await p.waitForTimeout(2500);
    const t = await p.locator('body').innerText();
    expect(/שם/.test(t), 'no name step: ' + t.slice(0, 120));
    await shot(p, 'signup-name-step');
    // the button is never silently disabled: it says what is missing
    const cont = p.getByRole('button', { name: 'המשך' });
    expect(!(await cont.isDisabled()), 'continue disabled');
    await cont.click(); await p.waitForTimeout(400);
    expect((await p.getByRole('alert').innerText()).includes('כתבו שם מלא'), 'no name message');
    const name = p.getByLabel(/שם/).first(); await name.fill('מאמן חדש');
    await cont.click(); await p.waitForTimeout(400);
    expect((await p.getByRole('alert').innerText()).includes('בחרו איך'), 'no role message');
    const t0 = await p.locator('body').innerText();
    expect(t0.includes('מאמן/ת או עסק אימונים') && t0.includes('הורה או שחקן/ית') && t0.includes('מועדון רשום בהתאחדות או אקדמיה פרטית'), 'roles: ' + t0.slice(0, 300));
    await shot(p, 'signup-roles');
    await p.getByRole('radio', { name: /מאמן\/ת או עסק אימונים/ }).check();
    await cont.click(); await p.waitForTimeout(2500);
    expect(p.url().includes('#studio/coach'), 'not in coach: ' + p.url());
    expect((await p.locator('body').innerText()).includes('בוא נקים את העסק שלך'), 'no business setup');
    await shot(p, 'signup-coach-setup');
    await p.context().close();
  });

  await step('sign-up as a parent: name, then the family workspace asks for the player', async () => {
    const { p } = await visitor(b, 390, (path, body) => {
      if (path === 'otp') return [200, {}];
      if (path === 'verify') return [200, session(NEW2, 'new2@qa.invalid')];
      if (path === 'user') return [200, session(NEW2, 'new2@qa.invalid').user];
    });
    await go(p, '');
    await p.getByLabel('כתובת אימייל').fill('new2@qa.invalid'); await p.getByRole('button', { name: 'שליחת לינק כניסה' }).click(); await p.waitForTimeout(600);
    // the code field is already open after sending
    await p.locator('input[autocomplete="one-time-code"], input[inputmode="numeric"]').first().fill('654321');
    await p.getByRole('button', { name: /^(כניסה|אישור|המשך)/ }).first().click(); await p.waitForTimeout(2500);
    expect(await p.getByText('הורה לשחקן').count() === 0, 'old account-type choice shown');
    await p.getByLabel(/שם/).first().fill('הורה חדש');
    await p.getByRole('radio', { name: /הורה או שחקן/ }).check();
    await p.getByRole('button', { name: 'המשך' }).click(); await p.waitForTimeout(2500);
    expect(p.url().includes('#studio/family'), 'not in family: ' + p.url());
    expect((await p.locator('body').innerText()).includes('נתחיל בפרופיל של השחקן'), 'no player setup');
    await shot(p, 'signup-family-setup');
    await p.context().close();
  });

  await step('sign-up as a club: the club sign-up opens (join an existing club or open one)', async () => {
    const { p } = await visitor(b, 390, (path) => {
      if (path === 'otp') return [200, {}];
      if (path === 'verify') return [200, session(NEW3, 'new3@qa.invalid')];
      if (path === 'user') return [200, session(NEW3, 'new3@qa.invalid').user];
    });
    await go(p, '');
    await p.getByLabel('כתובת אימייל').fill('new3@qa.invalid'); await p.getByRole('button', { name: 'שליחת לינק כניסה' }).click(); await p.waitForTimeout(600);
    await p.locator('input[autocomplete="one-time-code"], input[inputmode="numeric"]').first().fill('654321');
    await p.getByRole('button', { name: /^(כניסה|אישור|המשך)/ }).first().click(); await p.waitForTimeout(2500);
    await p.getByLabel(/שם/).first().fill('מנהל מועדון');
    await p.getByRole('radio', { name: /מועדון רשום בהתאחדות/ }).check();
    // the approval notice shows the moment the club option is picked
    expect((await p.getByRole('note').innerText()).includes('כפוף לאישור מנהל המערכת'), 'no approval notice');
    await shot(p, 'signup-club-notice');
    await p.getByRole('button', { name: 'המשך' }).click(); await p.waitForTimeout(2500);
    expect(p.url().includes('#club'), 'not in club: ' + p.url());
    const t = await p.locator('body').innerText();
    expect(t.includes('ניהול מועדון'), 'no club screen: ' + t.slice(0, 200));
    await shot(p, 'signup-club');
    // a club account never lands in the coach business setup: not from the bare address, not from #studio
    for (const h of ['', 'studio']) {
      await p.goto('about:blank'); await p.goto('http://localhost:4201/' + (h ? '#' + h : '')); await p.waitForTimeout(2500);
      expect(p.url().includes('#club'), `"${h}" opened ${p.url()}`);
    }
    // opened by hand, the coach setup says where clubs sign up
    await p.goto('about:blank'); await p.goto('http://localhost:4201/#studio/coach'); await p.waitForTimeout(2000);
    expect((await p.locator('body').innerText()).includes('נרשמת כמועדון או אקדמיה'), 'no club notice on the coach setup');
    // open a club by hand: it waits for the Super Admin; after approval the owner gets the Club OS entry
    await p.goto('about:blank'); await p.goto('http://localhost:4201/#club'); await p.waitForTimeout(2000);
    await p.getByRole('button', { name: /פתיחה ידנית/ }).click(); await p.waitForTimeout(300);
    expect((await p.locator('body').innerText()).includes('כפוף לאישור מנהל המערכת'), 'no notice on manual open');
    await p.getByLabel('שם').last().fill('אקדמיית בדיקה'); await p.getByLabel('עיר').last().fill('חולון');
    await p.getByRole('button', { name: 'פתיחה' }).click(); await p.waitForTimeout(2500);
    let t2 = await p.locator('body').innerText();
    expect(t2.includes('המועדון ממתין לאישור מנהל המערכת') && !t2.includes('כניסה ל-Club OS'), 'pending state: ' + t2.slice(0, 300));
    await shot(p, 'club-pending');
    const c = await q(`select id, status from clubs where name = 'אקדמיית בדיקה'`);
    expect(c.length === 1 && c[0].status === 'pending_verification', 'club row: ' + JSON.stringify(c));
    await q(`update clubs set status = 'verified' where id = $1`, [c[0].id]);
    await p.reload(); await p.waitForTimeout(2500);
    t2 = await p.locator('body').innerText();
    expect(t2.includes('כניסה ל-Club OS') && !t2.includes('ממתין לאישור'), 'after approval: ' + t2.slice(0, 300));
    await shot(p, 'club-approved');
    await p.context().close();
  });

  for (const [who, ws] of [['coach', 'coach'], ['parent2', 'family']]) {
    await step(`password sign-in as ${who}: wrong password message, right one opens the ${ws} workspace`, async () => {
      const email = who + '@qa.invalid';
      const { p } = await visitor(b, 390, (path, body) => {
        if (path.startsWith('token')) return body.password === 'Right-pass-1' ? [200, session(USERS[who], email)] : [400, { code: 'invalid_credentials', error_code: 'invalid_credentials', msg: 'Invalid login credentials' }];
        if (path === 'user') return [200, session(USERS[who], email).user];
        if (path === 'logout') return [204, {}];
      });
      await go(p, '');
      await p.getByRole('button', { name: 'יש לי סיסמה' }).click();
      await p.getByLabel('כתובת אימייל').fill(email); await p.getByLabel('סיסמה').fill('wrong');
      await p.getByRole('button', { name: 'כניסה', exact: true }).click(); await p.waitForTimeout(600);
      expect((await p.getByRole('alert').innerText()).includes('המייל או הסיסמה לא נכונים'), 'no wrong-password message');
      await shot(p, `login-wrong-password`);
      await p.getByLabel('סיסמה').fill('Right-pass-1'); await p.getByRole('button', { name: 'כניסה', exact: true }).click(); await p.waitForTimeout(3000);
      expect(p.url().includes('#studio/' + ws), 'landed on ' + p.url());
      await shot(p, `login-${who}-landed`);
      // sign out from the avatar menu
      await p.locator('.st-av').first().click(); await p.waitForTimeout(300);
      await p.getByRole('button', { name: 'יציאה', exact: true }).click(); await p.waitForTimeout(1500);
      expect((await p.locator('body').innerText()).includes('ברוכים השבים'), 'not back on login after sign-out');
      await p.context().close();
    });
  }

  await step('forgot password: back to the email-link sign-in', async () => {
    const { p } = await visitor(b, 390, () => null);
    await go(p, '');
    await p.getByRole('button', { name: 'יש לי סיסמה' }).click();
    await p.getByRole('button', { name: /שכחתי סיסמה/ }).click();
    expect(await p.getByRole('button', { name: 'שליחת לינק כניסה' }).count() === 1, 'no link sign-in');
    await p.context().close();
  });

  await step('own details and contact open inside the studio, no sample children', async () => {
    const p = await page(b, 'coach');
    await go(p, 'studio/coach/dash');
    await p.locator('.st-av').first().click(); await p.getByRole('button', { name: 'הפרטים שלי' }).click(); await p.waitForTimeout(1500);
    const t = await p.locator('body').innerText();
    expect(!/נועם לוי|מאיה לוי|הכוכבים כפר סבא/.test(t), 'sample children shown');
    expect(await p.locator('.st-skin').count() > 0 && await p.locator('.ip-header').count() === 0, 'old app frame shown');
    await shot(p, 'coach-my-details');
    await p.getByRole('button', { name: /חזרה/ }).first().click(); await p.waitForTimeout(800);
    expect(p.url().includes('#studio/coach'), 'back went to ' + p.url());
    await p.locator('.st-av').first().click(); await p.getByRole('button', { name: /צור קשר/ }).click(); await p.waitForTimeout(1200);
    expect(await p.locator('.ip-header').count() === 0, 'old app frame on contact');
    await shot(p, 'coach-contact');
    await p.context().close();
  });

  console.log(fails ? `${fails} FAILED` : 'ALL PASS', JSON.stringify(log.slice(0, 8)));
  await b.close(); srv.close(); pool.end(); process.exit(fails ? 1 : 0);
})();
