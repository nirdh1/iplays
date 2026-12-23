// The coach's assistant (user 2026-12-18): a free-text command becomes an editable proposal; nothing is
// written until "אישור וביצוע", then the regular calls run (same permissions, same automatic notifications).
// The Edge Function is stood in for here: the real context builder and answer mapping
// (supabase/functions/coach-assistant/prompt.ts) run on this database, and only the model's JSON is canned.
// Build the app with VITE_COACH_ASSISTANT=1.
const { chromium } = require('playwright');
const { page, srv, pool } = require('./qa.cjs');
const q = (s, a) => pool.query(s, a).then((r) => r.rows);
const shots = process.env.QA_SHOTS || '';
let fails = 0;
const step = async (n, fn) => { try { await fn(); console.log('PASS', n); } catch (e) { fails++; console.log('FAIL', n, '-', e.message.split('\n')[0]); } };
const expect = (c, m) => { if (!c) throw new Error(m); };
const BIZ = 'b0000000-0000-4000-8000-000000000001';
const PAST = 'c0000000-0000-4000-8000-0000000000a9';
// "not set" as the model sends it (no nulls in the schema)
const empty = { session_ref: '', title: '', date: '', time: '', minutes: 0, venue_ref: '', venue_text: '', capacity: 0, price: -1, weeks: 0, group_ref: '', player_refs: [], note: '', audience: 'none', target_ref: '', body: '', reason: '' };

