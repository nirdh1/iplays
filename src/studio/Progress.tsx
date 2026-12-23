import { measurementSeries, devKinds, type DevEntry } from './data';
import { Empty } from './ui';
import { intlLocale } from '../i18n/format';

/** One small line chart per measurement: the child compared only with themself. */
export function MeasurementCharts({ entries }: { entries: DevEntry[] }) {
  const series = measurementSeries(entries);
  if (!series.length) return <Empty>עדיין אין מדידות</Empty>;
  return (
    <div style={{ display: 'grid', gap: 10, gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))' }}>
      {series.map((s) => {
        const W = 260, H = 90, pad = 10;
        const vals = s.pts.map((p) => p.measured_value!);
        const min = Math.min(...vals), max = Math.max(...vals), span = max - min || 1;
        // For "lower is better" (times) the chart is flipped so improvement always goes up.
        const y = (v: number) => {
          const t = (v - min) / span;
          return pad + (s.lowerBetter ? t : 1 - t) * (H - pad * 2);
        };
        const x = (i: number) => (vals.length === 1 ? W / 2 : pad + (i / (vals.length - 1)) * (W - pad * 2));
        const d = vals.map((v, i) => `${x(i)},${y(v)}`).join(' ');
        return (
          <div key={s.title} className="st-card" style={{ padding: 12 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
              <b>{s.title}</b>
              {s.improved && <span className="st-tag green">השתפר</span>}
            </div>
            <svg viewBox={`0 0 ${W} ${H}`} width="100%" height={H} role="img" aria-label={`${s.title}: מ-${s.first} ל-${s.last} ${s.unit}`} style={{ direction: 'ltr' }}>
              <polyline fill="none" stroke="var(--st-vio)" strokeWidth={3} strokeLinejoin="round" points={d} />
              {vals.map((v, i) => (
                <circle key={i} cx={x(i)} cy={y(v)} r={v === s.best ? 5 : 3.5} fill={v === s.best ? 'var(--st-navy)' : 'var(--st-vio)'} />
              ))}
            </svg>
            <div className="st-mut">
              אחרון {s.last} {s.unit} · שיא אישי {s.best} {s.unit} · {s.pts.length} מדידות
            </div>
          </div>
        );
      })}
    </div>
  );
}

export function DevList({ entries, kinds, onAchieve }: { entries: DevEntry[]; kinds: DevEntry['kind'][]; onAchieve?: (e: DevEntry) => void }) {
  const list = entries.filter((e) => kinds.includes(e.kind));
  if (!list.length) return <Empty>אין עדיין רשומות</Empty>;
  return (
    <>
      {list.map((e) => (
        <div key={e.id} className="st-row" style={{ alignItems: 'flex-start' }}>
          <span className="st-tag">{devKinds[e.kind]}</span>
          <span className="grow">
            <b>{e.title}</b>
            {e.visibility === 'staff' && <span className="st-tag amber" style={{ marginInlineStart: 6 }}>פנימי</span>}
            {e.notes && <div className="st-mut" style={{ whiteSpace: 'pre-wrap' }}>{e.notes}</div>}
          </span>
          {e.kind === 'goal' && e.achieved_at ? (
            <button type="button" className="st-tag gold" style={{ border: 0, cursor: onAchieve ? 'pointer' : 'default' }} disabled={!onAchieve} onClick={() => onAchieve?.(e)} title={onAchieve ? 'ביטול הסימון' : undefined}>הושג ✓</button>
          ) : e.kind === 'goal' && onAchieve ? (
            <button type="button" className="st-toggle" style={{ minHeight: 32 }} onClick={() => onAchieve(e)}>סמן שהושג</button>
          ) : (
            <span className="st-mut" style={{ whiteSpace: 'nowrap' }}>{new Date(e.recorded_at).toLocaleDateString(intlLocale())}</span>
          )}
        </div>
      ))}
    </>
  );
}
