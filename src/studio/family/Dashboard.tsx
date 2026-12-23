import { useEffect, useState } from 'react';
import { Icon } from '../../components/Icon';
import { Ring } from '../ui';
import { measurementSeries, playerSummary, type Child, type DevEntry, type HomeTask, type Summary } from '../data';
import { tx } from '../../i18n';

/** Opening summary for a parent or player: training done, progress in tests, goals reached. Only this player's own figures. */
export function PlayerDashboard({ child, dev, tasks }: { child: Child; dev: DevEntry[] | null; tasks: HomeTask[] | null }) {
  const [sum, setSum] = useState<Summary | null>(null);
  useEffect(() => {
    setSum(null);
    playerSummary(child.player_id).then(setSum).catch(() => setSum({ attended: 0, past_sessions: 0, streak: 0 }));
  }, [child.player_id]);

  const series = measurementSeries(dev ?? []);
  const improved = series.filter((s) => s.improved);
  const pbs = series.reduce((n, s) => {
    let best = s.pts[0]?.measured_value ?? 0;
    let c = 0;
    s.pts.slice(1).forEach((p) => {
      const v = p.measured_value!;
      if (s.lowerBetter ? v < best : v > best) { c++; best = v; }
    });
    return n + c;
  }, 0);
  const top = improved
    .map((s) => ({ s, pct: Math.abs((s.last - s.first) / (s.first || 1)) * 100 }))
    .sort((a, b) => b.pct - a.pct).slice(0, 3);
  const goals = (dev ?? []).filter((d) => d.kind === 'goal');
  const reached = goals.filter((g) => g.achieved_at);
  const doneTasks = (tasks ?? []).filter((t) => t.done).length;
  const rate = sum && sum.past_sessions ? Math.round((sum.attended / sum.past_sessions) * 100) : null;
  const who = child.is_self ? tx('studio.family.Dashboard.0') : tx('studio.family.Dashboard.1', { v0: child.first_name });

  return (
    <section className="st-hero vio" style={{ display: 'grid', gap: 14 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
        <Ring value={rate != null ? rate / 100 : 0} size={96} color="var(--st-sky)">
          <b className="st-num" style={{ fontSize: 30 }}>{sum ? sum.attended : '–'}</b>
          <span className="st-k" style={{ fontSize: 11 }}>{tx('studio.family.Dashboard.2')}</span>
        </Ring>
        <div style={{ display: 'grid', gap: 4, flex: 1 }}>
          <small>{tx('studio.family.Dashboard.3')}{' '}{who}</small>
          <b style={{ fontSize: 19, fontWeight: 800, lineHeight: 1.25 }}>
            {rate != null ? <><span className="st-num" style={{ fontSize: 24 }}>{rate}%</span>{' '}{tx('studio.family.Dashboard.4')}</> : tx('studio.family.Dashboard.5')}
          </b>
          {sum && sum.streak > 1 && <span className="st-tag gold" style={{ justifySelf: 'start' }}><Icon name="bolt" size={13} />{' '}{tx('studio.family.Dashboard.6')}{' '}{sum.streak}{' '}{tx('studio.family.Dashboard.2')}</span>}
        </div>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: 6 }}>
        <Tile value={series.length ? `${improved.length}/${series.length}` : '–'} label={tx('studio.family.Dashboard.7')} />
        <Tile value={String(pbs)} label={tx('studio.family.Dashboard.8')} gold={pbs > 0} />
        <Tile value={goals.length ? `${reached.length}/${goals.length}` : '–'} label={tx('studio.family.Dashboard.9')} />
        <Tile value={tasks && tasks.length ? `${doneTasks}/${tasks.length}` : '–'} label={tx('studio.family.Dashboard.10')} />
      </div>
      {top.length > 0 && (
        <div style={{ display: 'grid', gap: 8, borderTop: '1px solid rgba(255,255,255,.12)', paddingTop: 12 }}>
          <span className="st-k" style={{ color: '#c3aeff' }}>{tx('studio.family.Dashboard.11')}</span>
          {top.map(({ s, pct }) => (
            <a key={s.title} href="#studio/family/card" style={{ display: 'flex', alignItems: 'center', gap: 10, color: '#fff', textDecoration: 'none' }}>
              <span style={{ flex: 1 }}>{s.title}</span>
              <span className="st-num st-mut" style={{ fontSize: 16 }} dir="ltr">{s.first} → <b style={{ color: '#fff' }}>{s.last}</b> {s.unit}</span>
              <span className="st-tag sky" dir="ltr">▲ {pct < 10 ? pct.toFixed(1) : Math.round(pct)}%</span>
            </a>
          ))}
        </div>
      )}
      {reached.length > 0 && (
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          {reached.slice(0, 3).map((g) => <span key={g.id} className="st-tag gold"><Icon name="trophy" size={13} /> {g.title}</span>)}
        </div>
      )}
    </section>
  );
}

function Tile({ value, label, gold }: { value: string; label: string; gold?: boolean }) {
  return (
    <div style={{ background: 'rgba(0,0,0,.25)', borderRadius: 14, padding: '10px 6px', display: 'grid', gap: 2, justifyItems: 'center', textAlign: 'center' }}>
      <b className="st-num" style={{ fontSize: 22, color: gold ? 'var(--st-gold)' : '#fff' }}>{value}</b>
      <span style={{ fontSize: 11, color: '#c9cfea', lineHeight: 1.2 }}>{label}</span>
    </div>
  );
}
