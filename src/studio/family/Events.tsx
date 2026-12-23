import { useState } from 'react';
import { Icon } from '../../components/Icon';
import { ErrorLine } from '../ui';
import { EVENT_KINDS, friendly, offeredKind, removeEvent, saveEvent, toneOf, type Child, type EventKind, type PlayerEvent } from '../data';
import { dateInput, timeInput } from '../TimeGrid';
import { tx } from '../../i18n';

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
      if (!f.player || !Number.isFinite(s.getTime())) return setError(tx('studio.family.Events.0'));
      if (title.length < 2) return setError(tx('studio.family.Events.1'));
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
          <b style={{ fontSize: 14 }}>{tx('studio.family.Events.2')}</b>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            {kids.map((k) => (
              <button key={k.player_id} type="button" className={f.player === k.player_id ? 'st-toggle on' : 'st-toggle'} aria-pressed={f.player === k.player_id}
                onClick={() => setF((o) => ({ ...o, player: k.player_id }))}>{k.is_self ? tx('studio.family.Events.3') : k.first_name}</button>
            ))}
          </div>
        </div>
      )}
      <div style={{ display: 'grid', gap: 6 }}>
        <b style={{ fontSize: 14 }}>{tx('studio.family.Events.4')}</b>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
          {EVENT_KINDS.map((k) => (
            <button key={k.id} type="button" className={`st-kind ${toneOf(k.id)}`} aria-pressed={f.kind === k.id}
              style={{ minHeight: 40, padding: '0 12px', fontSize: 14, cursor: 'pointer', border: f.kind === k.id ? '2px solid currentColor' : '2px solid transparent', opacity: f.kind === k.id ? 1 : 0.75 }}
              onClick={() => setF((o) => ({ ...o, kind: k.id }))}><Icon name={kindIcons[toneOf(k.id)]} size={14} /> {k.label}</button>
          ))}
        </div>
      </div>
      <label>{tx('studio.family.Events.5')}<input maxLength={80} placeholder={f.kind === 'team' ? tx('studio.family.Events.6') : f.kind === 'game' ? tx('studio.family.Events.7') : f.kind === 'other' ? tx('studio.family.Events.8') : tx('studio.family.Events.9')} value={f.title} onChange={set('title')} /></label>
      <div className="st-grid2">
        <label>{tx('studio.family.Events.10')}<input type="date" value={f.date} onChange={set('date')} /></label>
        <label>{tx('studio.family.Events.11')}<input type="time" value={f.time} onChange={set('time')} /></label>
      </div>
      <div className="st-grid2">
        <label>{tx('studio.family.Events.12')}<select value={f.minutes} onChange={set('minutes')}>
          {[...new Set([...MINUTES, f.minutes])].sort((a, b) => a - b).map((m) => <option key={m} value={m}>{m < 60 || m % 60 ? tx('studio.family.Events.13', { v0: m }) : m === 60 ? tx('studio.family.Events.11') : tx('studio.family.Events.14', { v0: m / 60 })}</option>)}
        </select></label>
        <label>{tx('studio.family.Events.15')}<input maxLength={120} placeholder={tx('studio.family.Events.16')} value={f.venue} onChange={set('venue')} /></label>
      </div>
      <label>{tx('studio.family.Events.17')}<input maxLength={300} value={f.note} onChange={set('note')} /></label>
      <span className="st-mut" style={{ fontSize: 13 }}><Icon name="lock" size={13} />{' '}{tx('studio.family.Events.18')}</span>
      <div className="st-actions">
        <button className="st-btn" disabled={busy}>{busy ? tx('studio.family.Events.19') : ev ? tx('studio.family.Events.20') : tx('studio.family.Events.21')}</button>
        <button type="button" className="st-btn plain" onClick={onDone}>{tx('studio.family.Events.22')}</button>
      </div>
      {ev && (!ask ? (
        <button type="button" className="st-btn plain" style={{ color: '#ff8f9a', justifySelf: 'start' }} onClick={() => setAsk(true)}><Icon name="trash" size={16} />{' '}{tx('studio.family.Events.23')}</button>
      ) : (
        <div className="st-actions">
          <button type="button" className="st-btn" style={{ background: 'var(--st-red)' }} disabled={busy} onClick={async () => {
            setBusy(true);
            try { await removeEvent(ev.id); onDone(); } catch (x) { setError(friendly(x)); setBusy(false); }
          }}>{tx('studio.family.Events.24')}</button>
          <button type="button" className="st-btn plain" onClick={() => setAsk(false)}>{tx('studio.family.Events.25')}</button>
        </div>
      ))}
      <ErrorLine text={error} />
    </form>
  );
}
