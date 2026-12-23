// Email + password: sign-up (coach football / basketball, family), email confirmation once, sign-in,
// wrong password, show/hide, forgot password (link + code, expired link), first password for an older
// account, session kept on reload, sign-out, terms page. Supabase Auth is stood in for at the network
// edge (/auth/v1/*) with the same request/response shapes; the app code runs unchanged.
const { chromium } = require('playwright');
const { page, log, srv, pool, USERS } = require('./qa.cjs');
const q = (s, a) => pool.query(s, a).then((r) => r.rows);
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const shots = process.env.QA_SHOTS || '';
const shot = async (p, name) => { if (shots) await p.screenshot({ path: `${shots}/${name}.png`, fullPage: true }); };
let fails = 0;
const step = async (name, fn) => { try { await fn(); console.log('PASS', name); } catch (e) { fails++; console.log('FAIL', name, '-', e.message.split('\n').slice(0,3).join(' | ')); } };
const expect = (c, m) => { if (!c) throw new Error(m); };
const NEW = 'a0000000-0000-4000-8000-0000000000f1';
const NEW2 = 'a0000000-0000-4000-8000-0000000000f2';
const NEW3 = 'a0000000-0000-4000-8000-0000000000f3';
const OLD = USERS.parent1;
function user(uid, email, meta) {
  return { id: uid, aud: 'authenticated', role: 'authenticated', email, app_metadata: { provider: 'email' }, user_metadata: meta || {}, identities: [{ id: uid }], created_at: new Date().toISOString() };
}
function session(uid, email, meta) {
  const jwt = b64({ alg: 'HS256' }) + '.' + b64({ sub: uid, role: 'authenticated', exp: 4102444800 }) + '.sig';
  return { access_token: jwt, refresh_token: 'r-' + uid, expires_in: 3600, expires_at: 4102444800, token_type: 'bearer', user: user(uid, email, meta) };
}
/** A visitor's page with a scripted auth server. auth(path, body, method) returns [status, json]. */
async function visitor(b, width, auth) {
  const p = await page(b, null, width);
  const calls = [];
  await p.context().route('http://stg.local/auth/v1/**', async (route) => {
    const r = route.request(); const u = new URL(r.url()); const path = u.pathname.replace('/auth/v1/', '');
    const body = r.postData() ? JSON.parse(r.postData()) : null; calls.push({ path, body, method: r.method(), query: u.search });
    const [status, data] = auth(path, body, r.method()) || [200, {}];
    await route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(data) });
  });
  return { p, calls };
}
const go = async (p, h) => { await p.goto('about:blank'); await p.goto('http://localhost:4201/' + (h ? (h.startsWith('?') ? h : '#' + h) : '')); await p.waitForTimeout(1900); };
/** close the add-to-home-screen hint if it is up (it sits over the page) */
const noHint = async (p) => { const h = p.locator('.ip-a2hs', { hasText: 'במסך הבית' }).locator('.ip-a2hs-later'); if (await h.count()) { await h.first().click(); await p.waitForTimeout(200); } };
const alertText = async (p) => (await p.getByRole('alert').count()) ? p.getByRole('alert').first().innerText() : '';
const bad = (code, msg, status = 400) => [status, { code, error_code: code, msg }];

/** A full sign-up through the form; returns the signup call. */
async function signUp(p, calls, f) {
  await p.getByRole('button', { name: /אין לכם חשבון\? הרשמה/ }).click();
  await p.getByLabel('שם מלא').fill(f.name);
  await p.getByLabel('כתובת מייל').fill(f.email);
  await p.getByLabel('סיסמה', { exact: true }).fill(f.pw);
  await p.getByLabel('אימות סיסמה', { exact: true }).fill(f.pw2 ?? f.pw);
  await p.getByLabel('טלפון נייד').fill(f.phone ?? '050-1234567');
  if (f.role) await p.getByRole('radio', { name: new RegExp(f.role) }).check({ force: true });
  if (f.sport) await p.getByRole('radio', { name: new RegExp(f.sport) }).click();
  if (f.terms !== false) { await p.getByLabel(/תנאי השימוש/).check(); await p.getByLabel(/מדיניות הפרטיות/).check(); }
  await p.getByRole('button', { name: 'יצירת חשבון' }).click(); await p.waitForTimeout(700);
  return calls.find((c) => c.path === 'signup');
}

