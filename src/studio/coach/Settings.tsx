import { SportCards } from '../../components/SportCards';
import { isCoachSport } from '../../lib/coachSports';
import { useCallback, useEffect, useState } from 'react';
import { Icon } from '../../components/Icon';
import { ErrorLine } from '../ui';
import { StaffCard } from './Staff';
import { PublicPageCard } from './PublicPage';
import { PriceListCard } from './PriceList';
import {
  addAvailability, applyCoupon, availability, myPlan, planLocked, LAUNCH_FREE, type MyPlan, deleteAvailability, friendly, money, updateBusiness,
  type Availability, type Business,
} from '../data';
import { isNativeApp } from '../../lib/native';

const minutes = [30, 45, 60, 75, 90, 120];

/** The coach's own details and defaults: name, sport, phone, price, place and length of a session. */
export function CoachSettings({ business, onSaved }: { business: Business; onSaved: (b: Business) => void }) {
  const [f, setF] = useState({
    name: business.name,
    sport: business.sport,
    phone: business.phone ?? '',
    bio: business.bio ?? '',
    venue: business.default_venue ?? '',
    minutes: business.default_minutes ?? 60,
    cancelHours: business.cancel_hours ?? 24,
    lateCharge: business.late_cancel_charge ?? true,
    selfBooking: business.self_booking ?? false,
    remindHours: business.remind_hours ?? 24,
    bit: business.pay_bit_phone ?? '',
    paybox: business.pay_paybox_url ?? '',
    cash: business.pay_cash ?? true,
  });
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [error, setError] = useState('');
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => {
    setMsg('');
    setF((o) => ({ ...o, [k]: k === 'minutes' ? Number(e.target.value) : e.target.value }));
  };

  return (
    <div className="st-cols">
      <div>
        <section className="st-card">
          <h2>פרטי העסק</h2>
          <form className="st-form" onSubmit={async (e) => {
            e.preventDefault();
            setError('');
            if (!f.name.trim()) return setError('צריך שם לעסק');
            const bit = f.bit.trim();
            const paybox = f.paybox.trim();
            if (bit && !/^[0-9+\- ]{9,20}$/.test(bit)) return setError('מספר הביט לא תקין. למשל 050-1234567');
            if (paybox && !/^https:\/\/\S{4,290}$/.test(paybox)) return setError('קישור PayBox צריך להתחיל ב-https://');
            setBusy(true);
            try {
              const b = await updateBusiness(business.id, {
                name: f.name.trim(), sport: f.sport, phone: f.phone.trim(), bio: f.bio.trim(),
                default_venue: f.venue.trim(), default_minutes: f.minutes,
                cancel_hours: f.cancelHours, late_cancel_charge: f.lateCharge, self_booking: f.selfBooking,
                ...(business.remind_hours !== undefined ? { remind_hours: f.remindHours } : {}),
                ...(business.pay_cash !== undefined ? { pay_bit_phone: bit, pay_paybox_url: paybox, pay_cash: f.cash } : {}),
              });
              onSaved(b);
              setMsg('נשמר');
            } catch (x) {
              setError(friendly(x));
            } finally {
              setBusy(false);
            }
          }}>
            <label>שם העסק (כך ההורים רואים אותך)<input maxLength={120} value={f.name} onChange={set('name')} /></label>
            <div style={{ display: 'grid', gap: 6 }}>
              <b style={{ fontSize: 14 }}>ענף</b>
              <SportCards value={isCoachSport(f.sport) ? f.sport : null} onChange={(v) => setF((o) => ({ ...o, sport: v }))} />
              <span className="st-mut">ספריית התרגילים, המערכים והמדדים מותאמים לענף. שינוי הענף לא מוחק מידע.</span>
            </div>
            <div className="st-grid2">
              <label>טלפון<input dir="ltr" type="tel" inputMode="tel" maxLength={30} placeholder="050-0000000" value={f.phone} onChange={set('phone')} /></label>
            </div>
            <label>כמה מילים עליך (לא חובה)<textarea rows={3} maxLength={600} placeholder="מאמן כדורגל מוסמך, 10 שנות ניסיון עם ילדים" value={f.bio} onChange={set('bio')} /></label>

            <h2 style={{ margin: '8px 0 0' }}>ברירות מחדל לאימון חדש</h2>
            <label>משך<select value={f.minutes} onChange={set('minutes')}>{minutes.map((m) => <option key={m} value={m}>{m} דק׳</option>)}</select></label>
            <span className="st-mut">מחיר האימון נקבע במחירון.</span>
            <label>מקום קבוע<input maxLength={250} placeholder="מגרש הדר יוסף" value={f.venue} onChange={set('venue')} /></label>

            <h2 style={{ margin: '8px 0 0' }}>מדיניות ביטול</h2>
            <label>ביטול בלי חיוב עד<select value={f.cancelHours} onChange={(e) => { setMsg(''); setF((o) => ({ ...o, cancelHours: Number(e.target.value) })); }}>
              {[0, 6, 12, 24, 48].map((h) => <option key={h} value={h}>{h === 0 ? 'אין מגבלה' : `${h} שעות לפני האימון`}</option>)}
            </select></label>
            {f.cancelHours > 0 && (
              <label style={{ display: 'flex', alignItems: 'center', gap: 8, flexDirection: 'row' }}>
                <input type="checkbox" checked={f.lateCharge} onChange={(e) => { setMsg(''); setF((o) => ({ ...o, lateCharge: e.target.checked })); }} style={{ width: 20, height: 20 }} />
                ביטול מאוחר מחויב כמו אימון (ניקוב בכרטיסייה או מחיר האימון)
              </label>
            )}
            <span className="st-mut">ההורים רואים את המדיניות לפני שהם מבטלים. אם מישהו מרשימת ההמתנה תופס את המקום, הביטול לא מחויב. אפשר גם לוותר על חיוב באימון עצמו.</span>

            {business.remind_hours !== undefined && (
              <>
                <h2 style={{ margin: '8px 0 0' }}>תזכורת לפני אימון</h2>
                <label>ההורים מקבלים תזכורת<select value={f.remindHours} onChange={(e) => { setMsg(''); setF((o) => ({ ...o, remindHours: Number(e.target.value) })); }}>
                  {[0, 2, 6, 12, 24, 48].map((h) => <option key={h} value={h}>{h === 0 ? 'בלי תזכורת' : h === 24 ? 'יום לפני (24 שעות)' : `${h} שעות לפני`}</option>)}
                </select></label>
              </>
            )}

            {business.pay_cash !== undefined && (
              <>
                <h2 style={{ margin: '8px 0 0' }}>איך משלמים לי</h2>
                <span className="st-mut">ההורים יראו כפתורי תשלום לפי מה שתמלא כאן. אחרי שהם משלמים הם לוחצים "שילמתי", אתה מקבל התראה ומאשר. רק אחרי האישור התשלום נרשם אצלך.</span>
                <div className="st-grid2">
                  <label>מספר לביט<input dir="ltr" type="tel" inputMode="tel" maxLength={20} placeholder="050-0000000" value={f.bit} onChange={set('bit')} /></label>
                  <label>קישור PayBox<input dir="ltr" type="text" inputMode="url" maxLength={300} placeholder="https://payboxapp.page.link/…" value={f.paybox} onChange={set('paybox')} /></label>
                </div>
                <label style={{ display: 'flex', alignItems: 'center', gap: 8, flexDirection: 'row' }}>
                  <input type="checkbox" checked={f.cash} onChange={(e) => { setMsg(''); setF((o) => ({ ...o, cash: e.target.checked })); }} style={{ width: 20, height: 20 }} />
                  מקבל גם מזומן
                </label>
              </>
            )}

            <h2 style={{ margin: '8px 0 0' }}>קביעת אימון עצמית</h2>
            <label style={{ display: 'flex', alignItems: 'center', gap: 8, flexDirection: 'row' }}>
              <input type="checkbox" checked={f.selfBooking} onChange={(e) => { setMsg(''); setF((o) => ({ ...o, selfBooking: e.target.checked })); }} style={{ width: 20, height: 20 }} />
              מתאמנים יכולים לקבוע אימון אישי בשעות הפנויות שלי
            </label>
            <ErrorLine text={error} />
            <div className="st-actions">
              <button className="st-btn" disabled={busy}>{busy ? 'שומר…' : 'שמירה'}</button>
              {msg && <span className="st-tag sky"><Icon name="check" size={14} /> {msg}</span>}
            </div>
          </form>
        </section>
      </div>
      <div>
        <PlanCard business={business} />
        <PriceListCard business={business} onSaved={onSaved} />
        <PublicPageCard business={business} />
        <StaffCard business={business} />
        <FreeHours business={business} />
        <section className="st-card" style={{ display: 'grid', gap: 8 }}>
          <b>איפה עורכים מה</b>
          <span className="st-mut">אימון: ביומן לוחצים על האימון ואז "עריכה".</span>
          <span className="st-mut">שחקן: בלשונית שחקנים לוחצים על השחקן, ושם יש "פרטים אצל המאמן" עם טלפון, מחיר והערות.</span>
          <span className="st-mut">כסף: ליד כל רישום יש עיפרון לתיקון.</span>
          <span className="st-mut">תמונות: ביומן, בתוך האימון, "גלריית האימון".</span>
        </section>
      </div>
    </div>
  );
}

