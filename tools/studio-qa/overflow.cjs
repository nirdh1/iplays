const { chromium } = require('playwright');
const { page, log, srv, pool } = require('./qa.cjs');
(async () => {
  const b = await chromium.launch(); const out = [];
  for (const w of [360, 1440]) for (const [who, list] of Object.entries({ coach: ['dash', 'today', 'calendar', 'players', 'money', 'settings', 'messages', 'share'], parent1: ['home', 'calendar', 'card', 'profile', 'messages'] })) {
    const p = await page(b, who, w);
    for (const r of list) {
      await p.goto('about:blank'); await p.goto(`http://localhost:4201/#studio/${who === 'coach' ? 'coach' : 'family'}/${r}`); await p.waitForTimeout(1300);
      const o = await p.evaluate(() => ({ sw: document.documentElement.scrollWidth, w: innerWidth, wide: [...document.querySelectorAll('body *')].filter((e) => e.getBoundingClientRect().right > innerWidth + 1 && getComputedStyle(e).position !== 'fixed').slice(0, 3).map((e) => e.tagName + '.' + e.className.toString().slice(0, 30) + ':' + (e.textContent || '').trim().slice(0, 20)) }));
      if (o.sw > o.w) out.push(`${w} ${who} ${r} scrollWidth ${o.sw} > ${o.w} ${JSON.stringify(o.wide)}`);
    }
  }
  console.log(out.join('\n') || 'no horizontal overflow'); console.log(JSON.stringify(log.filter((e) => e.kind !== 'api')));
  await b.close(); srv.close(); pool.end();
})();
