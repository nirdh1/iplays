import { useState } from 'react';
import { Icon } from '../../components/Icon';
import { ErrorLine } from '../ui';
import { EVENT_KINDS, friendly, offeredKind, removeEvent, saveEvent, toneOf, type Child, type EventKind, type PlayerEvent } from '../data';
import { dateInput, timeInput } from '../TimeGrid';

const MINUTES = [30, 45, 60, 75, 90, 120, 150, 180];
const kindIcons = { team: 'shield', solo: 'whistle', game: 'sports', other: 'star' } as const;

/**
 * Add or edit one of the player's own calendar items (an extra training, gym, a game with
 * friends). Only the family sees these; the coach and the team do not.
 */
export function EventForm({ kids, child, at, ev, onDone }: {
  kids: Child[]; child: string | null; at?: Date; ev?: PlayerEvent; onDone: () => void;
}) {
  const start = ev ? new Date(ev.starts_at) : at ?? new Date();
  const len = ev ? Math.round((new Date(ev.ends_at).getTime() - start.getTime()) / 60000) : 60;
  const [f, setF] = useState({
    player: ev?.player_id ?? child ?? kids[0]?.player_id ?? '',
    kind: offeredKind(ev?.kind ?? 'private') as EventKind,
    title: ev?.title ?? '',
    date: dateInput(start), time: timeInput(start), minutes: len,
    venue: ev?.venue ?? '', note: ev?.note ?? '',
  });
  const [busy, setBusy] = useState(false);
  const [ask, setAsk] = useState(false);
  const [error, setError] = useState('');
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) =>
    setF((o) => ({ ...o, [k]: typeof o[k] === 'number' ? Number(e.target.value) : e.target.value }));
  const kindLabel = EVENT_KINDS.find((k) => k.id === f.kind)?.label ?? '';
  return (
    <form className="st-form" onSubmit={async (e) => {
      e.preventDefault();
      setError('');
      const s = new Date(`${f.date}T${f.time}`);
      const title = f.title.trim() || kindLabel;
      if (!f.player || !Number.isFinite(s.getTime())) return setError('יש לבחור שחקן, תאריך ושעה');
      if (title.length < 2) return setError('יש לכתוב שם קצר');
      setBusy(true);
      try {
        await saveEvent({ id: ev?.id ?? null, player: ev ? null : f.player, kind: f.kind, title, starts: s, minutes: f.minutes, venue: f.venue.trim(), note: f.note.trim() });
        onDone();
      } catch (x) {
        setError(friendly(x));
        setBusy(false);
      }
    }}>
      {!ev && kids.length > 1 && (
        <div style={{ display: 'grid', gap: 6 }}>
          <b style={{ fontSize: 14 }}>למי</b>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            {kids.map((k) => (
              <button key={k.player_id} type="button" className={f.player === k.player_id ? 'st-toggle on' : 'st-toggle'} aria-pressed={f.player === k.player_id}
                onClick={() => setF((o) => ({ ...o, player: k.player_id }))}>{k.is_self ? 'אני' : k.first_name}</button>
            ))}
          </div>
        </div>
      )}
      <div style={{ display: 'grid', gap: 6 }}>
        <b style={{ fontSize: 14 }}>סוג</b>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
          {EVENT_KINDS.map((k) => (
            <button key={k.id} type="button" className={`st-kind ${toneOf(k.id)}`} aria-pressed={f.kind === k.id}
              style={{ minHeight: 40, padding: '0 12px', fontSize: 14, cursor: 'pointer', border: f.kind === k.id ? '2px solid currentColor' : '2px solid transparent', opacity: f.kind === k.id ? 1 : 0.75 }}
              onClick={() => setF((o) => ({ ...o, kind: k.id }))}><Icon name={kindIcons[toneOf(k.id)]} size={14} /> {k.label}</button>
          ))}
        </div>
      </div>
      <label>שם<input maxLength={80} placeholder={f.kind === 'team' ? 'אימון קבוצה' : f.kind === 'game' ? 'משחק עם חברים' : f.kind === 'other' ? 'חדר כושר' : 'אימון ריצה'} value={f.title} onChange={set('title')} /></label>
      <div className="st-grid2">
        <label>תאריך<input type="date" value={f.date} onChange={set('date')} /></label>
        <label>שעה<input type="time" value={f.time} onChange={set('time')} /></label>
      </div>
      <div className="st-grid2">
        <label>משך<select value={f.minutes} onChange={set('minutes')}>
          {[...new Set([...MINUTES, f.minutes])].sort((a, b) => a - b).map((m) => <option key={m} value={m}>{m < 60 || m % 60 ? `${m} דק׳` : m === 60 ? 'שעה' : `${m / 60} שעות`}</option>)}
        </select></label>
        <label>מקום (לא חובה)<input maxLength={120} placeholder="פארק הירקון" value={f.venue} onChange={set('venue')} /></label>
      </div>
      <label>הערה (לא חובה)<input maxLength={300} value={f.note} onChange={set('note')} /></label>
      <span className="st-mut" style={{ fontSize: 13 }}><Icon name="lock" size={13} /> רק המשפחה רואה את זה. המאמן והקבוצה לא רואים.</span>
      <div className="st-actions">
        <button className="st-btn" disabled={busy}>{busy ? 'שומר…' : ev ? 'שמירה' : 'הוספה ליומן'}</button>
        <button type="button" className="st-btn plain" onClick={onDone}>ביטול</button>
      </div>
      {ev && (!ask ? (
        <button type="button" className="st-btn plain" style={{ color: '#ff8f9a', justifySelf: 'start' }} onClick={() => setAsk(true)}><Icon name="trash" size={16} /> מחיקה מהיומן</button>
      ) : (
        <div className="st-actions">
          <button type="button" className="st-btn" style={{ background: 'var(--st-red)' }} disabled={busy} onClick={async () => {
            setBusy(true);
            try { await removeEvent(ev.id); onDone(); } catch (x) { setError(friendly(x)); setBusy(false); }
          }}>למחוק?</button>
          <button type="button" className="st-btn plain" onClick={() => setAsk(false)}>חזרה</button>
        </div>
      ))}
      <ErrorLine text={error} />
    </form>
  );
}