/** The coach's iPlays plan: the free trial (or a full coupon), the monthly price after it, and a place for a coupon. Nothing is charged. */
function PlanCard({ business }: { business: Business }) {
  const [plan, setPlan] = useState<MyPlan | null | undefined>(undefined);
  useEffect(() => { myPlan(business.id).then(setPlan).catch(() => setPlan(null)); }, [business.id]);
  if (!plan) return null; // loading, or before the plan SQL runs: no card
  if (LAUNCH_FREE) return (
    <section className="st-card" aria-label="המנוי שלי" style={{ display: 'grid', gap: 10 }}>
      <div style={{ display: 'flex', alignItems: 'baseline', gap: 8 }}>
        <h2 style={{ margin: 0, flex: 1 }}>המנוי שלי ב-iPlays</h2>
        {/* store app: no price for iPlays itself (App Store / Play billing rules, docs/app-stores/GUIDE.md §IAP) */}
        {!isNativeApp() && <s className="st-mut"><bdi dir="ltr">{money(plan.monthly_price)}</bdi></s>}
        <b className="st-num" style={{ fontSize: 24 }}>חינם</b>
      </div>
      <span className="st-mut">הכול פתוח, בלי הגבלה ובלי כרטיס אשראי.</span>
    </section>
  );
  return (
    <section className="st-card" aria-label="המנוי שלי" style={{ display: 'grid', gap: 10 }}>
      <PlanPrice plan={plan} title="המנוי שלי ב-iPlays" />
      {plan.status === 'trial' && plan.trial_ends_at && (
        <span><span className="st-tag gold">התנסות חינם עד {endDay(plan.trial_ends_at)} · עוד {plan.days_left} ימים</span></span>
      )}
      {plan.coupon && <span><span className="st-tag gold">קופון {plan.coupon.toUpperCase()}{plan.percent_off > 0 ? ` · ${plan.percent_off}% הנחה` : plan.trial_days ? ` · ${plan.trial_days} ימי התנסות` : ''}</span></span>}
      {!plan.coupon && plan.status && <CouponForm business={business} onPlan={setPlan} />}
      <span className="st-mut">בלי כרטיס אשראי ובלי חיוב אוטומטי.</span>
    </section>
  );
}

