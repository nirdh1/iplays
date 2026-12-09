// screenshots of club / admin screens (visual check only)
const { chromium } = require('playwright');
const { page, srv, pool } = require('./qa.cjs');
(async () => {
  const ADMIN = 'a0000000-0000-4000-8000-0000000000a2';
  await pool.query(`insert into platform_admins (user_id) values ($1) on conflict do nothing`, [ADMIN]);
  const [c] = (await pool.query(`insert into clubs (name, city, kind, status, source, created_by) values ('הפועל בדיקה', 'רמת גן', 'club', 'verified', 'manual', $1) returning id`, [ADMIN])).rows;
  await pool.query(`insert into club_staff (club_id, user_id, role) values ($1, $2, 'owner') on conflict do nothing`, [c.id, ADMIN]);
  await pool.query(`insert into clubs (name, city, kind, status, source) values ('מכבי ממתין', 'חולון', 'club', 'pending_verification', 'manual')`);
  const b = await chromium.launch();
  const a = await page(b, 'parent2', 390);
  for (const [h, n] of [['club/' + c.id, 'club'], ['club/search', 'club-search'], ['clubrequests', 'requests'], ['admin', 'admin'], ['adminfeedback', 'adminfeedback']]) {
    await a.goto('about:blank'); await a.goto('http://localhost:4201/#' + h); await a.waitForTimeout(2200);
    const later = a.getByRole('button', { name: /^לא עכשיו/ }); if (await later.count()) await later.first().click().catch(() => {});
    await a.screenshot({ path: `/tmp/shots/${process.env.TAG}-${n}.png`, fullPage: true });
  }
  await b.close(); srv.close(); pool.end();
})();
