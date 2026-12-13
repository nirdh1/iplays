// No dead ends for a new account (user 2026-12-13: a new coach was stuck on "add a player" with no menu).
// The first-step screens (family "player profile", coach business setup) have a menu and a back arrow
// that leads to the role choice, and the bare address follows what the account has, not an old choice
// remembered on the device (the remembered workspace is kept per account).
const { chromium } = require('playwright');
const { page, log, srv, pool, USERS } = require('./qa.cjs');
let fails = 0;
const step = async (name, fn) => { try { await fn(); console.log('PASS', name); } catch (e) { fails++; console.log('FAIL', name, '-', e.message.split('\n')[0]); } };
const expect = (c, m) => { if (!c) throw new Error(m); };
const go = async (p, h) => { await p.goto('about:blank'); await p.goto('http://localhost:4201/' + (h ? '#' + h : '')); await p.waitForTimeout(2500); };
(async () => {
  const b = await chromium.launch();
  const n = await page(b, 'newbie', 390);
  await step("another account's remembered workspace (old shared key) is not used", async () => {
    await go(n, 'studio/start');
    await n.evaluate(() => localStorage.setItem('iplays.studio.workspace', 'family'));
    await go(n, 'studio');
    expect(/#studio$/.test(n.url()), 'redirected to ' + n.url());
    expect((await n.locator('body').innerText()).includes('אני מאמן, בוא נתחיל'), 'no welcome');
  });
  await step('family first screen: menu, coach link, back goes to the role choice', async () => {
    await go(n, 'studio/family');
    await n.getByRole('button', { name: 'תפריט' }).click(); await n.waitForTimeout(1200);
    const m = await n.getByRole('dialog').innerText();
    expect(m.includes('יציאה') && m.includes('אני גם מאמן'), 'menu: ' + m);
    await n.getByRole('button', { name: 'סגירה' }).last().click();
    await n.getByRole('link', { name: 'חזרה' }).click(); await n.waitForTimeout(1500);
    expect(n.url().endsWith('#studio/start'), 'back to ' + n.url());
    await go(n, 'studio/family');
    await n.getByRole('link', { name: /אני מאמן, לא הורה/ }).click(); await n.waitForTimeout(2000);
    expect(n.url().includes('#studio/coach'), 'coach link to ' + n.url());
  });
  await step('coach setup: menu with sign-out, back goes to the role choice', async () => {
    await go(n, 'studio/coach');
    expect((await n.locator('body').innerText()).includes('בוא נקים את העסק שלך'), 'not the setup');
    await n.getByRole('button', { name: 'תפריט' }).click(); await n.waitForTimeout(1200);
    const m = await n.getByRole('dialog').innerText();
    expect(m.includes('יציאה') && !m.includes('הגדרות העסק'), 'menu: ' + m);
    await n.getByRole('button', { name: 'סגירה' }).last().click();
    await n.getByRole('link', { name: 'חזרה' }).click(); await n.waitForTimeout(1500);
    expect(n.url().endsWith('#studio/start'), 'back to ' + n.url());
  });
  const c = await page(b, 'coach', 390);
  await step('a coach with a business and no children lands in the coach area even if "family" was remembered', async () => {
    await go(c, 'studio/start');
    await c.evaluate((u) => localStorage.setItem('iplays.studio.workspace:' + u, 'family'), USERS.coach);
    await go(c, 'studio');
    expect(c.url().includes('#studio/coach'), 'landed on ' + c.url());
  });
  console.log(fails ? `${fails} FAILED` : 'ALL PASS', JSON.stringify(log.filter((l) => l.kind !== 'api')));
  await b.close(); srv.close(); await pool.end();
  process.exit(fails ? 1 : 0);
})();
