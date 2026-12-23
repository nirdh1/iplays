// Sign in with Google (next to email + password). Supabase Auth is stood in for at the network edge:
// /auth/v1/authorize answers like Supabase after Google (a redirect back with #access_token=… or #error=…),
// /auth/v1/user returns the account. The app code runs unchanged. Covers: the button and its address,
// a brand-new Google account answering the sign-up questions once (role, phone, terms), an existing
// account linked by email keeping its roles (no extra step), a cancelled sign-in, staying signed in
// after reload, invites surviving the round trip, the account-screen card, and the store-app shell.
// Run with a build that has VITE_GOOGLE_LOGIN=1 (QA_DIST); QA_NOFLAG_DIST = a build without it.
const { chromium } = require('playwright');
const { page, srv, pool, USERS } = require('./qa.cjs');
const q = (s, a) => pool.query(s, a).then((r) => r.rows);
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const shots = process.env.QA_SHOTS || '';
const shot = async (p, name) => { if (shots) await p.screenshot({ path: `${shots}/${name}.png`, fullPage: true }); };
let fails = 0;
const step = async (name, fn) => { if (!!process.env.QA_NOFLAG !== name.startsWith('without')) return; try { await fn(); console.log('PASS', name); } catch (e) { fails++; console.log('FAIL', name, '-', e.message.split('\n').slice(0, 3).join(' | ')); } };
const expect = (c, m) => { if (!c) throw new Error(m); };
const GNEW = 'a0000000-0000-4000-8000-0000000000b1';
const OLD = USERS.coach;
const jwt = (uid) => b64({ alg: 'HS256' }) + '.' + b64({ sub: uid, role: 'authenticated', exp: 4102444800 }) + '.sig';
function user(uid, email, meta, providers) {
  return {
    id: uid, aud: 'authenticated', role: 'authenticated', email, email_confirmed_at: new Date().toISOString(),
    app_metadata: { provider: providers[0], providers }, user_metadata: meta,
    identities: providers.map((pr) => ({ id: uid + pr, identity_id: uid + pr, user_id: uid, provider: pr, identity_data: { email } })),
    created_at: new Date().toISOString(),
  };
}
/** A visitor with a scripted auth server. acct() returns the current user object (mutable state). */
async function visitor(b, acct, width = 390) {
  const p = await page(b, null, width);
  const calls = [];
  await p.context().route('http://stg.local/auth/v1/**', async (route) => {
    const r = route.request(); const u = new URL(r.url()); const path = u.pathname.replace('/auth/v1/', '');
    const body = r.postData() ? JSON.parse(r.postData()) : null; calls.push({ path, body, method: r.method(), query: u.search });
    if (path === 'authorize') {
      const back = u.searchParams.get('redirect_to');
      const a = acct();
      const frag = a.cancel ? 'error=access_denied&error_code=access_denied&error_description=User+cancelled'
        : `access_token=${jwt(a.user.id)}&refresh_token=r-${a.user.id}&expires_in=3600&expires_at=4102444800&token_type=bearer&provider_token=g`;
      return route.fulfill({ status: 302, headers: { location: `${back}#${frag}` } });
    }
    if (path === 'user' && r.method() === 'PUT') { const a = acct(); a.user.user_metadata = { ...a.user.user_metadata, ...(body.data || {}) }; return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(a.user) }); }
    if (path === 'user') return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(acct().user) });
    if (path.startsWith('token')) { const a = acct(); return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ access_token: jwt(a.user.id), refresh_token: 'r2', expires_in: 3600, expires_at: 4102444800, token_type: 'bearer', user: a.user }) }); }
    if (path === 'logout') return route.fulfill({ status: 204, body: '' });
    return route.fulfill({ status: 200, contentType: 'application/json', body: '{}' });
  });
  return { p, calls };
}
const go = async (p, h) => { await p.goto('about:blank'); await p.goto('http://localhost:4201/' + (h ? '#' + h : '')); await p.waitForTimeout(1900); };
const googleBtn = (p) => p.getByRole('button', { name: /(המשך|הרשמה) עם Google/ });

