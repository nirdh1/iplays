// Landing page + demos QA (IPL-7, IPL-8). Build with a fake backend so the guest path runs:
//   VITE_SUPABASE_URL=https://prod.example.invalid VITE_SUPABASE_ANON_KEY=x npx vite build --outDir /tmp/lpdist
//   (cd /tmp/lpdist && python3 -m http.server 4173) ; AXE=<path to axe.min.js> node tools/studio-qa/flows-landing.cjs
// Checks: guest sees the landing, deep links/invites/returning users keep sign-in, three demos open and exit,
// no request leaves the browser except fonts (so no production database), axe WCAG AA on landing.
const { chromium } = require('playwright');
const fs = require('fs');
const axeSrc = fs.readFileSync(process.env.AXE || require.resolve('axe-core/axe.min.js'), 'utf8');
const B = 'http://localhost:4173/';
let pass = 0, fail = 0;
const ok = (c, name) => { if (c) { pass++; console.log('PASS', name); } else { fail++; console.log('FAIL', name); } };
(async () => {
  const b = await chromium.launch();
  const ext = [];
  const mk = async (vp = { width: 390, height: 844 }, dpr = 1) => { const ctx = await b.newContext({ viewport: vp, deviceScaleFactor: dpr }); const p = await ctx.newPage();
    p.on('request', r => { const u = new URL(r.url()); if (!['localhost', 'fonts.googleapis.com', 'fonts.gstatic.com'].includes(u.hostname)) ext.push(r.url()); }); return [ctx, p]; };
  // 1 landing at bare address
  let [ctx, p] = await mk(); await p.goto(B); await p.waitForSelector('.lp');
  ok(await p.locator('h1').innerText().then(t => t.includes('במקום אחד')), 'guest sees landing at /');
  ok(await p.locator('.ip-auth').count() === 0, 'no login form on landing');
  // axe on landing
  await p.addScriptTag({ content: axeSrc });
  const r = await p.evaluate(async () => (await axe.run(document, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'] })).violations.map(v => v.id + ':' + v.nodes.length));
  console.log('axe landing violations', r); ok(r.length === 0, 'axe WCAG AA on landing: 0 violations');
  // keyboard: first tab = skip link
  await p.keyboard.press('Tab'); ok(await p.evaluate(() => document.activeElement.className) === 'lp-skip', 'first Tab focuses skip link');
  // login button
  await p.getByRole('button', { name: 'כניסה', exact: true }).click(); await p.waitForSelector('.ip-auth');
  ok(await p.locator('.ip-auth-home').count() === 1, '#login shows sign-in with link home');
  await p.addScriptTag({ content: axeSrc });
  const r2 = await p.evaluate(async () => (await axe.run(document, { runOnly: ['wcag2a', 'wcag2aa'] })).violations.map(v => v.id + ':' + v.nodes.length));
  console.log('axe login violations', r2);
  await p.locator('.ip-auth-home').click(); await p.waitForSelector('.lp'); ok(true, 'home link returns to landing');
  await p.getByRole('button', { name: 'הרשמה', exact: true }).click(); await p.waitForSelector('.ip-auth');
  ok(await p.locator('input[type=password]').count() >= 2, '#signup opens the sign-up form');
  await ctx.close();
  // 2 deep link: no landing
  [ctx, p] = await mk(); await p.goto(B + '#studio/coach'); await p.waitForSelector('.ip-auth');
  ok(await p.locator('.lp').count() === 0 && await p.locator('.ip-auth-home').count() === 0, 'deep link #studio/coach goes to sign-in (unchanged)');
  await ctx.close();
  // invite link: no landing
  [ctx, p] = await mk(); await p.goto(B + '#join/ABC234'); await p.waitForSelector('.ip-auth');
  ok(await p.locator('.lp').count() === 0, 'team invite link goes to sign-in (unchanged)');
  await ctx.close();
  // remembered email: login
  [ctx, p] = await mk(); await p.goto(B); await p.evaluate(() => { for (const k of ['iplays.email', 'iplays.lastEmail']) localStorage.setItem(k, 'a@b.co'); });
  await p.goto(B + '#x'); await p.goto(B); await p.reload(); await p.waitForSelector('.ip-auth');
  ok(await p.locator('.lp').count() === 0, 'returning user (remembered email) goes straight to sign-in');
  await ctx.close();
  // 3 demos from landing
  for (const [label, expect] of [['אני הורה', 'נועה'], ['אני מאמן', 'מתאמנים'], ['אני שחקן', 'הכרטיס']]) {
    [ctx, p] = await mk(); await p.goto(B); await p.waitForSelector('.lp');
    await p.getByRole('button', { name: new RegExp('פתיחת ההדגמה.*' + label) }).click();
    await p.waitForSelector('.st-demobar', { timeout: 15000 }); await p.waitForTimeout(1500);
    const txt = await p.locator('body').innerText();
    ok(txt.includes('הנתונים בדויים'), label + ': demo bar says data is invented');
    ok(label !== 'אני הורה' || (txt.includes('נועה') && txt.includes('אורי') && txt.includes('כך נראית האפליקציה להורה')), label + ': content');
    ok(!/79\s*₪|₪\s*79/.test(txt), label + ': no ₪79 shown');
    ok(await p.evaluate(() => !Object.keys(localStorage).some(k => k.startsWith('sb-') )), label + ': no auth token stored in localStorage');
    if (label === 'אני הורה') {
      await p.getByRole('tab', { name: /נועה/ }).click(); await p.waitForTimeout(800);
      ok((await p.locator('body').innerText()).includes('נועה'), 'parent demo switches to second child');
      await p.goto(B + '#studio/family/calendar'); await p.waitForTimeout(1200); await p.getByText('רשימה', { exact: true }).click(); await p.waitForTimeout(600);
      const cal = await p.locator('body').innerText(); ok(cal.includes('קליעה') || cal.includes('הפועל גבעתיים'), 'parent calendar shows the sister\'s basketball');
      await p.screenshot({ path: '/tmp/parent-cal.png' });
    }
    await p.getByRole('button', { name: 'יציאה מההדגמה' }).first().click(); await p.waitForSelector('.lp', { timeout: 10000 });
    ok(true, label + ': exit demo returns to landing');
    await ctx.close();
  }
  ok(ext.length === 0, 'no request left the browser except fonts (no production DB): ' + ext.length);
  if (ext.length) console.log(ext.slice(0, 5));
  // screenshots of landing
  [ctx, p] = await mk({ width: 390, height: 844 }, 2); await p.goto(B); await p.waitForSelector('.lp'); await p.waitForTimeout(800);
  await p.screenshot({ path: '/tmp/landing-390.png', fullPage: true }); await ctx.close();
  [ctx, p] = await mk({ width: 1440, height: 900 }, 1); await p.goto(B); await p.waitForSelector('.lp'); await p.waitForTimeout(800);
  await p.screenshot({ path: '/tmp/landing-1440.png', fullPage: true }); await ctx.close();
  console.log(`\n${pass} passed, ${fail} failed`);
  await b.close();
})();