const endDay = (iso: string) => new Date(iso).toLocaleDateString('he-IL', { day: 'numeric', month: 'long' });

function CouponForm({ business, onPlan, autoFocus, needsFree }: { business: Business; onPlan: (p: MyPlan) => void; autoFocus?: boolean; needsFree?: boolean }) {
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const apply = async () => {
    setError(''); setBusy(true);
    try {
      const p = await applyCoupon(business.id, code);
      if (needsFree && planLocked(p)) setError(p.status ? 'הקוד הזה כבר לא פותח את המערכת. פנו אלינו.' : 'הקופון הזה לא פותח את המערכת. צריך קוד מלא מ-iPlays.');
      onPlan(p);
    } catch (e) { setError(friendly(e)); } finally { setBusy(false); }
  };
  return (
    <>
      <form className="st-form" style={{ display: 'flex', gap: 8, alignItems: 'end' }} onSubmit={(e) => { e.preventDefault(); if (code.trim() && !busy) void apply(); }}>
        <label style={{ flex: 1 }}>קוד קופון
          <input value={code} onChange={(e) => setCode(e.target.value)} dir="ltr" autoCapitalize="none" autoComplete="off" maxLength={32} placeholder="הקוד שקיבלתם" autoFocus={autoFocus} />
        </label>
        <button className="st-btn" disabled={busy || !code.trim()}>{busy ? 'בודק…' : needsFree ? 'כניסה' : 'הפעלה'}</button>
      </form>
      <ErrorLine text={error} />
    </>
  );
}