(async () => {
  await q(`insert into auth.users (id, email, raw_user_meta_data) values ($1, 'kid.parent@gmail.invalid', jsonb_build_object('full_name', 'אורית גוגל')) on conflict do nothing`, [GNEW]);
  const before = await q(`select account_types from profiles where id = $1`, [OLD]);
  const b = await chromium.launch();

  await step('login + sign-up screens show "Continue with Google" above the email form, keyboard reachable', async () => {
    const { p } = await visitor(b, () => ({ user: user(GNEW, 'x', {}, ['google']) }));
    await go(p, 'login');
    expect(await googleBtn(p).count() === 1, 'no Google button on login');
    const t = await p.locator('.ip-auth-card').innerText();
    expect(t.indexOf('Google') < t.indexOf('כתובת מייל'), 'Google button should come before the email field');
    for (const s of ['כתובת מייל', 'סיסמה', 'שכחתי סיסמה', 'כניסה עם קוד חד-פעמי למייל']) expect(t.includes(s), 'missing existing option ' + s);
    await p.keyboard.press('Tab'); let found = false;
    for (let i = 0; i < 12 && !found; i++) { found = await p.evaluate(() => document.activeElement?.classList.contains('ip-google-btn')); if (!found) await p.keyboard.press('Tab'); }
    expect(found, 'Google button not reachable with Tab');
    await shot(p, 'google-login-390');
    await p.getByRole('button', { name: /אין לכם חשבון\? הרשמה/ }).click();
    expect(await p.getByRole('button', { name: 'הרשמה עם Google' }).count() === 1, 'no Google button on sign-up');
    await p.context().close();
  });

  await step('button goes to Supabase /authorize with provider=google, redirect back to the site, account picker', async () => {
    const st = { user: user(OLD, 'coach@qa.invalid', { has_password: true }, ['email', 'google']) };
    const { p, calls } = await visitor(b, () => st);
    await go(p, 'login');
    await googleBtn(p).click(); await p.waitForTimeout(2500);
    const a = calls.find((c) => c.path === 'authorize');
    expect(a, 'no authorize call');
    const qs = new URLSearchParams(a.query);
    expect(qs.get('provider') === 'google', 'provider ' + qs.get('provider'));
    expect(qs.get('redirect_to') === 'http://localhost:4201/', 'redirect_to ' + qs.get('redirect_to'));
    expect(qs.get('prompt') === 'select_account', 'prompt ' + qs.get('prompt'));
    await p.context().close();
  });

  await step('existing account (same email): linked, same user id, roles untouched, no sign-up step, token gone from the address', async () => {
    const st = { user: user(OLD, 'coach@qa.invalid', { has_password: true }, ['email', 'google']) };
    const { p, calls } = await visitor(b, () => st);
    await go(p, 'login');
    await googleBtn(p).click(); await p.waitForTimeout(3500);
    expect(!p.url().includes('access_token'), 'token left in the address: ' + p.url());
    expect(await p.getByText('עוד רגע מסיימים').count() === 0, 'existing account was asked the sign-up questions');
    expect(await p.locator('.ip-auth-card').getByLabel('כתובת מייל').count() === 0, 'still on the login screen');
    // the only change allowed on an existing account: which side of the app it last opened
    expect(!calls.some((c) => c.path === 'user' && c.method === 'PUT' && Object.keys(c.body?.data || {}).some((k) => k !== 'studio_workspace')), 'existing account metadata was changed');
    const after = await q(`select account_types from profiles where id = $1`, [OLD]);
    expect(JSON.stringify(after) === JSON.stringify(before), 'account types changed');
    const stored = await p.evaluate(() => JSON.parse(localStorage.getItem('sb-stg-auth-token') || 'null')?.user?.id);
    expect(stored === OLD, 'session not stored for the same user: ' + stored);
    await p.reload(); await p.waitForTimeout(2200);
    expect(await p.locator('.ip-auth-card').getByLabel('כתובת מייל').count() === 0, 'signed out after reload');
    await p.context().close();
  });

  await step('new Google account: sign-up questions once (name prefilled, phone, role, terms), then into the app as a family', async () => {
    const st = { user: user(GNEW, 'kid.parent@gmail.invalid', { full_name: 'אורית גוגל', name: 'אורית גוגל', email: 'kid.parent@gmail.invalid' }, ['google']) };
    const { p, calls } = await visitor(b, () => st);
    await go(p, 'login');
    await googleBtn(p).click(); await p.waitForTimeout(3500);
    expect(await p.getByText('עוד רגע מסיימים').count() === 1, 'no finish step');
    expect(await p.getByLabel('שם מלא').inputValue() === 'אורית גוגל', 'name not prefilled');
    expect((await p.locator('.ip-auth-card').innerText()).includes('מתחת לגיל 18'), 'no minors note');
    await shot(p, 'google-finish-390');
    await p.getByRole('button', { name: 'המשך' }).click(); await p.waitForTimeout(300);
    expect((await p.getByRole('alert').innerText()).includes('טלפון'), 'phone not required');
    await p.getByLabel('טלפון נייד').fill('050-1234567');
    await p.getByRole('radio', { name: /הורה או שחקן/ }).check({ force: true });
    await p.getByRole('button', { name: 'המשך' }).click(); await p.waitForTimeout(300);
    expect((await p.getByRole('alert').innerText()).includes('תנאי השימוש'), 'terms not required');
    await p.getByLabel(/תנאי השימוש/).check(); await p.getByLabel(/מדיניות הפרטיות/).check();
    await p.getByRole('button', { name: 'המשך' }).click(); await p.waitForTimeout(3000);
    const put = calls.find((c) => c.path === 'user' && c.method === 'PUT' && c.body?.data?.signup_role);
    expect(put, 'sign-up answers not saved');
    const d = put.body.data;
    expect(d.signup_role === 'family' && d.has_password === false && d.terms_accepted_at && d.privacy_accepted_at && d.phone === '050-1234567', 'bad meta ' + JSON.stringify(d));
    expect(!('password' in put.body), 'a password was sent');
    expect(await p.getByText('עוד רגע מסיימים').count() === 0, 'finish step did not go away');
    const types = await q(`select account_types from profiles where id = $1`, [GNEW]);
    expect(JSON.stringify(types[0]?.account_types) === '["parent"]', 'account types ' + JSON.stringify(types));
    expect(st.user.user_metadata.signup_applied === true, 'first-sign-in step did not run');
    // reload: no sign-up step again, still signed in
    await p.reload(); await p.waitForTimeout(2200);
    expect(await p.getByText('עוד רגע מסיימים').count() === 0, 'asked again after reload');
    expect(await p.locator('.ip-auth-card').getByLabel('כתובת מייל').count() === 0, 'signed out after reload');
    // no daily "set a password" popup for a Google account
    await p.waitForTimeout(3500);
    expect(await p.getByText('הגדירו סיסמה לחשבון').count() === 0, 'password nudge shown to a Google account');
    await p.context().close();
  });

  await step('existing coach + parent on a new device: no role question after Google sign-in; the choice follows the account', async () => {
    const st = { user: user(OLD, 'coach@qa.invalid', { has_password: true }, ['email', 'google']) };
    // the coach is also a parent: their own child (sample data) in the family side
    await q(`insert into player_guardians (player_id, user_id, relation) select player_id, $1, 'parent' from player_guardians where user_id = $2 limit 1 on conflict do nothing`, [OLD, USERS.parent1]);
    const welcome = (p) => p.getByRole('button', { name: 'אני מאמן, בוא נתחיל' }).count();
    // device 1: nothing remembered here, nothing kept on the account: the coach side, no question
    const one = await visitor(b, () => st);
    await go(one.p, 'login');
    await googleBtn(one.p).click(); await one.p.waitForTimeout(2500);
    await go(one.p, 'studio'); await one.p.waitForTimeout(1500);
    expect(await welcome(one.p) === 0, 'asked "coach or parent" again');
    expect(one.p.url().endsWith('#studio/coach'), 'did not open the coach side: ' + one.p.url());
    // switch to the family side: kept on the account
    await go(one.p, 'studio/family'); await one.p.waitForTimeout(1500);
    expect(st.user.user_metadata.studio_workspace === 'family', 'choice not kept on the account: ' + JSON.stringify(st.user.user_metadata));
    await one.p.context().close();
    // device 2 (fresh browser): opens the family side straight away
    const two = await visitor(b, () => st);
    await go(two.p, 'login');
    await googleBtn(two.p).click(); await two.p.waitForTimeout(2500);
    await go(two.p, 'studio'); await two.p.waitForTimeout(1500);
    expect(await welcome(two.p) === 0, 'asked again on the second device');
    expect(two.p.url().endsWith('#studio/family'), 'second device did not open the chosen side: ' + two.p.url());
    await shot(two.p, 'google-second-device-family-390');
    await two.p.context().close();
    await q(`delete from player_guardians where user_id = $1`, [OLD]);
  });

  await step('join code opened before Google sign-in is used right after the round trip', async () => {
    const st = { user: user(OLD, 'coach@qa.invalid', { has_password: true }, ['email', 'google']) };
    const { p } = await visitor(b, () => st);
    const joins = [];
    p.on('request', (r) => { if (/\/rest\/v1\/rpc\/join/.test(r.url())) joins.push(r.url() + ' ' + (r.postData() || '')); });
    await go(p, 'join/ABC123');
    expect(await p.evaluate(() => !!localStorage.getItem('iplays.pendingInvite')), 'join code not saved before sign-in');
    await googleBtn(p).click(); await p.waitForTimeout(3500);
    expect(joins.some((j) => j.includes('ABC123')), 'join code not used after Google sign-in: ' + joins.join(' | '));
    await p.context().close();
  });

  await step('cancelled at Google: back on the login screen with a Hebrew message, error gone from the address', async () => {
    const { p } = await visitor(b, () => ({ cancel: true, user: user(GNEW, 'x', {}, ['google']) }));
    await go(p, 'login');
    await googleBtn(p).click(); await p.waitForTimeout(3000);
    expect(!p.url().includes('error'), 'error left in address: ' + p.url());
    const alert = await p.getByRole('alert').first().innerText();
    expect(alert.includes('בוטלה'), 'message: ' + alert);
    expect(await p.getByLabel('כתובת מייל').count() === 1, 'login form missing');
    await p.context().close();
  });

  await step('account screen: Google card shows connected for a linked account, connect button for an email-only one', async () => {
    const st = { user: user(OLD, 'coach@qa.invalid', { has_password: true }, ['email']) };
    const { p, calls } = await visitor(b, () => st);
    await p.evaluate((s) => localStorage.setItem('sb-stg-auth-token', JSON.stringify(s)), { access_token: jwt(OLD), refresh_token: 'x', expires_at: 4102444800, expires_in: 3600, token_type: 'bearer', user: st.user }).catch(() => undefined);
    await go(p, 'login');
    await p.evaluate((s) => localStorage.setItem('sb-stg-auth-token', JSON.stringify(s)), { access_token: jwt(OLD), refresh_token: 'x', expires_at: 4102444800, expires_in: 3600, token_type: 'bearer', user: st.user });
    await go(p, 'studio/me'); await p.waitForTimeout(800);
    let body = await p.evaluate(() => document.body.innerText);
    if (!body.includes('כניסה עם סיסמה')) { await go(p, 'me'); body = await p.evaluate(() => document.body.innerText); }
    expect(body.includes('כניסה עם Google'), 'no Google card on account screen');
    const btn = p.getByRole('button', { name: 'חיבור חשבון Google' });
    expect(await btn.count() === 1, 'no connect button');
    await shot(p, 'google-account-card-390');
    await btn.click(); await p.waitForTimeout(1500);
    const link = calls.find((c) => /identities|authorize/.test(c.path) && c.query.includes('google'));
    expect(link, 'connect did not call Supabase linkIdentity: ' + calls.map((c) => c.path).join(','));
    await p.context().close();
  });

  if (process.env.QA_NOFLAG) {
    await step('without VITE_GOOGLE_LOGIN=1: no Google button anywhere, login unchanged', async () => {
      const { p } = await visitor(b, () => ({ user: user(GNEW, 'x', {}, ['google']) }));
      await go(p, 'login');
      expect(await googleBtn(p).count() === 0, 'Google button shown with the flag off');
      expect(await p.getByLabel('כתובת מייל').count() === 1, 'email field missing');
      await p.context().close();
    });
  }

  await b.close(); srv.close(); await pool.end();
  console.log(fails ? `${fails} FAILED` : 'ALL PASSED');
  process.exit(fails ? 1 : 0);
})();
