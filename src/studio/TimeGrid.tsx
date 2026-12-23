import { useEffect, useState, type ReactNode } from 'react';
import { ModalFrame } from '../components/ModalFrame';
import { Icon } from '../components/Icon';
import { addDays, fmtTime, sameDay, startOfWeek } from './data';
import { intlLocale } from '../i18n/format';
import { tx } from '../i18n';

export type GridItem = {
  id: string; at: string; end?: string; title: string; sub?: string;
  /** colour and icon: team (sky, shield), solo (violet, whistle), game (gold, multi-sport ball), other (grey, star), own (gold, a club's session) */
  kind: 'solo' | 'team' | 'game' | 'other' | 'own'; fixed?: boolean; cancelled?: boolean; badge?: string;
  /** the family added it themselves: dashed frame */
  mine?: boolean;
};
const kindIcon = { solo: 'whistle', team: 'shield', game: 'sports', other: 'star', own: 'whistle' } as const;

const HOUR = 48; // px per hour
const SLOT = 30; // minutes per tap target

function useWide() {
  const q = '(min-width: 720px)';
  const [wide, setWide] = useState(() => typeof window !== 'undefined' && !!window.matchMedia?.(q).matches);
  useEffect(() => {
    const m = window.matchMedia?.(q);
    if (!m) return;
    const on = () => setWide(m.matches);
    m.addEventListener('change', on);
    return () => m.removeEventListener('change', on);
  }, []);
  return wide;
}

const mins = (d: Date) => d.getHours() * 60 + d.getMinutes();
const pad = (n: number) => String(n).padStart(2, '0');
const hhmm = (m: number) => `${pad(Math.floor(m / 60))}:${pad(m % 60)}`;

/** True when an item on the board sits over (part of) the half hour that starts at minute m. */
function covered(list: GridItem[], m: number) {
  return list.some((x) => {
    const s = new Date(x.at);
    const e = x.end ? new Date(x.end) : new Date(s.getTime() + 3600000);
    const from = mins(s);
    const until = Math.max(sameDay(s, e) ? mins(e) : 24 * 60, from + (26 / HOUR) * 60); // items are at least 26px tall
    return from < m + SLOT && until > m;
  });
}

/** Side by side lanes for items that overlap in one day. */
function lanes(list: GridItem[]) {
  const out = new Map<string, { lane: number; of: number }>();
  const sorted = [...list].sort((a, b) => (a.at < b.at ? -1 : 1));
  let group: { id: string; lane: number }[] = [];
  let ends: number[] = [];
  let groupEnd = -1;
  const flush = () => { const of = Math.max(1, ends.length); group.forEach((g) => out.set(g.id, { lane: g.lane, of })); group = []; ends = []; };
  for (const x of sorted) {
    const s = new Date(x.at).getTime();
    const e = x.end ? new Date(x.end).getTime() : s + 3600000;
    if (s >= groupEnd) { flush(); groupEnd = -1; }
    let lane = ends.findIndex((t) => t <= s);
    if (lane < 0) { lane = ends.length; ends.push(e); } else ends[lane] = e;
    group.push({ id: x.id, lane });
    groupEnd = Math.max(groupEnd, e);
  }
  flush();
  return out;
}

/**
 * The calendar as a board of hours. Tap an empty half hour to add something at that time, tap an
 * item to open it. Seven columns on a wide screen; on a phone a strip of days and one day at a time.
 */