(async () => {
  for (const [id, email, name] of [[NEW, 'new@qa.invalid', 'דני מאמן'], [NEW2, 'new2@qa.invalid', 'רוני סלים'], [NEW3, 'new3@qa.invalid', 'הורה חדש']])
    await q(`insert into auth.users (id, email, raw_user_meta_data) values ($1, $2, jsonb_build_object('full_name', $3::text)) on conflict do nothing`, [id, email, name]);
  const b = await chromium.launch();

  await step('login screen: new logo (ball), Rubik, dark, email + password, links', async () => {
    const { p } = await visitor(b, 390, () => null);
    await go(p, '');
    const s = await p.evaluate(() => ({ font: getComputedStyle(document.querySelector('h1')).fontFamily, bg: getComputedStyle(document.body).backgroundColor,
      ball: !!document.querySelector('[aria-label="iPlays"] svg clipPath'), text: document.body.innerText }));
    expect(/Rubik/.test(s.font), 'font ' + s.font); expect(s.bg === 'rgb(7, 11, 24)', 'bg ' + s.bg); expect(s.ball, 'no new logo');
    for (const t of ['כתובת מייל', 'סיסמה', 'שכחתי סיסמה', 'הרשמה', 'הגדרת סיסמה לחשבון קיים']) expect(s.text.includes(t), 'missing ' + t);
    await shot(p, 'login-390');
    await p.setViewportSize({ width: 1440, height: 900 }); await shot(p, 'login-1440');
    await p.context().close();
  });

  await step('sign-in: invalid email, wrong password, show/hide, right password, session kept on reload, sign-out', async () => {
    const email = 'coach@qa.invalid';
    const { p, calls } = await visitor(b, 390, (path, body) => {
      if (path.startsWith('token')) return body.password === 'Right-pass-1' ? [200, session(USERS.coach, email, { has_password: true })] : bad('invalid_credentials', 'Invalid login credentials');
      if (path === 'user') return [200, user(USERS.coach, email, { has_password: true })];
      if (path === 'logout') return [204, {}];
    });
    await go(p, '');
    await p.getByLabel('כתובת מייל').fill('not-an-email'); await p.getByLabel('סיסמה', { exact: true }).fill('x');
    await p.getByRole('button', { name: 'כניסה', exact: true }).click(); await p.waitForTimeout(300);
    expect((await alertText(p)).includes('כתובת המייל לא תקינה'), 'no email validation');
    expect(!calls.some((c) => c.path.startsWith('token')), 'request sent for a bad email');
    await p.getByLabel('כתובת מייל').fill(email); await p.getByLabel('סיסמה', { exact: true }).fill('wrong');
    expect(await p.getByLabel('סיסמה', { exact: true }).getAttribute('type') === 'password', 'password visible by default');
    await p.getByRole('button', { name: 'הצגת הסיסמה' }).click();
    expect(await p.getByLabel('סיסמה', { exact: true }).getAttribute('type') === 'text', 'show did not work');
    await p.getByRole('button', { name: 'הסתרת הסיסמה' }).click();
    await p.getByRole('button', { name: 'כניסה', exact: true }).click(); await p.waitForTimeout(600);
    expect((await alertText(p)).includes('המייל או הסיסמה לא נכונים'), 'no wrong-password message');
    await shot(p, 'login-wrong-password');
    const tok = calls.find((c) => c.path.startsWith('token'));
    expect(tok.query.includes('grant_type=password') && tok.body.email === email, 'password grant: ' + tok.query);
    await p.getByLabel('סיסמה', { exact: true }).fill('Right-pass-1'); await p.getByRole('button', { name: 'כניסה', exact: true }).click(); await p.waitForTimeout(3000);
    expect(p.url().includes('#studio/coach'), 'landed on ' + p.url());
    const stored = await p.evaluate(() => Object.keys(localStorage).filter((k) => /pass/i.test(localStorage.getItem(k) || '') && /Right-pass-1/.test(localStorage.getItem(k) || '')));
    expect(stored.length === 0, 'password stored in localStorage: ' + stored);
    await p.reload(); await p.waitForTimeout(2500);
    expect(p.url().includes('#studio/coach') && !(await p.locator('body').innerText()).includes('כניסה ל-iPlays'), 'session lost on reload');
    await p.locator('.st-av').first().click(); await p.waitForTimeout(300);
    await p.getByRole('button', { name: /^(יציאה|התנתקות)$/ }).first().click(); await p.waitForTimeout(1500);
    expect((await p.locator('body').innerText()).includes('ברוכים השבים'), 'not back on login after sign-out');
    await p.context().close();
  });

  for (const [uid, email, sport, label] of [[NEW, 'new@qa.invalid', 'football', 'כדורגל'], [NEW2, 'new2@qa.invalid', 'basketball', 'כדורסל']]) {
    await step(`sign-up as a ${sport} coach: checks, confirmation code, lands in the business setup with ${label} picked`, async () => {
      let meta = null;
      const { p, calls } = await visitor(b, 390, (path, body, method) => {
        if (path === 'signup') { meta = body.data; return [200, { ...user(uid, email, body.data), confirmation_sent_at: new Date().toISOString() }]; }
        if (path === 'verify') return body.token === '123456' ? [200, session(uid, email, meta)] : bad('otp_expired', 'Token has expired or is invalid', 403);
        if (path === 'user' && method === 'PUT') { meta = { ...meta, ...(body.data || {}) }; return [200, user(uid, email, meta)]; }
        if (path === 'user') return [200, user(uid, email, meta)];
      });
      await go(p, '');
      // nothing filled: the first missing thing is named
      await p.getByRole('button', { name: /אין לכם חשבון\? הרשמה/ }).click();
      await p.getByRole('button', { name: 'יצירת חשבון' }).click(); await p.waitForTimeout(200);
      expect((await alertText(p)).includes('כתבו שם מלא'), 'no name message');
      await p.getByRole('button', { name: /כבר יש לכם חשבון/ }).click();
      // mismatched passwords
      let c = await signUp(p, calls, { name: 'דני מאמן', email, pw: 'Abcdef12', pw2: 'Abcdef13', role: 'מאמן', sport: label });
      expect(!c && (await alertText(p)).includes('הסיסמאות לא זהות'), 'mismatch not caught');
      await p.getByRole('button', { name: /כבר יש לכם חשבון/ }).click();
      // weak password
      c = await signUp(p, calls, { name: 'דני מאמן', email, pw: 'abcdefgh', role: 'מאמן', sport: label });
      expect(!c && (await alertText(p)).includes('הסיסמה לא עומדת'), 'weak password not caught');
      await p.getByRole('button', { name: /כבר יש לכם חשבון/ }).click();
      // 5 characters: too short (6 is the minimum, the lowest Supabase Auth accepts)
      c = await signUp(p, calls, { name: 'דני מאמן', email, pw: 'abc12', role: 'מאמן', sport: label });
      expect(!c && (await alertText(p)).includes('הסיסמה לא עומדת'), '5-character password not caught');
      expect((await p.locator('.ip-pw-rules').innerText()).includes('לפחות 6 תווים'), 'rule text not 6');
      await p.getByRole('button', { name: /כבר יש לכם חשבון/ }).click();
      // a coach without a sport
      c = await signUp(p, calls, { name: 'דני מאמן', email, pw: 'Abcdef12', role: 'מאמן' });
      expect(!c && (await alertText(p)).includes('בחרו ענף'), 'sport not required');
      const t = await p.locator('body').innerText();
      expect(t.includes('כדורגל') && t.includes('כדורסל') && !/טניס|שחייה|אתלטיקה/.test(t), 'sport cards: ' + t.slice(0, 200));
      await shot(p, `signup-coach-${sport}-form`);
      await p.getByRole('radio', { name: new RegExp(label) }).click();
      await p.getByLabel(/תנאי השימוש/).uncheck();
      await p.getByRole('button', { name: 'יצירת חשבון' }).click(); await p.waitForTimeout(300);
      expect((await alertText(p)).includes('תנאי השימוש'), 'terms not required');
      await p.getByLabel(/תנאי השימוש/).check();
      await p.getByRole('button', { name: 'יצירת חשבון' }).click(); await p.waitForTimeout(800);
      c = calls.find((x) => x.path === 'signup');
      expect(c && c.body.email === email && c.body.password === 'Abcdef12' && c.body.data.signup_role === 'coach' && c.body.data.sport === sport
        && c.body.data.full_name === 'דני מאמן' && c.body.data.terms_accepted_at && c.body.data.privacy_accepted_at, 'signup body ' + JSON.stringify(c && c.body.data));
      expect((await p.locator('body').innerText()).includes('אימות המייל'), 'no verify step');
      await shot(p, `signup-coach-${sport}-verify`);
      await p.locator('#auth-code').fill('000000'); await p.getByRole('button', { name: 'אימות וכניסה' }).click(); await p.waitForTimeout(600);
      expect((await alertText(p)).includes('הקוד שגוי'), 'no wrong-code message');
      await p.locator('#auth-code').fill('123456'); await p.getByRole('button', { name: 'אימות וכניסה' }).click(); await p.waitForTimeout(3500);
      const v = calls.find((x) => x.path === 'verify' && x.body.token === '123456');
      expect(v.body.type === 'signup', 'verify type ' + v.body.type);
      expect(p.url().includes('#studio/coach'), 'not in coach: ' + p.url());
      const t2 = await p.locator('body').innerText();
      expect(t2.includes('בוא נקים את העסק שלך'), 'no business setup: ' + t2.slice(0, 200));
      expect(await p.getByRole('radio', { name: new RegExp(label) }).getAttribute('aria-checked') === 'true', 'sport not preselected');
      expect(calls.some((x) => x.path === 'user' && x.method === 'PUT' && x.body.data && x.body.data.signup_applied), 'choices not marked applied');
      const ph = await q(`select phone from profiles where id = $1`, [uid]);
      expect(ph[0] && /050/.test(ph[0].phone || ''), 'phone not saved: ' + JSON.stringify(ph));
      await shot(p, `signup-coach-${sport}-setup`);
      // the business is created with that sport
      await p.getByRole('button', { name: 'המשך' }).click(); await p.waitForTimeout(500);
      await p.getByRole('button', { name: /דלג/ }).click(); await p.waitForTimeout(2500);
      const bz = await q(`select sport from coaching_businesses where owner_id = $1`, [uid]);
      expect(bz.length === 1 && bz[0].sport === sport, 'business ' + JSON.stringify(bz));
      await p.context().close();
    });
  }

  await step('sign-up as a parent: lands in the family app; an existing address gets no hint that it exists', async () => {
    let meta = null; const email = 'new3@qa.invalid';
    const { p } = await visitor(b, 390, (path, body, method) => {
      if (path === 'signup') { meta = body.data; return [200, user(NEW3, email, body.data)]; }
      if (path === 'verify') return [200, session(NEW3, email, meta)];
      if (path === 'user' && method === 'PUT') { meta = { ...meta, ...(body.data || {}) }; return [200, user(NEW3, email, meta)]; }
      if (path === 'user') return [200, user(NEW3, email, meta)];
    });
    await go(p, '');
    await signUp(p, [], { name: 'הורה חדש', email, pw: 'pass12', role: 'הורה או שחקן' });
    const t = await p.locator('body').innerText();
    expect(t.includes('אימות המייל') && t.includes('אם כבר נרשמתם בעבר'), 'verify page/neutral note');
    await p.locator('#auth-code').fill('111111'); await p.getByRole('button', { name: 'אימות וכניסה' }).click(); await p.waitForTimeout(3500);
    expect(p.url().includes('#studio/family'), 'not in family: ' + p.url());
    await shot(p, 'signup-family-landed');
    await p.context().close();
  });

  await step('duplicate sign-up: Supabase answers like a new account (no identities); same neutral screen, no second account', async () => {
    const { p, calls } = await visitor(b, 390, (path, body) => {
      if (path === 'signup') return [200, { ...user(USERS.coach, body.email, {}), identities: [] }];
    });
    await go(p, '');
    await signUp(p, calls, { name: 'מישהו', email: 'coach@qa.invalid', pw: 'Abcdef12', role: 'מאמן', sport: 'כדורגל' });
    const t = await p.locator('body').innerText();
    expect(t.includes('אימות המייל') && !/כבר קיים|רשום במערכת/.test(t), 'enumeration or no verify: ' + t.slice(0, 200));
    const n = await q(`select count(*)::int n from auth.users where email = 'coach@qa.invalid'`);
    expect(n[0].n <= 1, 'two accounts');
    await p.context().close();
  });

  await step('forgot password: neutral message, code -> new password screen (rules, mismatch) -> saved -> into the app', async () => {
    const email = 'coach@qa.invalid'; let pw = null;
    const { p, calls } = await visitor(b, 390, (path, body, method) => {
      if (path === 'recover') return [200, {}];
      if (path === 'verify') return body.token === '424242' ? [200, session(USERS.coach, email, {})] : bad('otp_expired', 'Token has expired or is invalid', 403);
      if (path === 'user' && method === 'PUT') { pw = body.password; return [200, user(USERS.coach, email, { has_password: true })]; }
      if (path === 'user') return [200, user(USERS.coach, email, pw ? { has_password: true } : {})];
    });
    await go(p, '');
    await p.getByRole('button', { name: 'שכחתי סיסמה' }).click();
    await p.getByLabel('כתובת מייל').fill(email); await p.getByRole('button', { name: 'שליחת קישור' }).click(); await p.waitForTimeout(700);
    const r = calls.find((c) => c.path === 'recover');
    expect(r && r.body.email === email, 'recover body ' + JSON.stringify(r && r.body));
    const t = await p.locator('body').innerText();
    expect(t.includes('אם') && t.includes('רשום ב-iPlays'), 'not neutral: ' + t.slice(0, 200));
    await shot(p, 'forgot-sent');
    await p.locator('#auth-code').fill('111111'); await p.getByRole('button', { name: 'המשך להגדרת סיסמה' }).click(); await p.waitForTimeout(600);
    expect((await alertText(p)).includes('הקוד שגוי'), 'no bad code message');
    await p.locator('#auth-code').fill('424242'); await p.getByRole('button', { name: 'המשך להגדרת סיסמה' }).click(); await p.waitForTimeout(2500);
    expect((await p.locator('body').innerText()).includes('הגדרת סיסמה חדשה'), 'no reset screen');
    expect(calls.find((c) => c.path === 'verify' && c.body.token === '424242').body.type === 'recovery', 'verify type');
    await p.getByLabel('סיסמה חדשה', { exact: true }).fill('short'); await p.getByLabel('אימות סיסמה', { exact: true }).fill('short');
    await p.getByRole('button', { name: 'שמירת הסיסמה' }).click(); await p.waitForTimeout(300);
    expect((await alertText(p)).includes('לא עומדת'), 'weak accepted');
    await p.getByLabel('סיסמה חדשה', { exact: true }).fill('NewPass99'); await p.getByLabel('אימות סיסמה', { exact: true }).fill('NewPass98');
    await p.getByRole('button', { name: 'שמירת הסיסמה' }).click(); await p.waitForTimeout(300);
    expect((await alertText(p)).includes('לא זהות'), 'mismatch accepted');
    await shot(p, 'reset-form');
    await p.getByLabel('אימות סיסמה', { exact: true }).fill('NewPass99');
    await p.getByRole('button', { name: 'שמירת הסיסמה' }).click(); await p.waitForTimeout(900);
    expect(pw === 'NewPass99', 'password not sent: ' + pw);
    expect((await p.locator('body').innerText()).includes('הסיסמה נשמרה'), 'no success');
    await shot(p, 'reset-done');
    await noHint(p);
    await p.getByRole('button', { name: 'המשך לאפליקציה' }).click(); await p.waitForTimeout(2500);
    expect(p.url().includes('#studio'), 'not in app: ' + p.url());
    await p.context().close();
  });

  await step('reset link (token_hash, type=recovery) opens the new-password screen; an expired one says so', async () => {
    const email = 'coach@qa.invalid';
    const { p } = await visitor(b, 390, (path, body) => {
      if (path === 'verify') return body.token_hash === 'good' ? [200, session(USERS.coach, email, {})] : bad('otp_expired', 'Email link is invalid or has expired', 403);
      if (path === 'user') return [200, user(USERS.coach, email, {})];
    });
    await go(p, '?token_hash=good&type=recovery');
    expect((await p.locator('body').innerText()).includes('הגדרת סיסמה חדשה'), 'link did not open the reset screen');
    expect(!p.url().includes('token_hash'), 'token left in the address bar');
    await p.context().close();
    const { p: p2 } = await visitor(b, 390, (path) => (path === 'verify' ? bad('otp_expired', 'Email link is invalid or has expired', 403) : null));
    await go(p2, '?token_hash=old&type=recovery');
    const t = await p2.locator('body').innerText();
    expect(t.includes('פג תוקף') && t.includes('שכחתי סיסמה'), 'expired link: ' + t.slice(0, 200));
    await shot(p2, 'reset-expired');
    await p2.context().close();
  });

  await step('older account (no password): one-time code, same account id, then asked to set a password', async () => {
    const email = 'parent1@qa.invalid';
    const { p, calls } = await visitor(b, 390, (path, body) => {
      if (path === 'otp') return [200, {}];
      if (path === 'verify') return [200, session(OLD, email, {})];
      if (path === 'user') return [200, user(OLD, email, {})];
    });
    await go(p, '');
    await p.getByRole('button', { name: 'כניסה עם קוד חד-פעמי למייל' }).click();
    await p.getByLabel('כתובת מייל').fill(email); await p.getByRole('button', { name: 'שליחת קוד' }).click(); await p.waitForTimeout(600);
    const o = calls.find((c) => c.path === 'otp');
    expect(o && o.body.create_user === false, 'otp may create accounts: ' + JSON.stringify(o && o.body));
    await p.locator('#auth-code').fill('123456'); await p.getByRole('button', { name: 'כניסה', exact: true }).click(); await p.waitForTimeout(2500);
    await noHint(p); await p.waitForTimeout(4000);
    const t = await p.locator('body').innerText();
    expect(t.includes('הגדירו סיסמה לחשבון'), 'no set-password prompt: ' + t.slice(0, 200));
    await shot(p, 'legacy-set-password');
    await p.context().close();
  });

  await step('terms and privacy open signed out', async () => {
    const { p } = await visitor(b, 390, () => null);
    await go(p, 'terms');
    expect((await p.locator('h1').innerText()).includes('תנאי שימוש'), 'no terms');
    await go(p, 'privacy');
    expect((await p.locator('h1').innerText()).includes('מדיניות פרטיות'), 'no privacy');
    await p.context().close();
  });

  console.log(fails ? `${fails} FAILED` : 'ALL PASS', JSON.stringify(log.filter((l) => l.kind !== 'api').slice(0, 8)));
  await b.close(); srv.close(); pool.end(); process.exit(fails ? 1 : 0);
})();
