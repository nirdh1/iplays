import { useState } from 'react';
import { Icon } from '../../components/Icon';
import { ErrorLine } from '../ui';
import { friendly, sports, updateBusiness, type Business, type Sport } from '../data';

const minutes = [30, 45, 60, 75, 90, 120];

/** The coach's own details and defaults: name, sport, phone, price, place and length of a session. */
export function CoachSettings({ business, onSaved }: { business: Business; onSaved: (b: Business) => void }) {
  const [f, setF] = useState({
    name: business.name,
    sport: business.sport,
    phone: business.phone ?? '',
    bio: business.bio ?? '',
    price: business.default_price != null ? String(business.default_price) : '',
    venue: business.default_venue ?? '',
    minutes: business.default_minutes ?? 60,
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
            const price = f.price.trim() === '' ? null : Number(f.price.replace(',', '.'));
            if (!f.name.trim()) return setError('צריך שם לעסק');
            if (price !== null && (!Number.isFinite(price) || price < 0 || price > 10000)) return setError('מחיר לא תקין');
            setBusy(true);
            try {
              const b = await updateBusiness(business.id, {
                name: f.name.trim(), sport: f.sport, phone: f.phone.trim(), bio: f.bio.trim(),
                default_price: price, default_venue: f.venue.trim(), default_minutes: f.minutes,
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
            <div className="st-grid2">
              <label>ענף<select value={f.sport} onChange={(e) => setF((o) => ({ ...o, sport: e.target.value as Sport }))}>
                {sports.map(([id, label]) => <option key={id} value={id}>{label}</option>)}
              </select></label>
              <label>טלפון<input dir="ltr" type="tel" inputMode="tel" maxLength={30} placeholder="050-0000000" value={f.phone} onChange={set('phone')} /></label>
            </div>
            <label>כמה מילים עליך (לא חובה)<textarea rows={3} maxLength={600} placeholder="מאמן כדורגל מוסמך, 10 שנות ניסיון עם ילדים" value={f.bio} onChange={set('bio')} /></label>

            <h2 style={{ margin: '8px 0 0' }}>ברירות מחדל לאימון חדש</h2>
            <div className="st-grid2">
              <label>מחיר לאימון (₪)<input inputMode="decimal" placeholder="150" value={f.price} onChange={set('price')} /></label>
              <label>משך<select value={f.minutes} onChange={set('minutes')}>{minutes.map((m) => <option key={m} value={m}>{m} דק׳</option>)}</select></label>
            </div>
            <label>מקום קבוע<input maxLength={250} placeholder="מגרש הדר יוסף" value={f.venue} onChange={set('venue')} /></label>
            <ErrorLine text={error} />
            <div className="st-actions">
              <button className="st-btn" disabled={busy}>{busy ? 'שומר…' : 'שמירה'}</button>
              {msg && <span className="st-tag sky"><Icon name="check" size={14} /> {msg}</span>}
            </div>
          </form>
        </section>
      </div>
      <div>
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
