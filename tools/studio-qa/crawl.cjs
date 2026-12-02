const { chromium } = require('playwright');
const { page, log, srv, pool } = require('./qa.cjs');
const routes = { coach: ['studio/coach/dash', 'studio/coach/today', 'studio/coach/calendar', 'studio/coach/players', 'studio/coach/money', 'studio/coach/settings', 'studio/coach/messages'],
  parent2: ['studio/family/home', 'studio/family/calendar', 'studio/family/card', 'studio/family/profile', 'studio/family/messages'] };
(async () => {
  const b = await chromium.launch();
  const results = [];
  for (const [who, list] of Object.entries(routes)) {
    const p = await page(b, who);
    for (const r of list) {
      await p.goto('http://localhost:4201/#' + r); await p.waitForTimeout(1500);
      const sel = '.st-body button:visible, .st-body a[href]:visible, .st-body [role=tab]:visible, .st-top button:visible';
      const n = await p.locator(sel).count();
      for (let i = 0; i < n; i++) {
        await p.goto('about:blank'); await p.goto('http://localhost:4201/#' + r); await p.waitForTimeout(1300);
        const el = p.locator(sel).nth(i);
        if (!(await el.count())) continue;
        const label = ((await el.innerText().catch(() => '')) || (await el.getAttribute('aria-label')) || '').replace(/\s+/g, ' ').trim().slice(0, 40);
        const href = await el.getAttribute('href');
        if (href && /^https?:|^tel:|^mailto:/.test(href)) { results.push([who, r, label, 'external ' + href.slice(0, 50)]); continue; }
        const before = log.length;
        const disabled = await el.isDisabled().catch(() => false);
        if (disabled) { results.push([who, r, label, 'disabled']); continue; }
        await el.click({ timeout: 2000 }).catch((e) => log.push({ who, kind: 'click', msg: label + ': ' + e.message.split('\n').filter((l) => /intercept|not visible|detached|disabled/.test(l)).join(' ').slice(0, 160), at: r }));
        await p.waitForTimeout(700);
        const errs = log.slice(before);
        results.push([who, r, label, errs.length ? 'ERR ' + errs.map((e) => e.kind + ' ' + (e.url || e.msg) + ' ' + (e.body || '')).join(' || ').slice(0, 300) : 'ok → ' + p.url().split('#')[1]]);
      }
    }
  }
  for (const x of results) console.log(x.join(' | '));
  await b.close(); srv.close(); pool.end();
})();
