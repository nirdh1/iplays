import { useState } from 'react';
import { Icon } from '../../components/Icon';
import { ErrorLine } from '../ui';
import { addTrainee, friendly, type Business } from '../data';

/** The coach types a child in by name. The family can join later with a personal link from the child's card. */
export function AddTrainee({ business, startOpen = false }: { business: Business; startOpen?: boolean }) {
  const [open, setOpen] = useState(startOpen);
  const [f, setF] = useState({ first: '', last: '', year: '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  if (!open) {
    return (
      <button type="button" className="st-btn line" style={{ margin: '10px 0 2px', width: '100%' }} onClick={() => setOpen(true)}>
        <Icon name="plus" size={18} /> הוספת שחקן
      </button>
    );
  }
  return (
    <form className="st-form" style={{ background: 'var(--st-bg)', borderRadius: 16, padding: 12, margin: '10px 0' }} onSubmit={async (e) => {
      e.preventDefault();
      const y = f.year.trim() === '' ? null : Number(f.year);
      if (!f.first.trim()) return setError('צריך שם פרטי');
      if (y !== null && (!Number.isInteger(y) || y < 2000 || y > 2030)) return setError('שנת לידה לא תקינה');
      setBusy(true);
      setError('');
      try {
        const id = await addTrainee(business.id, f.first.trim(), f.last.trim(), y);
        window.location.hash = `studio/coach/trainees/${id}`;
      } catch (x) {
        setError(friendly(x));
        setBusy(false);
      }
    }}>
      <b>שחקן חדש</b>
      <div className="st-grid2">
        <label>שם פרטי<input autoFocus maxLength={40} value={f.first} onChange={(e) => setF((o) => ({ ...o, first: e.target.value }))} /></label>
        <label>שם משפחה<input maxLength={40} value={f.last} onChange={(e) => setF((o) => ({ ...o, last: e.target.value }))} /></label>
      </div>
      <label>שנת לידה<input inputMode="numeric" maxLength={4} placeholder="2014" value={f.year} onChange={(e) => setF((o) => ({ ...o, year: e.target.value }))} /></label>
      <small className="st-mut">אחרי השמירה תוכל לרשום טלפון של הורה, מחיר והערות, ולשלוח להורה קישור אישי.</small>
      <ErrorLine text={error} />
      <div className="st-actions">
        <button className="st-btn" disabled={busy}>{busy ? 'שומר…' : 'הוספה'}</button>
        <button type="button" className="st-btn plain" onClick={() => setOpen(false)}>ביטול</button>
      </div>
    </form>
  );
}
