// Screenshots of menus, sheets and empty states (the audit crawl covers whole screens).
const { chromium } = require('playwright');
const { page, srv, pool } = require('./qa.cjs');
const OUT = process.env.QA_AUDIT || '/var/tmp/audit';
const go = async (p, h) => { await p.goto('about:blank'); await p.goto('http://localhost:4201/#' + h); await p.waitForTimeout(1600); };
(async () => {
  const b = await chromium.launch();
  for (const w of [390, 1280]) {
    const c = await page(b, 'coach', w);
    await go(c, 'studio/coach/dash'); await c.locator('.st-av').first().click(); await c.waitForTimeout(400); await c.screenshot({ path: `${OUT}/pop-${w}-coach-menu.png` });
    await go(c, 'studio/coach/dash'); await c.getByRole('button', { name: /התראות/ }).first().click().catch(() => undefined); await c.waitForTimeout(600); await c.screenshot({ path: `${OUT}/pop-${w}-coach-bell.png` });
    await go(c, 'studio/coach/players'); await c.getByRole('button', { name: 'הוספת שחקן' }).click(); await c.waitForTimeout(500); await c.screenshot({ path: `${OUT}/pop-${w}-coach-add.png` });
    await go(c, 'studio/coach/library'); await c.screenshot({ path: `${OUT}/pop-${w}-coach-library.png` });
    await go(c, 'studio/me'); await c.screenshot({ path: `${OUT}/pop-${w}-coach-me.png`, fullPage: true });
    await c.context().close();
    const f = await page(b, 'parent2', w);
    await go(f, 'studio/family/home'); await f.locator('.st-av').first().click(); await f.waitForTimeout(400); await f.screenshot({ path: `${OUT}/pop-${w}-family-menu.png` });
    await f.context().close();
    const n = await page(b, 'newbie', w);
    await go(n, 'studio/family/messages'); await n.screenshot({ path: `${OUT}/pop-${w}-newbie-empty.png` });
    await n.context().close();
  }
  await b.close(); srv.close(); pool.end();
})();
