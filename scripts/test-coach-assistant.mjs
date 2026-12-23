// Unit tests for the coach assistant's prompt/context/answer mapping (no network, no model).
// Run: node scripts/test-coach-assistant.mjs
import assert from 'node:assert/strict';
import { buildContext, mapAnswer, israelParts, venueName, SCHEMA } from '../supabase/functions/coach-assistant/prompt.ts';

const now = new Date('2026-12-18T12:00:00Z'); // Friday 14:00 in Israel
const business = { id: 'b', name: 'דני · אימונים', sport: 'football', default_venue: 'מגרש הדר יוסף https://waze.com/ul/abc', default_minutes: 60, default_price: null };
const groups = [{ id: 'G-1', name: 'חלוצים' }];
const roster = [{ player_id: 'P-1', first_name: 'דני', last_name: 'כהן', birth_year: 2014 }, { player_id: 'P-2', first_name: 'רון', last_name: 'לוי', birth_year: null }];
const sessions = [
  { id: 'S-old', title: 'קבוצה קטנה', starts_at: '2026-12-01T15:00:00Z', ends_at: '2026-12-01T16:00:00Z', venue: 'בית ספר מיכה https://waze.com/ul/m', capacity: 6, status: 'scheduled', group_id: null, price: null, series_id: null },
  { id: 'S-old2', title: 'קבוצה קטנה', starts_at: '2026-12-08T15:00:00Z', ends_at: '2026-12-08T16:00:00Z', venue: 'בית ספר מיכה https://waze.com/ul/m', capacity: 6, status: 'scheduled', group_id: null, price: null, series_id: null },
  { id: 'S-next', title: 'חלוצים', starts_at: '2026-12-21T15:00:00Z', ends_at: '2026-12-21T16:30:00Z', venue: 'מגרש הדר יוסף https://waze.com/ul/abc', capacity: 8, status: 'scheduled', group_id: 'G-1', price: null, series_id: null },
  { id: 'S-cancelled', title: 'x', starts_at: '2026-12-22T15:00:00Z', ends_at: '2026-12-22T16:00:00Z', venue: 'y', capacity: 8, status: 'cancelled', group_id: null, price: null, series_id: null },
];

assert.deepEqual(israelParts(now), { date: '2026-12-18', time: '14:00', dow: 5 });
assert.equal(venueName('בית ספר מיכה https://waze.com/ul/m'), 'בית ספר מיכה');

const { text, refs } = buildContext({ now, business, groups, roster, sessions });
assert.match(text, /TODAY: 2026-12-18 \(יום שישי\)/);
assert.match(text, /שני=2026-12-21/);
assert.match(text, /v1: מגרש הדר יוסף \(default\)/);
assert.match(text, /v2: בית ספר מיכה/);
assert.ok(!text.includes('waze.com'), 'links stay out of the prompt');
assert.ok(!text.includes('P-1') && !text.includes('G-1') && !text.includes('S-next'), 'real ids stay out of the prompt');
assert.match(text, /"קבוצה קטנה" \(capacity 6, 60 min\)/);
assert.match(text, /s1: חלוצים · יום שני 2026-12-21 17:00/);
assert.ok(!text.includes('S-cancelled') && !/s2:/.test(text), 'past and cancelled sessions are not offered');
assert.equal(refs.venues.get('v2'), 'בית ספר מיכה https://waze.com/ul/m');

const empty = { session_ref: null, title: null, date: null, time: null, minutes: null, venue_ref: null, venue_text: null, capacity: null, price: null, weeks: null, group_ref: null, player_refs: [], note: null, audience: null, target_ref: null, body: null, reason: null };
// the user's example: "קבע לי אימון ליום שני בשעה 15:30 במיכה ושלח על זה התראה לכל המתאמנים שלי"
const m = mapAnswer({
  reply: 'אקבע אימון ביום שני 21.12 ב-15:30 בבית ספר מיכה. כל המתאמנים יקבלו התראה אוטומטית.', question: null,
  actions: [
    { ...empty, kind: 'create_session', title: 'קבוצה קטנה', date: '2026-12-21', time: '15:30', minutes: 60, venue_ref: 'v2', capacity: 6, weeks: 1 },
    { ...empty, kind: 'send_message', audience: 'session', target_ref: 'new', body: 'נתראה באימון!' },
    { ...empty, kind: 'cancel_session', session_ref: 's9' },          // unknown session: dropped
    { ...empty, kind: 'send_message', audience: 'group', target_ref: 'g7', body: 'x' }, // unknown group: dropped
    { ...empty, kind: 'delete_everything' },                           // unknown kind: dropped
    { ...empty, kind: 'update_session', session_ref: 's1', time: '25:00', venue_text: 'אולם ספורט' },
    { ...empty, kind: 'create_session', title: 'אימון אישי - דני', date: '21/12', time: '16:00', capacity: 1, player_refs: ['p1', 'p99'], group_ref: 'g1' },
  ],
}, refs);
assert.equal(m.proposals.length, 4);
const [c, msg, up, personal] = m.proposals;
assert.equal(c.kind, 'create_session');
assert.equal(c.venue, 'בית ספר מיכה https://waze.com/ul/m', 'known place keeps its Waze link');
assert.deepEqual([c.date, c.time, c.minutes, c.capacity, c.weeks], ['2026-12-21', '15:30', 60, 6, 1]);
assert.equal(msg.target_new, true);
assert.equal(up.session_id, 'S-next');
assert.equal(up.time, null, 'bad time dropped');
assert.equal(up.venue, 'אולם ספורט');
assert.equal(personal.date, null, 'non-ISO date dropped');
assert.deepEqual(personal.player_ids, ['P-1']);
assert.equal(personal.group_id, 'G-1');

// schema: strict-ready (every property required, no extra properties)
const item = SCHEMA.properties.actions.items;
assert.deepEqual([...item.required].sort(), Object.keys(item.properties).sort());
assert.equal(item.additionalProperties, false);
// no union/nullable types (the API caps how many a schema may have; the first live call hit that cap)
assert.ok(!JSON.stringify(SCHEMA).includes('anyOf') && !JSON.stringify(SCHEMA).includes('"null"'), 'schema has no unions');

// "not set" as the schema sends it: "" / 0 / -1 / "none"
const unset = { session_ref: '', title: '', date: '', time: '', minutes: 0, venue_ref: '', venue_text: '', capacity: 0, price: -1, weeks: 0, group_ref: '', player_refs: [], note: '', audience: 'none', target_ref: '', body: '', reason: '' };
const u = mapAnswer({ reply: 'x', question: '', actions: [
  { ...unset, kind: 'create_session', title: 'קבוצה', date: '2026-12-21', time: '15:30', venue_ref: 'v2' },
  { ...unset, kind: 'send_message', audience: 'all', body: 'שלום' },
  { ...unset, kind: 'send_message', body: 'no audience' },
  { ...unset, kind: 'cancel_session', session_ref: 's1' },
] }, refs);
assert.equal(u.question, null);
assert.equal(u.proposals.length, 3);
assert.deepEqual([u.proposals[0].minutes, u.proposals[0].capacity, u.proposals[0].price, u.proposals[0].weeks, u.proposals[0].note, u.proposals[0].group_id],
  [null, null, null, null, null, null]);
assert.equal(u.proposals[1].audience, 'all');
assert.equal(u.proposals[2].kind, 'cancel_session');
assert.equal(u.proposals[2].reason, '');
console.log('coach assistant: all tests passed');
