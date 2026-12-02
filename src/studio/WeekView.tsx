import { Icon } from '../components/Icon';
import { addDays, fmtTime, sameDay, startOfWeek } from './data';

export type WeekItem = {
  id: string; at: string; title: string; sub?: string;
  kind: 'solo' | 'team'; fixed?: boolean; cancelled?: boolean; badge?: string;
};

/** One week, Sunday to Saturday. Columns on a wide screen, one row per day on a phone. */
export function WeekView({ start, items, onStart, onPick, emptyText }: {
  start: Date; items: WeekItem[]; onStart: (d: Date) => void; onPick?: (id: string) => void; emptyText?: string;
}) {
  const days = Array.from({ length: 7 }, (_, i) => addDays(start, i));
  const thisWeek = startOfWeek().getTime() === start.getTime();
  const end = addDays(start, 6);
  const label = `${start.toLocaleDateString('he-IL', { day: 'numeric', month: 'numeric' })} – ${end.toLocaleDateString('he-IL', { day: 'numeric', month: 'numeric' })}`;
  const inWeek = items.filter((x) => { const t = new Date(x.at); return t >= start && t < addDays(start, 7); });
  return (
    <section className="st-card" style={{ display: 'grid', gap: 10 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <button type="button" className="st-btn line" style={{ minHeight: 36, width: 40, padding: 0 }} aria-label="השבוע הקודם" onClick={() => onStart(addDays(start, -7))}><span style={{ display: 'inline-flex', transform: 'scaleX(-1)' }}><Icon name="chevron" size={18} /></span></button>
        <b style={{ flex: 1, textAlign: 'center' }}>{thisWeek ? 'השבוע' : label}{thisWeek && <span className="st-mut" style={{ fontWeight: 400 }}> · {label}</span>}</b>
        <button type="button" className="st-btn line" style={{ minHeight: 36, width: 40, padding: 0 }} aria-label="השבוע הבא" onClick={() => onStart(addDays(start, 7))}><Icon name="chevron" size={18} /></button>
      </div>
      {!thisWeek && <button type="button" className="st-btn plain" style={{ minHeight: 30, justifySelf: 'center' }} onClick={() => onStart(startOfWeek())}>חזרה להשבוע</button>}
      <div className="st-wk">
        {days.map((d) => {
          const list = inWeek.filter((x) => sameDay(new Date(x.at), d)).sort((a, b) => (a.at < b.at ? -1 : 1));
          const today = sameDay(d, new Date());
          return (
            <div key={d.toISOString()} className={today ? 'st-wk-day on' : 'st-wk-day'}>
              <div className="st-wk-head">
                <b>{d.toLocaleDateString('he-IL', { weekday: 'short' })}</b>
                <span>{d.getDate()}</span>
              </div>
              <div className="st-wk-list">
                {list.length === 0 ? <span className="st-wk-none">—</span> : list.map((x) => (
                  <button key={x.id} type="button" className={`st-wk-ev ${x.kind}${x.cancelled ? ' off' : ''}`} onClick={() => onPick?.(x.id)} disabled={!onPick}>
                    <span className="st-num">{fmtTime(x.at)}</span>
                    <b>{x.title}</b>
                    {x.sub && <small>{x.sub}</small>}
                    <span style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                      {x.fixed && <span className="st-wk-tag">קבוע</span>}
                      {x.cancelled && <span className="st-wk-tag red">בוטל</span>}
                      {x.badge && <span className="st-wk-tag">{x.badge}</span>}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          );
        })}
      </div>
      {inWeek.length === 0 && emptyText && <span className="st-mut" style={{ textAlign: 'center' }}>{emptyText}</span>}
    </section>
  );
}
