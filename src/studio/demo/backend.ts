/* eslint-disable */ // i18n-ignore-file (demo data)
// @ts-nocheck
/**
 * Studio demo backend: invented data only, served from memory. The demo client
 * points at a host that does not exist (demo.iplays.invalid) and uses this fetch,
 * so nothing is read from or written to the real database. Changes made in the
 * demo live until the page is reloaded.
 */
/** coach: the coach's studio; player: a player's own profile; parent: a parent with two children. */
export type DemoMode = 'coach' | 'player' | 'parent';
export const DEMO_URL = 'https://demo.iplays.invalid';
export const DEMO_STORAGE_KEY = 'sb-demo-auth-token';

export function demoBackend(mode: DemoMode) {
  var uid = mode === 'player' ? '00000000-0000-4000-8000-0000000000a1' : mode === 'parent' ? '00000000-0000-4000-8000-0000000000b1' : '00000000-0000-4000-8000-0000000000c1';
  function b64(o) { return btoa(unescape(encodeURIComponent(JSON.stringify(o)))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); }
  var jwt = b64({ alg: 'HS256' }) + '.' + b64({ sub: uid, exp: 4102444800, role: 'authenticated' }) + '.sig';
  var user = { id: uid, email: 'demo@iplays.example', aud: 'authenticated', role: 'authenticated', app_metadata: {}, user_metadata: {}, created_at: new Date().toISOString() };
  var session = { access_token: jwt, refresh_token: 'demo', expires_at: 4102444800, expires_in: 3600, token_type: 'bearer', user: user };

  var seed = 7;
  function rnd() { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; }
  function pick(a) { return a[Math.floor(rnd() * a.length)]; }
  function D(n, h) { var d = new Date(); d.setHours(0, 0, 0, 0); return new Date(d.getTime() + n * 864e5 + (h || 0) * 36e5).toISOString(); }
  function day(n) { return D(n).slice(0, 10); }

  var first = ['אורי','נועם','איתי','יונתן','עידו','גיא','רועי','אלון','דניאל','עומר','יואב','אריאל','תומר','איתמר','נדב','עמית','אביב','ליאור','שחר','אגם','בן','יהלי','אלמוג','רון','מאיה','נועה','תמר','שירה','עדי','יעל'];
  var last = ['לוי','כהן','מזרחי','פרץ','ביטון','אברהם','פרידמן','שמש','דהן','אזולאי','ברק','כץ','מור','גבאי','חדד','אוחיון','עמר','סויסה','רוזן','שפירא','בן דוד','גולן','אשכנזי','טל','נחום','רבינוביץ','זילברמן','אלמוג','קורן','וקנין'];
  var pos = ['שוער','בלם','בלם','מגן ימני','מגן שמאלי','קשר אחורי','קשר מרכזי','קשר מרכזי','קשר התקפי','כנף ימין','כנף שמאל','חלוץ','חלוץ',''];
  var teams = ['ילדים ב׳ הפועל רמת גן','ילדים ב׳ מכבי פ״ת','ילדים א׳ בני יהודה','ילדים ב׳ הפועל ת״א','ילדים א׳ מכבי הרצליה'];
  var feet = ['right','right','right','left','left','both',null];
  var players = [];
  for (var i = 0; i < 30; i++) {
    players.push({ player_id: 'p' + (i + 1), first_name: first[i], last_name: last[i], shirt_number: i < 26 ? [1,4,5,2,3,6,8,10,7,11,9,14,16,12,13,15,17,18,19,20,21,22,23,24,25,27][i] : null,
      position: i === 0 || i === 17 ? 'שוער' : pos[Math.floor(rnd() * pos.length)], birth_year: 2013 + Math.floor(rnd() * 3),
      foot: feet[Math.floor(rnd() * feet.length)], team: teams[Math.floor(rnd() * teams.length)] });
  }
  var biz = { pay_bit_phone: '050-0000000', pay_paybox_url: 'https://payboxapp.page.link/demo', pay_cash: true, remind_hours: 24, cancel_hours: 24, late_cancel_charge: true, self_booking: true, id: 'b1', name: 'דני כהן · אימוני כדורגל', sport: 'football', phone: '050-0000000', bio: 'מאמן כדורגל, 10 שנות ניסיון עם ילדים', default_price: 150, default_venue: 'מגרש הדר יוסף', default_minutes: 60 };
  var details = { p1: { contact_name: 'מיכל לוי', contact_phone: '050-0000001', price: 140, notes: 'רגל שמאל חלשה, לעבוד על קבלה בסיבוב' } };
  var sessions = [], bookings = [];
  function S(id, d, h, title, cap, venue) { var s = { id: id, title: title, starts_at: D(d, h), ends_at: D(d, h + 1), venue: venue || 'מגרש הדר יוסף', capacity: cap, status: 'scheduled', group_id: null, price: cap === 1 ? 250 : 120, note: id === 's2' ? 'להגיע עם נעלי קטרגל ובקבוק מים' : '' }; sessions.push(s); return s; }
  // last 10 weeks: two group sessions a week + private ones; growth over time
  for (var w = 10; w >= 1; w--) {
    var size = Math.min(14, 6 + Math.round((10 - w) * 0.8));
    [[-7 * w + 1, 17, 'קבוצת חלוצים'], [-7 * w + 4, 17, 'טכניקה וכדרור']].forEach(function (x, k) {
      var s = S('h' + w + k, x[0], x[1], x[2], 14);
      var pool = players.slice(0, 18 + Math.round((10 - w) * 1.2));
      for (var j = 0; j < size; j++) {
        var p = pool[Math.floor(rnd() * pool.length)];
        if (bookings.some(function (b) { return b.session_id === s.id && b.player_id === p.player_id; })) continue;
        bookings.push({ session_id: s.id, player_id: p.player_id, status: 'booked', attendance: rnd() < 0.88 ? 'present' : (rnd() < 0.5 ? 'late' : 'absent'), cancelled_at: null, booked_at: D(x[0] - 3) });
      }
    });
    var pp = players[Math.floor(rnd() * 30)];
    var ps = S('pv' + w, -7 * w + 2, 16, 'אימון אישי · ' + pp.first_name, 1, 'פארק הירקון');
    bookings.push({ session_id: ps.id, player_id: pp.player_id, status: 'booked', attendance: 'present', cancelled_at: null, booked_at: D(-7 * w - 2) });
  }
  var hr = new Date().getHours();
  var today = S('s1', 0, Math.min(hr + 2, 21), 'קבוצת חלוצים', 14);
  var up = [today, S('s2', 2, 17, 'טכניקה וכדרור', 14), S('s3', 3, 16, 'אימון אישי · מאיה', 1, 'פארק הירקון https://waze.com/ul?q=%D7%A4%D7%90%D7%A8%D7%A7%20%D7%94%D7%99%D7%A8%D7%A7%D7%95%D7%9F&navigate=yes'), S('s4', 5, 10, 'סדנת בעיטות', 16), S('s5', 7, 17, 'קבוצת חלוצים', 14)];
  [12, 9, 1, 13, 4].forEach(function (n, k) {
    var sh = players.slice().sort(function () { return rnd() - 0.5; });
    if (k === 2) sh = [players[26]];
    for (var j = 0; j < n; j++) bookings.push({ session_id: up[k].id, player_id: sh[j].player_id, status: 'booked', attendance: 'pending', cancelled_at: null, booked_at: D(-1 - (j % 3)) });
  });
  // a fixed weekly private session for p1 (Tuesdays 16:00)
  var tue = (2 - new Date().getDay() + 7) % 7;
  var fixedIds = [];
  for (var fw = -3; fw <= 6; fw++) {
    var fs = S('fx' + (fw + 3), tue + 7 * fw, 16, 'אימון אישי קבוע · ' + players[0].first_name, 1, 'פארק הירקון');
    fs.series_id = 'sr1'; fs.price = 250; fixedIds.push(fs.id);
    bookings.push({ session_id: fs.id, player_id: 'p1', status: 'booked', attendance: fw < 0 ? 'present' : 'pending', cancelled_at: null, booked_at: D(-30) });
  }
  [up[1], up[4]].forEach(function (x) { x.series_id = 'sr2'; });
  up = up.concat(sessions.filter(function (x) { return x.series_id === 'sr1' && x.starts_at > new Date().toISOString(); }));
  // ride requests for coaching sessions (the demo user is p1's family)
  ['p1', 'p2', 'p5'].forEach(function (pid) { if (!bookings.some(function (b) { return b.session_id === up[1].id && b.player_id === pid; })) bookings.push({ session_id: up[1].id, player_id: pid, status: 'booked', attendance: 'pending', cancelled_at: null, booked_at: D(-1) }); });
  var rideNeeds = [
    { id: 'rn1', session_id: up[1].id, player_id: 'p2', first_name: players[1].first_name, direction: 'both', area: 'רמת החייל', note: 'יוצאים ב-16:30', mine: false, taken: false, taken_by_me: false, driver_name: null, driver_phone: null, address: null, asker_phone: null, _address: 'הברזל 3', _phone: '050-0000002' },
    { id: 'rn2', session_id: up[1].id, player_id: 'p5', first_name: players[4].first_name, direction: 'from', area: 'נווה אביבים', note: '', mine: false, taken: true, taken_by_me: false, driver_name: 'מיכל ברק', driver_phone: null, address: null, asker_phone: null },
  ];
  var ledger = [];
  for (var m = 0; m < 6; m++) {
    var b = -30 * m;
    ledger.push({ id: 'li' + m, business_id: 'b1', kind: 'income', category: 'lesson', amount: 5200 - m * 450, occurred_on: day(b - 3), note: '', player_id: null },
      { id: 'lp' + m, business_id: 'b1', kind: 'income', category: 'package', amount: 1800, occurred_on: day(b - 10), note: 'כרטיסייה', player_id: 'p' + (m + 1), method: m % 2 ? 'cash' : 'bit' },
      { id: 'lv' + m, business_id: 'b1', kind: 'expense', category: 'venue', amount: 1400, occurred_on: day(b - 5), note: 'מגרש הדר יוסף', player_id: null },
      { id: 'le' + m, business_id: 'b1', kind: 'expense', category: m % 2 ? 'equipment' : 'coach', amount: m % 2 ? 420 : 900, occurred_on: day(b - 12), note: m % 2 ? 'כדורים וקונוסים' : 'עוזר מאמן', player_id: null });
  }
  // punch cards: invented, kept simple (the real server punches on attendance)
  var cards = [], owed = { p3: 300, p7: 150, p11: 1300, p2: -100, p19: 450 };
  for (var ci = 1; ci <= 14; ci++) {
    cards.push({ id: 'c' + ci, player_id: 'p' + ci, sessions_total: 10, price: ci === 1 ? 1400 : 1300, started_on: day(-40 + ci), expires_on: ci % 4 === 0 ? day(5) : null,
      note: '', closed: false, used: ci === 1 ? 7 : [3, 9, 5, 2, 9, 6, 4, 8, 1, 10, 7, 3, 9][ci - 2], manual: 0 });
  }
  cards.push({ id: 'c0', player_id: 'p1', sessions_total: 10, price: 1400, started_on: day(-110), expires_on: null, note: 'כרטיסייה ראשונה', closed: false, used: 10, manual: 0 });
  function account(pid) {
    var mine = cards.filter(function (c) { return c.player_id === pid; });
    var open = mine.filter(function (c) { return !c.closed && c.used < c.sessions_total; });
    var charged = mine.reduce(function (n, c) { return n + c.price; }, 0) + (pid === 'p7' ? 150 : 0);
    var bal = owed[pid] || 0;
    var exp = open.map(function (c) { return c.expires_on; }).filter(Boolean).sort()[0] || null;
    return { player_id: pid, charged: charged, paid: charged - bal, balance: bal, uncovered: pid === 'p7' ? 1 : 0,
      sessions_left: open.reduce(function (n, c) { return n + c.sessions_total - c.used; }, 0), cards_open: open.length, next_expiry: exp };
  }
  var games = [];
  players.forEach(function (p, k) { if (k % 3 === 0) games.push({ player_id: p.player_id, match_id: 'm' + (k % 4), team_name: p.team, starts_at: D(1 + (k % 6), 10 + (k % 3)), opponent: pick(['מכבי תל אביב', 'הפועל חולון', 'בית״ר ת״א', 'עירוני ר״ג']), home: k % 2 === 0, competition: 'league' }); });
  games.sort(function (a, b) { return a.starts_at < b.starts_at ? -1 : 1; });
  var dev = [];
  [['ספרינט 20 מ׳', 'שנ׳', [3.9, 3.82, 3.74, 3.66]], ['קפיצה לרוחק', 'ס״מ', [160, 166, 171]], ['ג׳אגלינג', 'נגיעות', [18, 26, 41]]].forEach(function (m, k) {
    m[2].forEach(function (v, j) { dev.push({ id: 'd' + k + j, business_id: 'b1', player_id: 'p1', kind: 'measurement', title: m[0], notes: '', measured_value: v, unit: m[1], recorded_at: D(-120 + j * 35), visibility: 'family' }); });
  });
  dev.push({ id: 'g1', business_id: 'b1', player_id: 'p1', kind: 'goal', title: 'ספרינט 20 מ׳ מתחת ל-3.6', notes: '', measured_value: null, unit: null, recorded_at: D(-30), visibility: 'family', achieved_at: null },
    { id: 'g2', business_id: 'b1', player_id: 'p1', kind: 'goal', title: '40 נגיעות רצופות', notes: '', measured_value: null, unit: null, recorded_at: D(-60), visibility: 'family', achieved_at: D(-4) },
    { id: 'f1', business_id: 'b1', player_id: 'p1', kind: 'feedback', title: 'דוח אימון · קבוצת חלוצים', notes: 'קבלה בסיבוב · סיום מול שוער\nעבודה טובה על הסיבוב לצד החלש.', measured_value: null, unit: null, recorded_at: D(-4), visibility: 'family' });
  var tasks = [{ id: 't1', business_id: 'b1', player_id: 'p1', title: 'נגיעות ברגל שמאל', instructions: '', repetitions: '3×20', due_date: day(3), coaching_home_completions: [] }];
  var me = players[0];
  var children = [{ player_id: 'p1', first_name: me.first_name, last_name: me.last_name, birth_year: me.birth_year, shirt_number: me.shirt_number, position: me.position, team_names: [me.team], is_self: mode === 'player' }];
  // the parent demo: a younger sister in a basketball team, so the parent sees switching between children
  var sis = { player_id: 'k2', first_name: 'נועה', last_name: me.last_name, birth_year: 2017, shirt_number: 7, position: 'רכזת', team: 'קטסל בנות מכבי רמת גן', foot: null };
  if (mode === 'parent') children.push({ player_id: sis.player_id, first_name: sis.first_name, last_name: sis.last_name, birth_year: sis.birth_year, shirt_number: sis.shirt_number, position: sis.position, team_names: [sis.team], is_self: false });
  var fam = up.filter(function (s) { return s.id !== 's3'; }).map(function (s) {
    var n = bookings.filter(function (b) { return b.session_id === s.id; }).length;
    return { session_id: s.id, player_id: 'p1', player_name: me.first_name + ' ' + me.last_name, business_name: biz.name, title: s.title, starts_at: s.starts_at, ends_at: s.ends_at, venue: s.venue, capacity: s.capacity, booked: n, is_booked: bookings.some(function (b) { return b.session_id === s.id && b.player_id === 'p1'; }) };
  });
  // one open session is full, to show the waitlist
  var fullOne = fam.filter(function (f) { return !f.is_booked; })[0];
  if (fullOne) fullOne.booked = fullOne.capacity;
  if (mode === 'parent') {
    [S('k2a', 1, 16, 'קליעה וכדרור · בנות', 10, 'אולם ספורט רמת חן'), S('k2b', 4, 16, 'קליעה וכדרור · בנות', 10, 'אולם ספורט רמת חן')].forEach(function (s, k) {
      s.price = 90;
      fam.push({ session_id: s.id, player_id: sis.player_id, player_name: sis.first_name + ' ' + sis.last_name, business_name: 'שירן אבני · כדורסל', title: s.title, starts_at: s.starts_at, ends_at: s.ends_at, venue: s.venue, capacity: s.capacity, booked: 6 + k, is_booked: k === 0 });
      if (k === 0) bookings.push({ session_id: s.id, player_id: sis.player_id, status: 'booked', attendance: 'pending', cancelled_at: null, booked_at: D(-1) });
    });
    fam.sort(function (a, b) { return a.starts_at < b.starts_at ? -1 : 1; });
  }
  var waits = [];
  var avail = [{ id: 'av1', weekday: 0, start_time: '16:00:00', end_time: '19:00:00', slot_minutes: 60, venue: 'פארק הירקון', price: 250 },
    { id: 'av2', weekday: 3, start_time: '15:00:00', end_time: '18:00:00', slot_minutes: 60, venue: 'פארק הירקון', price: 250 }];
  function freeSlots() {
    var out = [];
    for (var dd = 0; dd < 14; dd++) {
      var base = new Date(); base.setHours(0, 0, 0, 0); base = new Date(base.getTime() + dd * 864e5);
      avail.forEach(function (a) {
        if (base.getDay() !== a.weekday) return;
        var h0 = Number(a.start_time.slice(0, 2)), h1 = Number(a.end_time.slice(0, 2));
        for (var h = h0; h + a.slot_minutes / 60 <= h1; h += a.slot_minutes / 60) {
          var st = new Date(base.getTime() + h * 36e5);
          if (st.getTime() < Date.now() + 2 * 36e5) continue;
          if (sessions.some(function (x) { return x.status === 'scheduled' && new Date(x.starts_at) < new Date(st.getTime() + a.slot_minutes * 6e4) && new Date(x.ends_at) > st; })) continue;
          out.push({ business_id: 'b1', business_name: biz.name, starts_at: st.toISOString(), ends_at: new Date(st.getTime() + a.slot_minutes * 6e4).toISOString(), venue: a.venue, price: a.price });
        }
      });
    }
    return out;
  }
  var teamEvents = [{ kind: 'training', id: 'e1', player_id: 'p1', first_name: me.first_name, team_id: 't1', team_name: me.team, title: 'אימון קבוצתי', starts_at: D(1, 17), minutes: 90, venue: 'מגרש רמת חן', canceled: false, absent: false, drivers: 2, free_seats: 3, needs: 1, seated: false, needs_ride: false },
    { kind: 'match', id: 'e2', player_id: 'p1', first_name: me.first_name, team_id: 't1', team_name: me.team, title: 'משחק מול מכבי תל אביב', starts_at: D(4, 10), minutes: 90, venue: 'אצטדיון וינטר', canceled: false, absent: false, drivers: 1, free_seats: 2, needs: 2, seated: false, needs_ride: false }];
  if (mode === 'parent') teamEvents.push(
    { kind: 'training', id: 'e3', player_id: sis.player_id, first_name: sis.first_name, team_id: 't2', team_name: sis.team, title: 'אימון קבוצתי', starts_at: D(2, 16), minutes: 75, venue: 'אולם ספורט רמת חן', canceled: false, absent: false, drivers: 1, free_seats: 2, needs: 0, seated: false, needs_ride: false },
    { kind: 'match', id: 'e4', player_id: sis.player_id, first_name: sis.first_name, team_id: 't2', team_name: sis.team, title: 'משחק מול הפועל גבעתיים', starts_at: D(5, 11), minutes: 60, venue: 'אולם הדר יוסף', canceled: false, absent: false, drivers: 0, free_seats: 0, needs: 1, seated: false, needs_ride: true });

  var msgs = [
    { id: 'm1', kind: 'reminder', audience: 'session', target_id: 's2', target_label: 'טכניקה וכדרור', body: 'תזכורת: טכניקה וכדרור ביום ' + new Date(D(2, 17)).toLocaleDateString('he-IL', { weekday: 'long' }) + ' ב-17:00. להביא מים ונעליים לדשא.', created_at: new Date(Date.now() - 50 * 6e4).toISOString(), players: 11 },
    { id: 'm2', kind: 'message', audience: 'all', target_id: null, target_label: 'כל המתאמנים', body: 'שבוע הבא אין אימון ביום שלישי בגלל החג. נשלים ביום חמישי באותה שעה.', created_at: D(-2, 20), players: 28 },
  ];
  var inboxRows = mode !== 'coach' ? [
    { id: 'i1', kind: 'coaching_reminder', title: 'תזכורת: קבוצת חלוצים', body: me.first_name + ' · היום ב-' + new Date(today.starts_at).toLocaleTimeString('he-IL', { hour: '2-digit', minute: '2-digit' }) + ' · מגרש הדר יוסף', url: '#studio/family/calendar', created_at: new Date(Date.now() - 12 * 6e4).toISOString(), read_at: null },
    { id: 'i2', kind: 'coaching_message', title: 'תזכורת מ' + biz.name, body: msgs[0].body, url: '#studio/family/messages', created_at: msgs[0].created_at, read_at: null },
    { id: 'i3', kind: 'coaching_session_changed', title: 'יש טרמפ', body: 'רונית ברק ייקח את ' + me.first_name, url: '#studio/family/calendar', created_at: D(-1, 19), read_at: D(-1, 20) },
    { id: 'i4', kind: 'coaching_message', title: 'הודעה מ' + biz.name, body: msgs[1].body, url: '#studio/family/messages', created_at: msgs[1].created_at, read_at: D(-1, 8) },
  ] : [
    { id: 'i1', kind: 'coaching_session_changed', title: 'נקבע אימון אישי', body: 'מאיה קבעה אימון ביום ' + new Date(D(3, 16)).toLocaleDateString('he-IL', { weekday: 'long' }) + ' ב-16:00', url: '#studio/coach/calendar', created_at: new Date(Date.now() - 30 * 6e4).toISOString(), read_at: null },
    { id: 'i2', kind: 'coaching_session_changed', title: 'נכנס מרשימת ההמתנה', body: 'אגם קיבל מקום בקבוצת חלוצים', url: '#studio/coach/calendar', created_at: D(-1, 18), read_at: D(-1, 19) },
  ];
  var shareGames = false;
  // training boards: two library exercises, one plan, assigned to today's session
  var exA = { id: 'ex1', scope: 'iplays', owner_id: null, club_id: null, status: 'active', review_status: 'approved', title: 'ריבוע מסירות: מוסר ורץ', description: 'ארבעה שחקנים בפינות, מוסרים ורצים אחרי הכדור.', coaching_points: 'פתיחת גוף לפני הקבלה\nמסירה לרגל הרחוקה', category: 'technique', difficulty: 2, age_from: 8, age_to: 16, players_min: 4, players_max: 8, duration_min: 12, pitch_preset: 'custom', area_w_m: 15, area_l_m: 15, equipment: ['4 קונוסים', 'כדור'], topics: [], video_url: null, copied_from: null, updated_at: D(-10, 9),
    diagram: { v: 1, elements: [{ id: 'c1', type: 'cone', x: 2, y: 2 }, { id: 'c2', type: 'cone', x: 13, y: 2 }, { id: 'c3', type: 'cone', x: 13, y: 13 }, { id: 'c4', type: 'cone', x: 2, y: 13 }, { id: 'p1', type: 'player', x: 2, y: 2, team: 'a' }, { id: 'p2', type: 'player', x: 13, y: 2, team: 'a' }, { id: 'p3', type: 'player', x: 13, y: 13, team: 'a' }, { id: 'b1', type: 'ball', x: 3, y: 3 }], lines: [{ id: 'l1', type: 'pass', pts: [[2, 2], [13, 2]] }, { id: 'l2', type: 'run', pts: [[2, 2], [12, 3]] }] } };
  var exB = Object.assign({}, exA, { id: 'ex2', title: 'בעיטות לשער אחרי כדרור', category: 'finishing', duration_min: 15, coaching_points: 'מבט לשער לפני הבעיטה', pitch_preset: 'third', area_w_m: null, area_l_m: null,
    diagram: { v: 1, elements: [{ id: 'g', type: 'goal', x: 34, y: 34 }, { id: 'p', type: 'player', x: 12, y: 30, team: 'a' }, { id: 'b', type: 'ball', x: 13, y: 31 }], lines: [{ id: 'd', type: 'dribble', pts: [[12, 30], [24, 33]] }, { id: 's', type: 'shot', pts: [[24, 33], [34, 34]] }] } });
  var pick = function (e) { return { id: e.id, title: e.title, category: e.category, pitch_preset: e.pitch_preset, area_w_m: e.area_w_m, area_l_m: e.area_l_m, diagram: e.diagram, coaching_points: e.coaching_points, equipment: e.equipment }; };
  var demoPlan = { id: 'pl1', team_id: 'b1', title: 'מסירה ראשונה וסיומת', goal: 'פתיחת גוף לפני קבלת הכדור', notes: '', status: 'ready', updated_at: D(-2, 9),
    blocks: [{ kind: 'exercise', title: '', goal: '', duration_min: 12, minutes: 12, exercise: pick(exA), stations: [] }, { kind: 'break', title: 'הפסקת שתייה', goal: '', duration_min: 3, minutes: 3, exercise: null, stations: [] }, { kind: 'exercise', title: '', goal: 'רגל חלשה', duration_min: 15, minutes: 15, exercise: pick(exB), stations: [] }], total_min: 30 };
  var planLinks = [{ session_id: 's1', plan_id: 'pl1', assigned_at: D(-1, 9), snapshot: demoPlan }];
  // body metrics the player fills in; shared with the demo coach
  var shareBody = true;
  var priceCards = [{ id: 'pc1', sessions: 5, price: 700, valid_days: 60, title: '' }, { id: 'pc2', sessions: 10, price: 1300, valid_days: 120, title: '' }];
  var pubPage = { slug: 'dani-football', published: true, area: 'תל אביב', show_phone: true, show_price: true, trial_on: true, trial_price: null };
  var trials = [{ id: 'tr1', parent_name: 'רונית אבן', phone: '052-7654321', child_name: 'איתי', birth_year: 2015, preferred_at: D(3, 17), note: 'משחק בקבוצה, רוצה לשפר מהירות', status: 'new', created_at: new Date(Date.now() - 3 * 36e5).toISOString() }];
  var health = { p1: { id: 'hd1', answers: { heart: false, chest_pain: false, dizzy: false, lungs: false, family_heart: false, supervision: false, chronic: false, injury: false }, any_yes: false, details: '', signer_name: 'מיכל לוי', signed_at: D(-40, 10), valid_until: D(325, 10).slice(0, 10) } };
  var bodyRows = [
    { id: 'bd1', date: D(-120, 9).slice(0, 10), height_cm: 148, weight_kg: 39, arm_cm: 21, chest_cm: 68, thigh_cm: 40, note: '', mine: true },
    { id: 'bd2', date: D(-60, 9).slice(0, 10), height_cm: 150.5, weight_kg: 40.2, arm_cm: 21.5, chest_cm: 69, thigh_cm: 41, note: '', mine: true },
    { id: 'bd3', date: D(-7, 9).slice(0, 10), height_cm: 152, weight_kg: 41.5, arm_cm: 22, chest_cm: 70.5, thigh_cm: 42, note: 'בבוקר', mine: true },
  ];
  // the player's own calendar items (family only)
  var ownEvents = [{ id: 'oe1', player_id: 'p1', first_name: me.first_name, kind: 'other', title: 'חדר כושר', starts_at: D(2, 18), ends_at: new Date(new Date(D(2, 18)).getTime() + 45 * 6e4).toISOString(), venue: 'מתנ"ס', note: '' }];
  // payment reports: one waiting for the coach
  var payRep = [{ id: 'pr1', player_id: 'p1', business_id: 'b1', amount: 140, method: 'bit', note: 'אימון אישי', status: 'pending', reported_at: new Date(Date.now() - 50 * 6e4).toISOString(), decided_at: null }];
  var demoCoupon = 'vipco'; // the demo coach is open: a two-month trial with 45 days left
  function demoPlanOf() {
    var days = demoCoupon ? 60 : 30, left = demoCoupon ? 45 : 0;
    return { monthly_price: 79, currency: 'ILS', coupon: demoCoupon, percent_off: 0, coupon_at: null, net_price: 79,
      status: left > 0 ? 'trial' : 'expired', trial_days: days, days_left: left,
      trial_started_at: new Date(Date.now() - (days - left) * 864e5).toISOString(), trial_ends_at: new Date(Date.now() + left * 864e5).toISOString() };
  }
  function rpc(name, body) {
    switch (name) {
      case 'studio_family_session_notes': return sessions.filter(function (x) { return x.note; }).map(function (x) { return { session_id: x.id, note: x.note }; });
      case 'studio_set_session_note': sessions.forEach(function (x) { if (x.id === body.p_session) x.note = body.p_note; }); return bookings.filter(function (b) { return b.session_id === body.p_session && b.status === 'booked'; }).length;
      case 'studio_family_game_setup': return { teams: [{ team_id: 't1', team_name: me.team, first_names: [me.first_name], games_ahead: teamEvents.filter(function (e) { return e.kind === 'match'; }).length }], coaches: [{ business_id: 'b1', business_name: biz.name, player_id: 'p1', first_name: me.first_name, share_games: shareGames }] };
      case 'studio_my_plan': case 'studio_remove_coupon': if (name === 'studio_remove_coupon') demoCoupon = null; return demoPlanOf();
      case 'studio_apply_coupon': if (String(body.p_code).trim().toLowerCase() !== 'vipco') throw { message: 'coupon not valid' }; demoCoupon = 'vipco'; return demoPlanOf();
      case 'studio_check_coupon': if (String(body.p_code).trim().toLowerCase() !== 'vipco') throw { message: 'coupon not valid' }; return { percent_off: 0, trial_days: 60 };
      case 'studio_plans': return [{ id: demoPlan.id, title: demoPlan.title, goal: demoPlan.goal, status: 'ready', updated_at: demoPlan.updated_at, blocks: demoPlan.blocks.length, total_min: demoPlan.total_min, assigned: planLinks.length }];
      case 'studio_plan': return body.p_plan === demoPlan.id ? demoPlan : null;
      case 'studio_save_plan': return demoPlan.id;
      case 'studio_archive_plan': return null;
      case 'studio_assign_plan': planLinks = planLinks.filter(function (l) { return l.session_id !== body.p_session; }).concat([{ session_id: body.p_session, plan_id: demoPlan.id, assigned_at: new Date().toISOString(), snapshot: demoPlan }]); return null;
      case 'studio_unassign_plan': planLinks = planLinks.filter(function (l) { return l.session_id !== body.p_session; }); return null;
      case 'studio_session_plans': return planLinks.filter(function (l) { var x = sessions.find(function (q) { return q.id === l.session_id; }); return x && x.starts_at >= body.p_from && x.starts_at < body.p_to; });
      case 'studio_family_plan_summaries': return planLinks.map(function (l) { return { session_id: l.session_id, title: l.snapshot.title, goal: l.snapshot.goal }; });
      case 'my_exercise_clubs': return [];
      case 'studio_set_share_games': shareGames = !!body.p_on; return null;
      case 'studio_body_metrics': if (body.p_player === 'k2') return { measurements: [], coaches: [] };
      case 'studio_body_metrics': return { measurements: bodyRows, coaches: [{ business_id: 'b1', business_name: biz.name, share_body: shareBody }] };
      case 'add_body_measurement': var bid = 'bd' + Date.now(); bodyRows.push(Object.assign({ id: bid, date: body.p_on, note: body.p_note || '', mine: true }, body.p_values)); bodyRows.sort(function (a, b) { return a.date < b.date ? -1 : 1; }); return bid;
      case 'studio_remove_body': bodyRows = bodyRows.filter(function (r) { return r.id !== body.p_id; }); return null;
      case 'studio_family_events': return ownEvents.filter(function (e) { return e.starts_at < body.p_to && e.ends_at > body.p_from; }).sort(function (a, b) { return a.starts_at < b.starts_at ? -1 : 1; });
      case 'studio_save_event':
        var evEnd = new Date(new Date(body.p_starts).getTime() + body.p_minutes * 6e4).toISOString();
        if (body.p_id) { ownEvents = ownEvents.map(function (e) { return e.id === body.p_id ? Object.assign({}, e, { kind: body.p_kind, title: body.p_title, starts_at: body.p_starts, ends_at: evEnd, venue: body.p_venue, note: body.p_note }) : e; }); return body.p_id; }
        var eid = 'oe' + Date.now(); ownEvents.push({ id: eid, player_id: body.p_player, first_name: me.first_name, kind: body.p_kind, title: body.p_title, starts_at: body.p_starts, ends_at: evEnd, venue: body.p_venue, note: body.p_note }); return eid;
      case 'studio_remove_event': ownEvents = ownEvents.filter(function (e) { return e.id !== body.p_id; }); return null;
      case 'studio_delete_session':
        if (bookings.some(function (b) { return b.session_id === body.p_session; })) throw { message: 'session in use' };
        sessions = sessions.filter(function (x) { return x.id !== body.p_session; }); return null;
      case 'studio_set_share_body': shareBody = !!body.p_on; return null;
      case 'studio_trainee_body': return shareBody && body.p_player === 'p1' ? bodyRows.map(function (r) { return { id: r.id, date: r.date, height_cm: r.height_cm, weight_kg: r.weight_kg, arm_cm: r.arm_cm, chest_cm: r.chest_cm, thigh_cm: r.thigh_cm }; }) : null;
      case 'import_team_matches': (body.p_games || []).forEach(function (g, k) { teamEvents.push({ kind: 'match', id: 'im' + Date.now() + k, player_id: 'p1', first_name: me.first_name, team_id: 't1', team_name: me.team, title: 'משחק מול ' + g.opponent, starts_at: g.starts_at, minutes: 90, venue: g.venue, canceled: false, absent: false, drivers: 0, free_seats: 0, needs: 0, seated: false, needs_ride: false }); }); return { added: (body.p_games || []).length, skipped: 0 };
      case 'studio_trainee_games': return [{ id: 'tg1', player_id: 'p1', first_name: players[0].first_name, last_name: players[0].last_name, team_name: players[0].team, opponent: 'מכבי תל אביב', home: false, starts_at: D(4, 10), time_known: true, venue: 'אצטדיון וינטר', canceled: false },
        { id: 'tg2', player_id: 'p7', first_name: players[6].first_name, last_name: players[6].last_name, team_name: players[6].team, opponent: 'הפועל חולון', home: true, starts_at: D(5, 11), time_known: true, venue: 'מגרש הדר יוסף', canceled: false }]
        .filter(function (g) { return g.starts_at >= body.p_from && g.starts_at < body.p_to; });
      case 'studio_family_pay_options': return [{ business_id: 'b1', business_name: biz.name, bit_phone: biz.pay_bit_phone || null, paybox_url: biz.pay_paybox_url || null, cash: biz.pay_cash, pending: payRep.filter(function (r) { return r.player_id === body.p_player && r.status === 'pending'; }) }];
      case 'studio_report_payment': var rid = 'pr' + Date.now(); payRep.unshift({ id: rid, player_id: body.p_player, business_id: body.p_business, amount: body.p_amount, method: body.p_method, note: body.p_note || '', status: 'pending', reported_at: new Date().toISOString(), decided_at: null }); return rid;
      case 'studio_withdraw_payment': payRep = payRep.filter(function (r) { return r.id !== body.p_report; }); return null;
      case 'studio_pay_reports': return payRep.map(function (r) { var pp = players.find(function (x) { return x.player_id === r.player_id; }) || {}; return Object.assign({}, r, { first_name: pp.first_name, last_name: pp.last_name, reporter: 'מיכל לוי' }); });
      case 'studio_decide_payment': var dr = payRep.find(function (r) { return r.id === body.p_report; }); dr.status = body.p_ok ? 'confirmed' : 'rejected'; dr.decided_at = new Date().toISOString(); if (body.p_ok) { dr.amount = body.p_amount || dr.amount; ledger.unshift({ id: 'nl' + Date.now(), business_id: 'b1', kind: 'income', category: 'lesson', amount: dr.amount, occurred_on: dr.reported_at.slice(0, 10), note: 'דיווח משפחה', player_id: dr.player_id, method: dr.method }); owed[dr.player_id] = (owed[dr.player_id] || 0) - Number(dr.amount); } return null;
      case 'mark_notifications_read': inboxRows.forEach(function (n) { if (!n.read_at) n.read_at = new Date().toISOString(); }); return null;
      case 'studio_my_reminders': return 0;
      case 'studio_messages': return msgs;
      case 'studio_family_messages': return msgs.filter(function (m) { return m.audience === 'all' || m.audience === 'session' || (m.audience === 'player' && m.target_id === 'p1'); }).map(function (m) { return { id: m.id, kind: m.kind, body: m.body, created_at: m.created_at, business_id: 'b1', business_name: biz.name, coach_phone: biz.phone, first_names: me.first_name }; });
      case 'studio_send_message':
        var cnt = body.p_audience === 'all' ? players.length : body.p_audience === 'player' ? 1 : body.p_audience === 'session' ? bookings.filter(function (b) { return b.session_id === body.p_target && b.status === 'booked'; }).length : 5;
        var lbl = body.p_audience === 'all' ? 'כל המתאמנים' : body.p_audience === 'player' ? ((players.find(function (x) { return x.player_id === body.p_target; }) || {}).first_name || '') : body.p_audience === 'session' ? ((sessions.find(function (x) { return x.id === body.p_target; }) || {}).title || '') : 'קבוצה';
        msgs.unshift({ id: 'm' + Date.now(), kind: body.p_kind || 'message', audience: body.p_audience, target_id: body.p_target, target_label: lbl, body: body.p_body, created_at: new Date().toISOString(), players: cnt });
        return { id: msgs[0].id, players: cnt, families: Math.max(1, cnt - 2) };
      case 'studio_delete_message': msgs = msgs.filter(function (m) { return m.id !== body.p_message; }); return null;
      case 'studio_pilot_enabled': return true;
      case 'os_pilot_enabled': return false;
      case 'studio_roster': return players.map(function (p) { return { player_id: p.player_id, first_name: p.first_name, last_name: p.last_name, shirt_number: p.shirt_number, position: p.position, birth_year: p.birth_year }; });
      case 'studio_roster_profile': return players.map(function (p) { return { player_id: p.player_id, strong_foot: p.foot, secondary_positions: [], team_names: [p.team], sport: 'football' }; });
      case 'studio_roster_games': return games;
      case 'studio_player_summary': if (body.p_player === 'k2') return [{ attended: 11, past_sessions: 12, streak: 5 }];
      case 'studio_player_summary': return [{ attended: 31, past_sessions: 34, streak: 9 }];
      case 'studio_cohort_bands': return [{ title: 'ספרינט 20 מ׳', unit: 'שנ׳', band: 'top25', cohort: 41 }];
      case 'studio_team_private_count': return 4;
      case 'studio_peer_rhythm': return { birth_year: 2014, cohort: 212, source: 'data', typical_team: 3, typical_extra: 1, extra_share: 58, mine_team: 3, mine_extra: 0.5, week_team: 2, week_extra: 0, week_done: 1, band: null };
      case 'coaching_invite_name': return biz.name;
      case 'create_coaching_invite': return '11111111-2222-4333-8444-555555555555';
      case 'coaching_attendance': return bookings.filter(function (b) { return b.session_id === body.p_session && b.status === 'booked'; }).map(function (b) { var p = players.find(function (x) { return x.player_id === b.player_id; }); return { player_id: b.player_id, player_name: p.first_name + ' ' + p.last_name, attendance: b.attendance }; });
      case 'set_coaching_attendance': bookings.forEach(function (b) { if (b.session_id === body.p_session && b.player_id === body.p_player) b.attendance = body.p_status; }); return null;
      case 'studio_children': return children;
      case 'parent_coaching_sessions': return fam;
      case 'studio_family_team_events': return teamEvents;
      case 'studio_set_team_attendance': teamEvents.forEach(function (e) { if (e.id === body.p_event) e.absent = !body.p_coming; }); return 'ok';
      case 'studio_child_profile': if (body.p_player === 'k2') return { strong_foot: null, teams: [{ team_id: 't2', name: sis.team, club: 'מכבי רמת גן', sport: 'basketball', age_group: 'קטסל', member: true }], pending: [], events: teamEvents.filter(function (e) { return e.player_id === 'k2'; }) };
      case 'studio_child_profile': return { strong_foot: me.foot, teams: [{ team_id: 't1', name: me.team, club: me.team.split(' ').slice(2).join(' '), sport: 'football', age_group: 'ילדים ב׳', member: true }], pending: [], events: teamEvents };
            case 'event_rides': return { rides: [{ id: 'r1', driver_id: 'u2', driver_name: 'מיכל ברק', driver_phone: null, direction: 'both', seats: 4, leaves_at: '16:30', meet_point: 'כיכר המייסדים', note: '', passengers: [{ player_id: 'p2', first_name: 'נועם', added_by: null }] }], needs: [{ player_id: 'p5', first_name: 'עידו', direction: 'both', note: '' }] };
      case 'studio_player_albums': return [{ id: 'a1', session_id: 'h10', session_title: 'קבוצת חלוצים', starts_at: D(-6, 17), title: 'סיומים מול שוער', provider: 'google_photos', url: 'https://photos.google.com/' }];
      case 'studio_session_albums': return [];
      case 'find_players': case 'find_teams': return [];
      case 'studio_update_session': sessions.forEach(function (s) { if (s.id === body.p_session) Object.assign(s, { title: body.p_title, starts_at: body.p_starts, ends_at: body.p_ends, venue: body.p_venue, capacity: body.p_capacity, price: body.p_price }); }); return null;
      case 'studio_add_trainee': var np = { player_id: 'n' + Date.now(), first_name: body.p_first, last_name: body.p_last || '', shirt_number: null, position: '', birth_year: body.p_birth_year, foot: null, team: '' }; players.push(np); return np.player_id;
      case 'studio_trainee_family': var fresh = String(body.p_player).charAt(0) === 'n' || Number(String(body.p_player).slice(1)) > 24; return { parent: !fresh, self: false };
      case 'studio_trainee_link': return body.p_relation === 'self' ? '33333333-4444-4555-8666-777777777777' : '22222222-3333-4444-8555-666666666666';
      case 'studio_invite_trainee': return { player_id: 'p30', first_name: 'יעל', birth_year: 2014, relation: body.p_token && body.p_token.charAt(0) === '3' ? 'self' : 'parent' };
      case 'studio_claim_trainee': return 'p30';
      case 'studio_trainee_has_family': return !(String(body.p_player).charAt(0) === 'n' || Number(String(body.p_player).slice(1)) > 24);
      case 'studio_accounts': return players.map(function (p) { return account(p.player_id); });
      case 'studio_trainee_account': return { account: account(body.p_player), cards: cards.filter(function (c) { return c.player_id === body.p_player; }).sort(function (a, b) { return a.started_on < b.started_on ? 1 : -1; }) };
      case 'studio_add_package': var nc = { id: 'nc' + Date.now(), player_id: body.p_player, sessions_total: body.p_sessions, price: body.p_price, started_on: body.p_started, expires_on: body.p_expires, note: body.p_note || '', closed: false, used: 0, manual: 0 }; cards.push(nc); owed[body.p_player] = (owed[body.p_player] || 0) + Number(body.p_price); return nc.id;
      case 'studio_package_adjust': var ac = cards.find(function (c) { return c.id === body.p_package; }); if (body.p_add) { if (ac.used >= ac.sessions_total) throw new Error('card full'); ac.used++; ac.manual++; } else if (ac.manual > 0) { ac.used--; ac.manual--; } return null;
      case 'studio_close_package': var cc = cards.find(function (c) { return c.id === body.p_package; }); if (cc.used === 0) { cards = cards.filter(function (c) { return c !== cc; }); owed[cc.player_id] = (owed[cc.player_id] || 0) - cc.price; } else cc.closed = true; return null;
      case 'studio_family_account': var fa = account(body.p_player); var ft = cards.find(function (c) { return c.player_id === body.p_player && !c.closed && c.used < c.sessions_total; }); return [{ business_name: biz.name, balance: fa.balance, sessions_left: fa.sessions_left, cards_open: fa.cards_open, next_expiry: fa.next_expiry, card_total: ft ? ft.sessions_total : null }];
      case 'studio_family_fixed': return sessions.filter(function (x) { return x.series_id === 'sr1'; }).map(function (x) { return { session_id: x.id, player_id: 'p1', series_id: 'sr1' }; });
      case 'studio_create_series': var sid = 'sr' + Date.now(); for (var cw = 0; cw < body.p_weeks; cw++) { var t0 = new Date(new Date(body.p_first).getTime() + cw * 7 * 864e5); var ns = { id: sid + '-' + cw, title: body.p_title, starts_at: t0.toISOString(), ends_at: new Date(t0.getTime() + body.p_minutes * 6e4).toISOString(), venue: body.p_venue, capacity: body.p_capacity, status: 'scheduled', group_id: body.p_group, price: body.p_price, series_id: sid }; sessions.push(ns); (body.p_players || []).forEach(function (pid) { bookings.push({ session_id: ns.id, player_id: pid, status: 'booked', attendance: 'pending', cancelled_at: null, booked_at: new Date().toISOString() }); }); } return sid;
      case 'studio_extend_series': var ser = sessions.filter(function (x) { return x.series_id === body.p_series; }).sort(function (a, b) { return a.starts_at < b.starts_at ? 1 : -1; }); var last = ser[0]; for (var ew = 1; ew <= body.p_weeks; ew++) { var t1 = new Date(new Date(last.starts_at).getTime() + ew * 7 * 864e5); sessions.push(Object.assign({}, last, { id: last.id + 'x' + ew, starts_at: t1.toISOString(), ends_at: new Date(t1.getTime() + (new Date(last.ends_at) - new Date(last.starts_at))).toISOString(), status: 'scheduled' })); } return body.p_weeks;
      case 'studio_end_series': var en = 0; sessions.forEach(function (x) { if (x.series_id === body.p_series && x.status === 'scheduled' && x.starts_at > new Date().toISOString()) { x.status = 'cancelled'; en++; } }); return en;
      case 'studio_session_rides': return mode === 'coach' ? rideNeeds.filter(function (n) { return n.session_id === body.p_session; }).map(function (n) { return Object.assign({}, n, { address: null, mine: false }); }) : rideNeeds.filter(function (n) { return n.session_id === body.p_session; });
      case 'studio_family_rides': var ids = {}; bookings.forEach(function (b) { if (b.player_id === 'p1' && b.status === 'booked') ids[b.session_id] = 1; }); return Object.keys(ids).map(function (sid) { var mine = rideNeeds.find(function (n) { return n.session_id === sid && n.mine; }); return { session_id: sid, open_needs: rideNeeds.filter(function (n) { return n.session_id === sid && !n.mine && !n.taken; }).length, my_status: mine ? (mine.taken ? 'taken' : 'waiting') : null }; });
      case 'studio_ride_request': var ex = rideNeeds.find(function (n) { return n.session_id === body.p_session && n.player_id === body.p_player; }); var pr = players.find(function (x) { return x.player_id === body.p_player; }); var rec = { id: 'rn' + Date.now(), session_id: body.p_session, player_id: body.p_player, first_name: pr ? pr.first_name : '', direction: body.p_direction, area: body.p_area, address: body.p_address, note: body.p_note, mine: true, taken: false, taken_by_me: false, driver_name: null, driver_phone: null, asker_phone: null }; if (ex) Object.assign(ex, rec, { id: ex.id }); else rideNeeds.push(rec); return rec.id;
      case 'studio_ride_withdraw': rideNeeds = rideNeeds.filter(function (n) { return n.id !== body.p_need; }); return null;
      case 'studio_ride_take': var tn = rideNeeds.find(function (n) { return n.id === body.p_need; }); if (body.p_take) Object.assign(tn, { taken: true, taken_by_me: true, driver_name: 'אני', address: tn._address || '', asker_phone: tn._phone || null }); else Object.assign(tn, { taken: false, taken_by_me: false, driver_name: null, address: null, asker_phone: null }); return null;
      case 'studio_family_policies': return [{ business_id: 'b1', business_name: biz.name, cancel_hours: biz.cancel_hours, late_cancel_charge: biz.late_cancel_charge, self_booking: biz.self_booking }];
      case 'studio_family_slots': return biz.self_booking ? freeSlots() : [];
      case 'studio_book_slot': var bs = { id: 'bs' + Date.now(), title: 'אימון אישי · ' + me.first_name, starts_at: body.p_starts, ends_at: new Date(new Date(body.p_starts).getTime() + 36e5).toISOString(), venue: 'פארק הירקון', capacity: 1, status: 'scheduled', group_id: null, price: 250 }; sessions.push(bs); bookings.push({ session_id: bs.id, player_id: 'p1', status: 'booked', attendance: 'pending', cancelled_at: null, booked_at: new Date().toISOString() }); fam.push({ session_id: bs.id, player_id: 'p1', player_name: me.first_name + ' ' + me.last_name, business_name: biz.name, title: bs.title, starts_at: bs.starts_at, ends_at: bs.ends_at, venue: bs.venue, capacity: 1, booked: 1, is_booked: true }); fam.sort(function (a, b) { return a.starts_at < b.starts_at ? -1 : 1; }); return bs.id;
      case 'studio_set_waitlist': waits = waits.filter(function (w) { return !(w.session_id === body.p_session && w.player_id === body.p_player); }); if (body.p_on) waits.push({ session_id: body.p_session, player_id: body.p_player, place: 3 }); return null;
      case 'studio_my_waitlist': return waits;
      case 'studio_session_extras': return body.p_session === 's1' ? { waitlist: [{ player_id: 'p20', first_name: players[19].first_name, last_name: '' }], late: [{ player_id: 'p9', first_name: players[8].first_name, last_name: '', cancelled_at: new Date().toISOString() }] } : { waitlist: [], late: [] };
      case 'studio_waive_late_cancel': return null;
      case 'studio_trainee_invite': return '22222222-3333-4444-8555-666666666666';
      case 'studio_public_page': return pubPage;
      case 'studio_price_list': return { single: biz.default_price, cards: priceCards };
      case 'studio_family_prices': return [{ business_id: 'b1', business_name: biz.name, single: biz.default_price, cards: priceCards }];
      case 'studio_save_price_card':
        if (body.p_id) { priceCards = priceCards.map(function (c) { return c.id === body.p_id ? { id: c.id, sessions: body.p_sessions, price: body.p_price, valid_days: body.p_valid_days, title: body.p_title || '' } : c; }); return body.p_id; }
        var npc = { id: 'pc' + Date.now(), sessions: body.p_sessions, price: body.p_price, valid_days: body.p_valid_days, title: body.p_title || '' };
        priceCards = priceCards.concat([npc]).sort(function (a, b) { return a.sessions - b.sessions; }); return npc.id;
      case 'studio_delete_price_card': priceCards = priceCards.filter(function (c) { return c.id !== body.p_id; }); return null;
      case 'studio_save_public_page': pubPage = { slug: body.p_slug, published: body.p_published, area: body.p_area, show_phone: body.p_show_phone, show_price: body.p_show_price, trial_on: body.p_trial_on, trial_price: body.p_trial_price }; return body.p_slug;
      case 'studio_public_coach': return pubPage.published && body.p_slug === pubPage.slug ? { slug: pubPage.slug, name: biz.name, sport: biz.sport, bio: biz.bio, area: pubPage.area, phone: pubPage.show_phone ? biz.phone : null, price: pubPage.show_price ? biz.default_price : null, cards: pubPage.show_price ? priceCards : [], minutes: biz.default_minutes, trial_on: pubPage.trial_on, trial_price: pubPage.trial_price, slots: freeSlots().slice(0, 12).map(function (x) { return { starts_at: x.starts_at, ends_at: x.ends_at }; }) } : null;
      case 'studio_trial_request': var tid = 'tr' + Date.now(); trials.unshift({ id: tid, parent_name: body.p_parent, phone: body.p_phone, child_name: body.p_child, birth_year: body.p_birth_year, preferred_at: body.p_preferred, note: body.p_note || '', status: 'new', created_at: new Date().toISOString() }); return tid;
      case 'studio_trial_requests': return trials;
      case 'studio_set_trial_status': trials.forEach(function (t) { if (t.id === body.p_request) t.status = body.p_status; }); return null;
      case 'studio_health': return health[body.p_player] || null;
      case 'studio_sign_health': var anyYes = Object.keys(body.p_answers).some(function (k) { return body.p_answers[k]; }); health[body.p_player] = { id: 'hd' + Date.now(), answers: body.p_answers, any_yes: anyYes, details: body.p_details || '', signer_name: body.p_signer_name, signed_at: new Date().toISOString(), valid_until: D(365, 10).slice(0, 10) }; return health[body.p_player].id;
      case 'studio_health_status': return players.map(function (p) { var h = health[p.player_id]; return { player_id: p.player_id, signed_at: h ? h.signed_at : null, valid_until: h ? h.valid_until : null, any_yes: h ? h.any_yes : null, answers: h && h.any_yes ? h.answers : null, details: h && h.any_yes ? h.details : null }; });
      default: return null;
    }
  }
  function table(path, q, method, body) {
    if (path.endsWith('/profiles')) return { id: uid, full_name: mode === 'player' ? me.first_name + ' ' + me.last_name : mode === 'parent' ? 'מיכל ' + me.last_name : 'דני כהן', account_types: mode === 'player' ? ['player'] : mode === 'parent' ? ['parent'] : ['coach'] };
    if (path.endsWith('/notification_outbox')) return inboxRows;
    if (path.endsWith('/coaching_businesses')) { if (method === 'PATCH') Object.assign(biz, body); return [biz]; }
    if (path.endsWith('/coaching_availability')) {
      if (method === 'POST') { avail.push(Object.assign({ id: 'av' + Date.now() + Math.random() }, body, { start_time: body.start_time + ':00', end_time: body.end_time + ':00' })); return null; }
      if (method === 'DELETE') { var aid = (q.get('id') || '').replace('eq.', ''); avail = avail.filter(function (a) { return a.id !== aid; }); return null; }
      return avail;
    }
    if (path.endsWith('/coaching_trainee_details')) {
      var tp = (q.get('player_id') || '').replace('eq.', '');
      if (method === 'POST') { details[body.player_id] = body; return null; }
      if (method === 'PATCH' && details[tp]) Object.assign(details[tp], body);
      return details[tp] ? [details[tp]] : [];
    }
    if (path.endsWith('/coaching_sessions')) {
      if (method === 'POST') { var s = Object.assign({ id: 'n' + Date.now(), status: 'scheduled', group_id: null }, body); sessions.push(s); return s; }
      var id = q.get('id'); var list = sessions;
      if (id) list = list.filter(function (x) { return id.indexOf(x.id) >= 0; });
      var gte = q.get('starts_at'); var all = q.getAll('starts_at');
      all.forEach(function (c) { var v = c.slice(4); if (c.indexOf('gte.') === 0) list = list.filter(function (x) { return x.starts_at >= v; }); if (c.indexOf('lt.') === 0) list = list.filter(function (x) { return x.starts_at < c.slice(3); }); });
      return list.slice().sort(function (a, b) { return a.starts_at < b.starts_at ? -1 : 1; });
    }
    if (path.endsWith('/coaching_bookings')) { var pl = q.get('player_id'); return pl ? bookings.filter(function (b) { return 'eq.' + b.player_id === pl; }) : bookings; }
    if (path.endsWith('/coaching_development')) { if (method === 'POST') return Object.assign({ id: 'nd' + Date.now(), recorded_at: new Date().toISOString() }, body); var pd = q.get('player_id'); return dev.filter(function (d) { return 'eq.' + d.player_id === pd; }); }
    if (path.endsWith('/coaching_home_tasks')) { var pt = q.get('player_id'); return tasks.filter(function (d) { return 'eq.' + d.player_id === pt; }); }
    if (path.endsWith('/coaching_groups')) return [];
    if (path.endsWith('/exercises')) { var eid = (q.get('id') || '').replace('eq.', ''); return eid ? [exA, exB].filter(function (e) { return e.id === eid; }) : [exA, exB]; }
    if (path.endsWith('/exercise_categories')) return [{ code: 'technique', label: 'טכניקה', sort: 3, approved: true }, { code: 'finishing', label: 'סיומת', sort: 7, approved: true }, { code: 'warmup', label: 'חימום וקואורדינציה', sort: 1, approved: true }];
    if (path.endsWith('/coaching_ledger')) { if (method === 'PATCH') { var lid = (q.get('id') || '').replace('eq.', ''); ledger.forEach(function (x) { if (x.id === lid) Object.assign(x, body); }); return null; } if (method === 'POST') { var e = Object.assign({ id: 'nl' + Date.now() }, body); ledger.unshift(e); if (e.kind === 'income' && e.player_id) owed[e.player_id] = (owed[e.player_id] || 0) - Number(e.amount); return e; } return ledger; }
    return [];
  }

  function demoFetch(input, init) {
    var url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    init = init || {};
    var u = new URL(url); var method = (init.method || 'GET').toUpperCase();
    var headers = new Headers(init.headers || {});
    var body = null; try { body = init.body ? JSON.parse(init.body) : null; } catch (e) {}
    var data;
    if (u.hostname !== 'demo.iplays.invalid') data = null;
    else if (u.pathname.indexOf('/auth/v1/') === 0) data = u.pathname.indexOf('/user') > 0 ? user : session;
    else if (u.pathname.indexOf('/rest/v1/rpc/') === 0) {
      try { data = rpc(u.pathname.split('/').pop(), body || {}); } catch (e) {
        return Promise.resolve(new Response(JSON.stringify({ message: (e && e.message) || 'error', code: 'P0001' }), { status: 400, headers: { 'content-type': 'application/json' } }));
      }
    }
    else data = table(u.pathname, u.searchParams, method, body);
    if ((headers.get('accept') || '').indexOf('vnd.pgrst.object') >= 0 && Array.isArray(data)) data = data[0] || null;
    if (method === 'HEAD' && u.pathname.endsWith('/notification_outbox')) {
      var unread = inboxRows.filter(function (n) { return !n.read_at; }).length;
      return Promise.resolve(new Response(null, { status: 200, headers: { 'content-range': '0-0/' + unread } }));
    }
    return Promise.resolve(new Response(JSON.stringify(data), { status: 200, headers: { 'content-type': 'application/json' } }));
  }
  return { session: session, fetch: demoFetch as typeof fetch };
}
