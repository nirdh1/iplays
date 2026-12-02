import { useEffect, useState } from 'react';
import { Icon } from '../../components/Icon';
import { ErrorLine, Loading } from '../ui';
import { friendly, saveTraineeDetails, traineeDetails, traineeHasFamily, traineeInvite, type TraineeDetails } from '../data';

const empty: TraineeDetails = { contact_name: '', contact_phone: '', price: null, notes: '' };
const waPhone = (p: string) => {
  const d = p.replace(/[^\d]/g, '');
  return d.startsWith('0') ? `972${d.slice(1)}` : d;
};

/** The coach's private card for one trainee: who to call, the agreed price, notes. Families never see it. */
export function TraineeDetailsCard({ business, playerId, firstName }: { business: string; playerId: string; firstName: string }) {
  const [d, setD] = useState<TraineeDetails | null | undefined>(undefined);
  const [edit, setEdit] = useState(false);
  const [f, setF] = useState({ contact_name: '', contact_phone: '', price: '', notes: '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    traineeDetails(business, playerId).then((x) => setD(x)).catch(() => setD(null));
  }, [business, playerId]);
  const open = () => {
    const x = d ?? empty;
    setF({ contact_name: x.contact_name, contact_phone: x.contact_phone, price: x.price != null ? String(x.price) : '', notes: x.notes });
    setError('');
    setEdit(true);
  };
  if (d === undefined) return <section className="st-card"><Loading /></section>;
  const x = d ?? empty;
  const nothing = !x.contact_name && !x.contact_phone && x.price == null && !x.notes;

  return (
    <section className="st-card" style={{ display: 'grid', gap: 10 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <h2 style={{ margin: 0, flex: 1 }}>פרטים אצל המאמן</h2>
        {!edit && <button type="button" className="st-btn line" style={{ minHeight: 36 }} onClick={open}><Icon name="edit" size={16} /> עריכה</button>}
      </div>
      {!edit ? (
        nothing ? (
          <span className="st-mut">עוד לא רשמת פרטים. אפשר להוסיף טלפון של הורה, מחיר מוסכם והערות. רק אתה רואה אותם.</span>
        ) : (
          <div style={{ display: 'grid', gap: 8 }}>
            {(x.contact_name || x.contact_phone) && (
              <div className="st-row">
                <span className="grow" style={{ display: 'grid' }}>
                  <b>{x.contact_name || 'איש קשר'}</b>
                  {x.contact_phone && <span className="st-mut" dir="ltr" style={{ textAlign: 'right' }}>{x.contact_phone}</span>}
                </span>
                {x.contact_phone && <a className="st-btn line" style={{ minHeight: 36 }} href={`tel:${x.contact_phone}`} aria-label="חיוג"><Icon name="phone" size={16} /></a>}
                {x.contact_phone && <a className="st-btn line" style={{ minHeight: 36 }} href={`https://wa.me/${waPhone(x.contact_phone)}`} target="_blank" rel="noopener noreferrer" aria-label="וואטסאפ"><Icon name="whatsapp" size={16} /></a>}
              </div>
            )}
            {x.price != null && <span>מחיר מוסכם: <b className="st-num">₪{Number(x.price).toLocaleString('he-IL')}</b> לאימון</span>}
            {x.notes && <span style={{ whiteSpace: 'pre-wrap' }}>{x.notes}</span>}
          </div>
        )
      ) : (
        <form className="st-form" onSubmit={async (e) => {
          e.preventDefault();
          const price = f.price.trim() === '' ? null : Number(f.price.replace(',', '.'));
          if (price !== null && (!Number.isFinite(price) || price < 0 || price > 10000)) return setError('מחיר לא תקין');
          setBusy(true);
          setError('');
          const next = { contact_name: f.contact_name.trim(), contact_phone: f.contact_phone.trim(), price, notes: f.notes.trim() };
          try {
            await saveTraineeDetails(business, playerId, next);
            setD(next);
            setEdit(false);
          } catch (x2) {
            setError(friendly(x2));
          } finally {
            setBusy(false);
          }
        }}>
          <div className="st-grid2">
            <label>שם איש קשר<input maxLength={80} placeholder={`אמא של ${firstName}`} value={f.contact_name} onChange={(e) => setF((o) => ({ ...o, contact_name: e.target.value }))} /></label>
            <label>טלפון<input dir="ltr" type="tel" inputMode="tel" maxLength={30} placeholder="050-0000000" value={f.contact_phone} onChange={(e) => setF((o) => ({ ...o, contact_phone: e.target.value }))} /></label>
          </div>
          <label>מחיר מוסכם לאימון (₪)<input inputMode="decimal" value={f.price} onChange={(e) => setF((o) => ({ ...o, price: e.target.value }))} /></label>
          <label>הערות<textarea rows={3} maxLength={1000} placeholder="רגל חזקה, מה לחזק, הערות על תשלום…" value={f.notes} onChange={(e) => setF((o) => ({ ...o, notes: e.target.value }))} /></label>
          <ErrorLine text={error} />
          <div className="st-actions">
            <button className="st-btn" disabled={busy}>{busy ? 'שומר…' : 'שמירה'}</button>
            <button type="button" className="st-btn plain" onClick={() => setEdit(false)}>ביטול</button>
          </div>
        </form>
      )}
      <small className="st-mut">גלוי רק לך. ההורים והשחקן לא רואים את הפרטים האלה.</small>
    </section>
  );
}

/** A one-use link for the family of a child the coach added, so they take over that same child. */
export function FamilyLinkCard({ business, playerId, firstName }: { business: string; playerId: string; firstName: string }) {
  const [link, setLink] = useState('');
  const [state, setState] = useState<'checking' | 'idle' | 'busy' | 'joined'>('checking');
  useEffect(() => {
    traineeHasFamily(business, playerId).then((has) => setState(has === false ? 'idle' : 'joined')).catch(() => setState('joined'));
  }, [business, playerId]);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState('');
  const make = async () => {
    setState('busy');
    setError('');
    try {
      const token = await traineeInvite(business, playerId);
      setLink(`${window.location.origin}${window.location.pathname}#private-coach/join/${token}`);
      setState('idle');
    } catch (e) {
      if (/already has a family/.test(String((e as { message?: string })?.message ?? e))) setState('joined');
      else {
        setError(friendly(e));
        setState('idle');
      }
    }
  };
  if (state === 'joined' || state === 'checking') return null;
  const text = `היי, זה הקישור להצטרפות לאימונים שלי עם ${firstName}: ${link}`;
  return (
    <section className="st-card" style={{ display: 'grid', gap: 10 }}>
      <h2 style={{ margin: 0 }}>חיבור המשפחה</h2>
      <span className="st-mut">אם הוספת את {firstName} בעצמך, שלח להורה קישור אישי. ההורה נכנס ומקבל את אותו כרטיס, בלי ליצור שחקן כפול. הקישור טוב לשימוש אחד, ל-14 יום.</span>
      {!link ? (
        <button type="button" className="st-btn line" disabled={state === 'busy'} onClick={make}>{state === 'busy' ? 'יוצר…' : 'יצירת קישור אישי להורה'}</button>
      ) : (
        <>
          <input readOnly dir="ltr" value={link} onFocus={(e) => e.currentTarget.select()} style={{ font: 'inherit', fontSize: 14, padding: 10, borderRadius: 12, border: '1px solid var(--st-line)', background: 'rgba(255,255,255,.05)', color: 'var(--st-ink)' }} />
          <div className="st-actions">
            <a className="st-btn" href={`https://wa.me/?text=${encodeURIComponent(text)}`} target="_blank" rel="noopener noreferrer"><Icon name="whatsapp" size={16} /> שליחה בוואטסאפ</a>
            <button type="button" className="st-btn line" onClick={async () => {
              try {
                await navigator.clipboard.writeText(link);
                setCopied(true);
              } catch {
                setCopied(false);
              }
            }}>{copied ? 'הועתק' : 'העתקה'}</button>
          </div>
        </>
      )}
      <ErrorLine text={error} />
    </section>
  );
}