function PlanPrice({ plan, title }: { plan: MyPlan; title: string }) {
  return (
    <div style={{ display: 'flex', alignItems: 'baseline', gap: 8 }}>
      <h2 style={{ margin: 0, flex: 1 }}>{title}</h2>
      {plan.percent_off > 0 && <s className="st-mut"><bdi dir="ltr">{money(plan.monthly_price)}</bdi></s>}
      <b className="st-num" style={{ fontSize: 24 }}><bdi dir="ltr">{money(plan.net_price)}</bdi></b>
      <span className="st-mut">לחודש</span>
    </div>
  );
}

/**
 * The coach app is closed when the free trial has ended (or, before the trial SQL runs, without a full coupon).
 * Parents and players are never locked, the coach's data is kept, and nothing is charged.
 */
export function CoachLocked({ business, plan, onPlan, onMenu }: { business: Business; plan: MyPlan; onPlan: (p: MyPlan) => void; onMenu: () => void }) {
  const ended = plan.status === 'expired';
  return (
    <div className="st" dir="rtl">
      <div className="st-flow" style={{ gap: 14, paddingTop: 'calc(env(safe-area-inset-top, 0px) + 24px)' }}>
        <h1 style={{ margin: 0 }}>{ended ? 'תקופת ההתנסות הסתיימה' : 'כדי להתחיל, מזינים קוד קופון'}</h1>
        <p className="st-mut" style={{ margin: 0 }}>{ended
          ? 'כל הנתונים שלך שמורים, וההורים ממשיכים לראות את האימונים. כדי להמשיך לנהל, פנו אלינו או הזינו קוד שקיבלתם.'
          : 'סביבת המאמן ב-iPlays פתוחה למאמנים עם קוד הצטרפות. אין לכם קוד? פנו אלינו ונשלח לכם.'}</p>
        <section className="st-card" aria-label="פתיחת סביבת המאמן" style={{ display: 'grid', gap: 12 }}>
          <PlanPrice plan={plan} title={business.name} />
          <CouponForm business={business} onPlan={onPlan} autoFocus needsFree />
          <span className="st-mut">אין חיוב אוטומטי. שום דבר לא יחויב בלי הסכמה שלך.</span>
        </section>
        <a className="st-btn plain" href="#studio/feedback">{ended ? 'צור קשר' : 'אין לי קוד · צור קשר'}</a>
        <button type="button" className="st-btn plain" onClick={onMenu}>תפריט · יציאה או מעבר לסביבת ההורה</button>
      </div>
    </div>
  );
}

const days = ['א׳', 'ב׳', 'ג׳', 'ד׳', 'ה׳', 'ו׳', 'ש׳'];
const hhmm = (t: string) => t.slice(0, 5);