(async () => {
  const P = await import('../../supabase/functions/coach-assistant/prompt.ts');
  await q(`insert into coaching_sessions (id,business_id,title,starts_at,ends_at,venue,capacity) values ($1,$2,'קבוצה קטנה', now() - interval '6 days', now() - interval '6 days' + interval '75 minutes','בית ספר מיכה https://waze.com/ul/micha',6)
    on conflict (id) do nothing`, [PAST, BIZ]);
  let mode = 'ok';
  let calls = 0;
  // stand-in for the Edge Function: real context + mapping, canned model JSON
  const fn = async (route) => {
    calls++;
    if (mode === 'limit') return route.fulfill({ status: 429, contentType: 'application/json', body: JSON.stringify({ error: 'daily_limit' }) });
    const body = JSON.parse(route.request().postData());
    const [biz] = await q(`select id,name,sport,default_venue,default_minutes,default_price from coaching_businesses where id = $1`, [body.business_id]);
    const groups = await q(`select id,name from coaching_groups where business_id = $1 order by name`, [BIZ]);
    const roster = await q(`select l.player_id, p.first_name, p.last_name, p.birth_year from coaching_player_links l join players p on p.id = l.player_id where l.business_id = $1 and l.status = 'active'`, [BIZ]);
    const sessions = (await q(`select id,title,starts_at,ends_at,venue,capacity,status,group_id,price,series_id from coaching_sessions where business_id = $1`, [BIZ]))
      .map((s) => ({ ...s, starts_at: s.starts_at.toISOString(), ends_at: s.ends_at.toISOString(), price: s.price == null ? null : Number(s.price) }));
    const ctx = P.buildContext({ now: new Date(), business: biz, groups, roster, sessions });
    const ref = (re) => (ctx.text.match(re) || [])[1] ?? null;
    let raw;
    if (/מיכה/.test(body.text)) {
      raw = {
        reply: 'אקבע אימון ביום שני ב-15:30 בבית ספר מיכה. כל המתאמנים יקבלו התראה אוטומטית.', question: '',
        actions: [{ ...empty, kind: 'create_session', title: 'קבוצה קטנה', date: ref(/שני=(\d{4}-\d{2}-\d{2})/), time: '15:30', minutes: 75,
          venue_ref: ref(/(v\d+): בית ספר מיכה/), capacity: 6, weeks: 1 }],
      };
    } else {
      raw = {
        reply: 'אבטל את אימון הטכניקה ואשלח הודעה לכולם.', question: '',
        actions: [
          { ...empty, kind: 'cancel_session', session_ref: ref(/(s\d+): טכניקה/), reason: 'גשם' },
          { ...empty, kind: 'send_message', audience: 'all', body: 'האימון בוטל בגלל גשם' },
        ],
      };
    }
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ...P.mapAnswer(raw, ctx.refs), left: 39 }) });
  };

  const b = await chromium.launch();
  const o = await page(b, 'coach', 390);
  await o.route('http://stg.local/functions/v1/coach-assistant', fn);
  const openSheet = async () => {
    await o.goto('about:blank'); await o.goto('http://localhost:4201/#studio/coach'); await o.waitForTimeout(2200);
    await o.getByRole('button', { name: /עוזר/ }).click(); await o.waitForTimeout(500);
    return o.getByRole('dialog');
  };
  const before = (await q(`select count(*)::int n from coaching_sessions where business_id = $1`, [BIZ]))[0].n;

  await step("the user's example becomes a filled card, and nothing is saved before confirming", async () => {
    const d = await openSheet();
    await d.getByRole('textbox').fill('קבע לי אימון ליום שני בשעה 15:30 במיכה ושלח על זה התראה לכל המתאמנים שלי');
    await d.getByRole('button', { name: 'שליחה' }).click(); await o.waitForTimeout(1500);
    const t = await d.innerText();
    expect(t.includes('כל המתאמנים יקבלו התראה'), 'no reply / auto notice: ' + t.slice(0, 300));
    expect(await d.getByLabel('שם האימון').inputValue() === 'קבוצה קטנה', 'title');
    expect(await d.getByLabel('שעה').inputValue() === '15:30', 'time');
    expect(await d.getByLabel('מקום').inputValue() === 'בית ספר מיכה', 'venue: ' + await d.getByLabel('מקום').inputValue());
    expect(/^\d{4}-\d{2}-\d{2}$/.test(await d.getByLabel('תאריך').inputValue()), 'date');
    expect(await d.getByLabel('מקומות').inputValue() === '6', 'capacity');
    expect((await q(`select count(*)::int n from coaching_sessions where business_id = $1`, [BIZ]))[0].n === before, 'saved before confirm');
    if (shots) await o.screenshot({ path: `${shots}/assistant-proposal.png` });
  });

  await step('confirming creates the session on Monday 15:30 with the Waze link, and families are told', async () => {
    const d = o.getByRole('dialog');
    await d.getByRole('button', { name: 'אישור וביצוע' }).click(); await o.waitForTimeout(2000);
    expect((await d.innerText()).includes('נקבע: קבוצה קטנה'), 'no result: ' + (await d.innerText()).slice(0, 200));
    const [s] = await q(`select id, venue, capacity, extract(dow from starts_at at time zone 'Asia/Jerusalem')::int dow,
      to_char(starts_at at time zone 'Asia/Jerusalem','HH24:MI') hm, (extract(epoch from ends_at - starts_at)/60)::int mins
      from coaching_sessions where business_id = $1 and title = 'קבוצה קטנה' and starts_at > now() order by created_at desc limit 1`, [BIZ]);
    expect(s && s.dow === 1 && s.hm === '15:30' && s.mins === 75 && s.capacity === 6, 'session: ' + JSON.stringify(s));
    expect(s.venue === 'בית ספר מיכה https://waze.com/ul/micha', 'venue kept link: ' + s.venue);
    const n = (await q(`select count(distinct user_id)::int n from notification_outbox where ref_id = $1 and title like 'אימון חדש%'`, [s.id]))[0].n;
    expect(n === 2, 'families notified: ' + n);
    if (shots) await o.screenshot({ path: `${shots}/assistant-done.png` });
  });

  await step('cancel + message: the coach can switch the message off; only the cancel runs', async () => {
    const msgs = (await q(`select count(*)::int n from coaching_messages where business_id = $1`, [BIZ]))[0].n;
    const d = await openSheet();
    await d.getByRole('textbox').fill('תבטל את אימון הטכניקה בגלל גשם ותודיע לכולם');
    await d.getByRole('button', { name: 'שליחה' }).click(); await o.waitForTimeout(1500);
    expect(await d.getByLabel('סיבה (תישלח לנרשמים)').inputValue() === 'גשם', 'reason');
    await d.getByRole('checkbox').nth(1).uncheck();
    await d.getByRole('button', { name: 'אישור וביצוע' }).click(); await o.waitForTimeout(2000);
    const [s] = await q(`select status from coaching_sessions where id = 'c0000000-0000-4000-8000-000000000002'`);
    expect(s.status === 'cancelled', 'not cancelled');
    expect((await q(`select count(*)::int n from coaching_messages where business_id = $1`, [BIZ]))[0].n === msgs, 'message sent though switched off');
  });

  await step('the daily limit shows a clear line', async () => {
    mode = 'limit';
    const d = await openSheet();
    await d.getByRole('textbox').fill('קבע אימון מחר');
    await d.getByRole('button', { name: 'שליחה' }).click(); await o.waitForTimeout(1200);
    expect((await d.innerText()).includes('הגעת למכסת הפקודות להיום'), 'no limit line');
  });
  expect(calls >= 3, 'function not called');
  await b.close(); srv.close(); await pool.end();
  console.log(fails ? `${fails} FAILED` : 'ALL ASSISTANT FLOWS PASSED');
  process.exit(fails ? 1 : 0);
})();