export function TimeGrid({ start, items, onStart, onPick, onSlot, allowPast, emptyText }: {
  start: Date; items: GridItem[]; onStart: (d: Date) => void; onPick: (id: string) => void;
  onSlot?: (at: Date) => void; allowPast?: boolean; emptyText?: string;
}) {
  const wide = useWide();
  const days = Array.from({ length: 7 }, (_, i) => addDays(start, i));
  const thisWeek = startOfWeek().getTime() === start.getTime();
  const inWeek = items.filter((x) => { const t = new Date(x.at); return t >= start && t < addDays(start, 7); });
  const [day, setDay] = useState(0);
  useEffect(() => {
    // today in this week, otherwise the first day that has something
    const t = days.findIndex((d) => sameDay(d, new Date()));
    const f = days.findIndex((d) => inWeek.some((x) => sameDay(new Date(x.at), d)));
    setDay(t >= 0 ? t : f >= 0 ? f : 0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [start.getTime()]);
  const shown = wide ? days : [days[day]];
  // hours: 07-22 by default, wider when something falls outside
  let from = 7 * 60, to = 22 * 60;
  inWeek.forEach((x) => {
    const s = new Date(x.at);
    const e = x.end ? new Date(x.end) : new Date(s.getTime() + 3600000);
    from = Math.min(from, Math.floor(mins(s) / 60) * 60);
    to = Math.max(to, sameDay(s, e) ? Math.ceil(mins(e) / 60) * 60 : 24 * 60);
  });
  const hours = Array.from({ length: (to - from) / 60 }, (_, i) => from + i * 60);
  const slots = Array.from({ length: (to - from) / SLOT }, (_, i) => from + i * SLOT);
  const now = new Date();
  const end = addDays(start, 6);
  const label = `${start.toLocaleDateString(intlLocale(), { day: 'numeric', month: 'numeric' })} – ${end.toLocaleDateString(intlLocale(), { day: 'numeric', month: 'numeric' })}`;
  return (
    <section className="st-card st-tg-card" style={{ display: 'grid', gap: 10 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <button type="button" className="st-btn line" style={{ minHeight: 36, width: 40, padding: 0 }} aria-label={tx('studio.TimeGrid.0')} onClick={() => onStart(addDays(start, -7))}><span style={{ display: 'inline-flex', transform: 'scaleX(-1)' }}><Icon name="chevron" size={18} /></span></button>
        <b style={{ flex: 1, textAlign: 'center' }}>{thisWeek ? tx('studio.TimeGrid.1') : label}{thisWeek && <span className="st-mut" style={{ fontWeight: 400 }}> · {label}</span>}</b>
        <button type="button" className="st-btn line" style={{ minHeight: 36, width: 40, padding: 0 }} aria-label={tx('studio.TimeGrid.2')} onClick={() => onStart(addDays(start, 7))}><Icon name="chevron" size={18} /></button>
      </div>
      {!thisWeek && <button type="button" className="st-btn plain" style={{ minHeight: 30, justifySelf: 'center' }} onClick={() => onStart(startOfWeek())}>{tx('studio.TimeGrid.3')}</button>}
      {!wide && (
        <div className="st-tg-strip" role="tablist" aria-label={tx('studio.TimeGrid.4')}>
          {days.map((d, i) => {
            const n = inWeek.filter((x) => sameDay(new Date(x.at), d)).length;
            return (
              <button key={i} type="button" role="tab" aria-selected={day === i} className={`${day === i ? 'on' : ''}${sameDay(d, now) ? ' today' : ''}`} onClick={() => setDay(i)}>
                <small>{d.toLocaleDateString(intlLocale(), { weekday: 'short' })}</small>
                <b>{d.getDate()}</b>
                <i className={n ? 'dot' : 'dot none'} aria-label={n ? tx('studio.TimeGrid.5', { v0: n }) : tx('studio.TimeGrid.6')} />
              </button>
            );
          })}
        </div>
      )}
      {onSlot && <span className="st-mut" style={{ fontSize: 13, textAlign: 'center' }}>{tx('studio.TimeGrid.7')}</span>}
      <div className="st-tg" style={{ ['--cols' as string]: shown.length }}>
        {wide && (
          <div className="st-tg-head">
            <span />
            {shown.map((d) => (
              <span key={d.toISOString()} className={sameDay(d, now) ? 'on' : ''}>
                <small>{d.toLocaleDateString(intlLocale(), { weekday: 'short' })}</small> <b>{d.getDate()}</b>
              </span>
            ))}
          </div>
        )}
        <div className="st-tg-body" style={{ height: hours.length * HOUR }}>
          <div className="st-tg-hours" aria-hidden="true">
            {hours.map((h) => <span key={h} style={{ top: ((h - from) / 60) * HOUR }}>{hhmm(h)}</span>)}
          </div>
          {shown.map((d) => {
            const list = inWeek.filter((x) => sameDay(new Date(x.at), d));
            const lane = lanes(list);
            const dayName = d.toLocaleDateString(intlLocale(), { weekday: 'long', day: 'numeric', month: 'numeric' });
            return (
              <div key={d.toISOString()} className={sameDay(d, now) ? 'st-tg-col on' : 'st-tg-col'}>
                {hours.map((h) => <i key={h} className="st-tg-line" style={{ top: ((h - from) / 60) * HOUR }} />)}
                {onSlot && slots.map((m) => {
                  const at = new Date(d);
                  at.setHours(0, m, 0, 0);
                  const past = at.getTime() + SLOT * 60000 <= now.getTime();
                  if (past && !allowPast) return null;
                  // a slot under an event can't be clicked or seen: leave it out (WCAG 2.5.8)
                  if (covered(list, m)) return null;
                  return (
                    <button key={m} type="button" className="st-tg-slot" style={{ top: ((m - from) / 60) * HOUR, height: (SLOT / 60) * HOUR }}
                      aria-label={tx('studio.TimeGrid.8', { v0: dayName, v1: hhmm(m) })} onClick={() => onSlot(at)}>
                      <span>+ {hhmm(m)}</span>
                    </button>
                  );
                })}
                {sameDay(d, now) && mins(now) >= from && mins(now) < to && <i className="st-tg-now" style={{ top: ((mins(now) - from) / 60) * HOUR }} />}
                {list.map((x) => {
                  const s = new Date(x.at);
                  const e = x.end ? new Date(x.end) : new Date(s.getTime() + 3600000);
                  const top = ((mins(s) - from) / 60) * HOUR;
                  const len = Math.max(26, ((sameDay(s, e) ? mins(e) - mins(s) : to - mins(s)) / 60) * HOUR - 2);
                  const l = lane.get(x.id) ?? { lane: 0, of: 1 };
                  return (
                    <button key={x.id} data-id={x.id} type="button" className={`st-tg-ev ${x.kind}${x.mine ? ' mine' : ''}${x.cancelled ? ' off' : ''}`}
                      style={{ top, height: len, insetInlineStart: `calc(${(l.lane / l.of) * 100}% + 2px)`, width: `calc(${100 / l.of}% - 4px)` }}
                      onClick={() => onPick(x.id)}>
                      <span className="st-num" style={{ display: 'flex', alignItems: 'center', gap: 4 }}><Icon name={kindIcon[x.kind]} size={11} />{fmtTime(x.at)}</span>
                      <b>{x.title}</b>
                      {len > 60 && x.sub && <small>{x.sub}</small>}
                      {(x.fixed || x.cancelled || x.badge) && len > 44 && (
                        <span style={{ display: 'flex', gap: 3, flexWrap: 'wrap' }}>
                          {x.fixed && <span className="st-wk-tag">{tx('studio.TimeGrid.10')}</span>}
                          {x.cancelled && <span className="st-wk-tag red">{tx('studio.TimeGrid.11')}</span>}
                          {x.badge && <span className="st-wk-tag">{x.badge}</span>}
                        </span>
                      )}
                      {x.cancelled && len <= 44 && <span className="st-sr">{tx('a11y.cancelled')}</span>}
                    </button>
                  );
                })}
              </div>
            );
          })}
        </div>
      </div>
      {inWeek.length === 0 && emptyText && <span className="st-mut" style={{ textAlign: 'center' }}>{emptyText}</span>}
    </section>
  );
}

/** A bottom sheet (a centred dialog on a wide screen). */
export function Sheet({ title, onClose, children }: { title: ReactNode; onClose: () => void; children: ReactNode }) {
  return (
    <ModalFrame label={typeof title === 'string' ? title : undefined} onClose={onClose}>
      <div className="st-tg-sheet" onClick={(e) => e.stopPropagation()}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <b className="grow" style={{ fontSize: 17 }}>{title}</b>
          <button type="button" className="st-btn plain" aria-label={tx('studio.TimeGrid.12')} onClick={onClose}><Icon name="close" size={18} /></button>
        </div>
        {children}
      </div>
    </ModalFrame>
  );
}

/** "2026-12-03" and "17:30" for date / time inputs, in local time. */
export const dateInput = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const timeInput = (d: Date) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;