/** The coach's weekly free hours, cut into slots that trainees can book (when self booking is on). */
function FreeHours({ business }: { business: Business }) {
  const [list, setList] = useState<Availability[] | null>(null);
  const [adding, setAdding] = useState(false);
  const [f, setF] = useState({ days: [0] as number[], from: '16:00', to: '19:00', slot: business.default_minutes ?? 60, venue: business.default_venue ?? '', price: business.default_price != null ? String(business.default_price) : '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const load = useCallback(() => { availability(business.id).then(setList).catch(() => setList([])); }, [business.id]);
  useEffect(load, [load]);
  return (
    <section className="st-card" style={{ display: 'grid', gap: 10 }}>
      <h2 style={{ margin: 0 }}>שעות פנויות לקביעה עצמית</h2>
      {!business.self_booking && <span className="st-tag amber" style={{ justifySelf: 'start' }}>כבוי. מדליקים ב"קביעת אימון עצמית" ושומרים</span>}
      {!list ? null : list.length === 0 ? <span className="st-mut">עוד לא הוגדרו שעות. למשל: ראשון ורביעי 16:00 עד 19:00, אימון של שעה.</span> : list.map((a) => (
        <div key={a.id} className="st-row">
          <span className="grow" style={{ display: 'grid' }}>
            <b>יום {days[a.weekday]} · <bdi dir="ltr">{hhmm(a.start_time)}–{hhmm(a.end_time)}</bdi></b>
            <span className="st-mut">{a.slot_minutes} דק׳ לאימון{a.venue ? ` · ${a.venue}` : ''}{a.price != null ? ` · ${money(Number(a.price))}` : ''}</span>
          </span>
          <button type="button" className="st-btn plain" style={{ minHeight: 34 }} onClick={async () => { await deleteAvailability(a.id).catch(() => undefined); load(); }}>הסרה</button>
        </div>
      ))}
      {adding ? (
        <form className="st-form" onSubmit={async (e) => {
          e.preventDefault();
          const price = f.price.trim() === '' ? null : Number(f.price.replace(',', '.'));
          if (!f.days.length) return setError('בחרו לפחות יום אחד');
          if (f.to <= f.from) return setError('שעת הסיום לפני ההתחלה');
          if (price !== null && (!Number.isFinite(price) || price < 0 || price > 10000)) return setError('מחיר לא תקין');
          setBusy(true);
          setError('');
          try {
            for (const d of f.days) {
              await addAvailability(business.id, { weekday: d, start_time: f.from, end_time: f.to, slot_minutes: f.slot, venue: f.venue.trim(), price });
            }
            setAdding(false);
            load();
          } catch (x) {
            setError(friendly(x));
          } finally {
            setBusy(false);
          }
        }}>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            {days.map((d, i) => (
              <button key={d} type="button" className={f.days.includes(i) ? 'st-toggle on' : 'st-toggle'} aria-pressed={f.days.includes(i)}
                onClick={() => setF((o) => ({ ...o, days: o.days.includes(i) ? o.days.filter((x) => x !== i) : [...o.days, i] }))}>יום {d}</button>
            ))}
          </div>
          <div className="st-grid2">
            <label>משעה<input type="time" value={f.from} onChange={(e) => setF((o) => ({ ...o, from: e.target.value }))} /></label>
            <label>עד שעה<input type="time" value={f.to} onChange={(e) => setF((o) => ({ ...o, to: e.target.value }))} /></label>
          </div>
          <div className="st-grid2">
            <label>אורך אימון<select value={f.slot} onChange={(e) => setF((o) => ({ ...o, slot: Number(e.target.value) }))}>{[30, 45, 60, 75, 90].map((m) => <option key={m} value={m}>{m} דק׳</option>)}</select></label>
            <label>מחיר (₪, לא חובה)<input inputMode="decimal" value={f.price} onChange={(e) => setF((o) => ({ ...o, price: e.target.value }))} /></label>
          </div>
          <label>מקום (לא חובה)<input maxLength={250} value={f.venue} onChange={(e) => setF((o) => ({ ...o, venue: e.target.value }))} /></label>
          <ErrorLine text={error} />
          <div className="st-actions">
            <button className="st-btn" disabled={busy}>{busy ? 'שומר…' : 'הוספה'}</button>
            <button type="button" className="st-btn plain" onClick={() => setAdding(false)}>ביטול</button>
          </div>
        </form>
      ) : (
        <button type="button" className="st-btn line" onClick={() => setAdding(true)}><Icon name="plus" size={16} /> הוספת שעות</button>
      )}
      <small className="st-mut">שעה שכבר יש בה אימון ביומן לא מוצעת. כל קביעה יוצרת אימון אישי ביומן ושולחת לך הודעה.</small>
    </section>
  );
}
