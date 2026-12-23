import { useEffect, useState } from 'react';
import { Icon } from '../../components/Icon';
import { Loading, ErrorLine } from '../ui';
import {
  cohortBands, devFor, measurementSeries, playerSummary, REPORT_PREFIX, setPlayerCard, tasksFor, teamPrivateCount,
  type Band, type Child, type DevEntry, type HomeTask, type Summary,
} from '../data';
import { ReportNotes } from './FamilyShell';
import { FamilyTask, answered } from '../coach/Homework';
import { BodyCard } from './Body';
import { intlLocale } from '../../i18n/format';
import { tx } from '../../i18n';
import { positionLabel } from '../../i18n/positions';
import { textDir } from '../../i18n/format';

const bandText: Record<Band['band'], string> = { top10: tx('studio.family.PlayerCard.0'), top25: tx('studio.family.PlayerCard.1'), top50: tx('studio.family.PlayerCard.2'), progress: '' };
const bandCells: Record<Band['band'], number> = { top10: 3, top25: 3, top50: 2, progress: -1 };

/** The player's own screen: a pro player card. Only the player's own figures, plus anonymous bands. */
export function PlayerCard({ child, onChanged }: { child: Child; onChanged: () => void }) {
  const [dev, setDev] = useState<DevEntry[] | null>(null);
  const [tasks, setTasks] = useState<HomeTask[] | null>(null);
  const [sum, setSum] = useState<Summary | null>(null);
  const [bands, setBands] = useState<Band[]>([]);
  const [mates, setMates] = useState<number | null>(null);
  const [edit, setEdit] = useState(false);
  useEffect(() => {
    devFor(child.player_id).then(setDev).catch(() => setDev([]));
    tasksFor(child.player_id).then(setTasks).catch(() => setTasks([]));
    playerSummary(child.player_id).then(setSum).catch(() => setSum({ attended: 0, past_sessions: 0, streak: 0 }));
    cohortBands(child.player_id).then(setBands).catch(() => setBands([]));
    teamPrivateCount(child.player_id).then(setMates).catch(() => setMates(null));
  }, [child.player_id]);

  const series = measurementSeries(dev ?? []);
  const pbs = series.reduce((n, s) => {
    let best = s.pts[0]?.measured_value ?? 0;
    let c = 0;
    s.pts.slice(1).forEach((p) => {
      const v = p.measured_value!;
      if (s.lowerBetter ? v < best : v > best) { c++; best = v; }
    });
    return n + c;
  }, 0);
  const reports = (dev ?? []).filter((d) => d.kind === 'feedback' && d.visibility === 'family').slice(0, 3);
  const open = (tasks ?? []).filter((t) => !t.done).slice(0, 3);
  const pct = sum && sum.past_sessions ? Math.round((sum.attended / sum.past_sessions) * 100) : null;
  const headline = series[0];
  const meta = [positionLabel(child.position), child.birth_year ? tx('studio.family.PlayerCard.3', { v0: child.birth_year }) : '', child.team_names[0]].filter(Boolean).join(' · ');

  return (
    <div className="st-cols">
      <div>
        <section className="st-pcard st-stripes" style={{ alignItems: 'flex-end' }}>
          <span className="no">{child.shirt_number ?? '·'}</span>
          <div className="who">
            <b>{child.is_self ? tx('studio.family.PlayerCard.4') : `${child.first_name} ${child.last_name}`}</b>
            <span>{meta || tx('studio.family.PlayerCard.5')}</span>
            <span style={{ flex: 1 }} />
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 10 }}>
              {pbs > 0 && <span className="st-tag gold">{pbs === 1 ? tx('studio.family.PlayerCard.6') : tx('studio.family.PlayerCard.7', { v0: pbs })}</span>}
              {sum && sum.streak > 1 && <span className="st-tag" style={{ background: 'rgba(11,20,48,.4)', color: '#fff' }}>{tx('studio.family.PlayerCard.8')}{' '}{sum.streak}</span>}
            </div>
          </div>
          <button type="button" onClick={() => setEdit((e) => !e)} aria-label={tx('studio.family.PlayerCard.9')} style={{ position: 'absolute', top: 12, insetInlineEnd: 12, width: 40, height: 40, borderRadius: 12, border: 0, background: 'rgba(11,20,48,.3)', color: '#fff', display: 'grid', placeItems: 'center', cursor: 'pointer' }}>
            <Icon name="edit" size={18} />
          </button>
        </section>
        {edit && <EditCard child={child} onSaved={() => { setEdit(false); onChanged(); }} />}

        <div className="st-stats">
          <div className="st-stat"><b>{sum ? sum.attended : '–'}</b><small>{tx('studio.family.PlayerCard.10')}</small></div>
          <div className="st-stat"><b>{pct != null ? `${pct}%` : '–'}</b><small>{tx('studio.family.PlayerCard.11')}</small></div>
          <div className="st-stat"><b>{headline ? headline.best : '–'}</b><small>{headline ? tx('studio.family.PlayerCard.12', { v0: headline.title }) : tx('studio.family.PlayerCard.6')}</small></div>
        </div>

        {/* the coach's test results (sprint, juggling...) only when there are some; body metrics are the player's own */}
        {!dev ? <Loading /> : series.map((s) => <SeriesCard key={s.title} s={s} />)}
        <BodyCard playerId={child.player_id} isSelf={!!child.is_self} firstName={child.first_name} />
      </div>

      <div>
        {(bands.some((b) => b.band !== 'progress') || mates != null) && (
          <section className="st-card" style={{ display: 'grid', gap: 12 }}>
            <b style={{ fontSize: 16 }}>{tx('studio.family.PlayerCard.13')}{' '}{child.is_self ? tx('studio.family.PlayerCard.14') : child.first_name} {child.birth_year ? tx('studio.family.PlayerCard.15', { v0: child.birth_year }) : ''}</b>
            {bands.filter((b) => b.band !== 'progress').map((b) => (
              <div key={b.title} style={{ display: 'grid', gap: 6 }}>
                <div className="st-band" aria-hidden="true">
                  {[0, 1, 2, 3].map((k) => <i key={k} className={k === bandCells[b.band] ? 'on' : ''} />)}
                </div>
                <span><b style={{ color: 'var(--st-gold)' }}>{bandText[b.band]}</b>{' '}{tx('studio.family.PlayerCard.16')}{b.title}{tx('studio.family.PlayerCard.17')}{' '}{b.cohort}{' '}{tx('studio.family.PlayerCard.18')}</span>
              </div>
            ))}
            {mates != null && (
              <div style={{ display: 'flex', gap: 8, alignItems: 'center', borderTop: '1px solid var(--st-line)', paddingTop: 10 }}>
                <Icon name="team" size={18} />
                <span className="st-mut">{tx('studio.family.PlayerCard.19')}{' '}{mates}{' '}{tx('studio.family.PlayerCard.20')}</span>
              </div>
            )}
            <small className="st-mut">{tx('studio.family.PlayerCard.21')}</small>
          </section>
        )}

        <section className="st-card" style={{ display: 'grid', gap: 10 }}>
          <b style={{ fontSize: 16 }}>{tx('studio.family.PlayerCard.22')}</b>
          {!tasks ? <Loading /> : open.concat(answered(tasks)).length === 0 ? <span className="st-mut">{tx('studio.family.PlayerCard.23')}</span> : open.concat(answered(tasks)).map((t) => (
            <FamilyTask key={t.id} t={t} onDone={() => tasksFor(child.player_id).then(setTasks).catch(() => undefined)} />
          ))}
        </section>

        {reports.length > 0 && (
          <section className="st-card" style={{ display: 'grid', gap: 12 }}>
            <b style={{ fontSize: 16 }}>{tx('studio.family.PlayerCard.24')}</b>
            {reports.map((r) => (
              <div key={r.id} style={{ display: 'grid', gap: 6, borderTop: '1px solid var(--st-line)', paddingTop: 10 }}>
                <span className="st-mut">{r.title.startsWith(REPORT_PREFIX) ? r.title.slice(REPORT_PREFIX.length + 3) || tx('studio.family.PlayerCard.25') : r.title} · {new Date(r.recorded_at).toLocaleDateString(intlLocale())}</span>
                <ReportNotes notes={r.notes} dark />
              </div>
            ))}
          </section>
        )}
      </div>
    </div>
  );
}

function SeriesCard({ s }: { s: ReturnType<typeof measurementSeries>[number] }) {
  const W = 320, H = 76, pad = 10;
  const vals = s.pts.map((p) => p.measured_value!);
  const min = Math.min(...vals), max = Math.max(...vals), span = max - min || 1;
  const y = (v: number) => {
    const t = (v - min) / span;
    return pad + (s.lowerBetter ? t : 1 - t) * (H - pad * 2);
  };
  const x = (i: number) => (vals.length === 1 ? W / 2 : pad + (i / (vals.length - 1)) * (W - pad * 2));
  const first = s.pts[0], last = s.pts[s.pts.length - 1];
  const date = (iso: string) => new Date(iso).toLocaleDateString(intlLocale(), { month: 'short' });
  const gid = s.title.replace(/[^\p{L}\p{N}]/gu, '');
  return (
    <section className="st-card" style={{ display: 'grid', gap: 8 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
        <b style={{ fontSize: 16 }}>{s.title}</b>
        {s.improved ? <span className="st-tag gold">{tx('studio.family.PlayerCard.26')}</span> : <span className="st-mut">{s.pts.length}{' '}{tx('studio.family.PlayerCard.27')}</span>}
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} width="100%" height={H} role="img" aria-label={tx('studio.family.PlayerCard.28', { v0: s.title, v1: s.first, v2: s.last, v3: s.unit, v4: s.lowerBetter ? tx('studio.family.PlayerCard.38') : tx('studio.family.PlayerCard.39') })} style={{ direction: 'ltr' }}>
        <defs><linearGradient id={`g-${gid}`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#8a5cff" stopOpacity=".45" /><stop offset="1" stopColor="#8a5cff" stopOpacity="0" /></linearGradient></defs>
        {vals.length > 1 && <path d={`M${x(0)},${H} ${vals.map((v, i) => `L${x(i)},${y(v)}`).join(' ')} L${x(vals.length - 1)},${H} Z`} fill={`url(#g-${gid})`} />}
        <polyline fill="none" stroke="#a98bff" strokeWidth={3} strokeLinejoin="round" strokeLinecap="round" points={vals.map((v, i) => `${x(i)},${y(v)}`).join(' ')} />
        {vals.map((v, i) => <circle key={i} cx={x(i)} cy={y(v)} r={v === s.best ? 6 : 4} fill={v === s.best ? '#ffc53d' : '#a98bff'} />)}
      </svg>
      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, direction: 'ltr' }} className="st-mut">
        <span dir={textDir()}>{date(first.recorded_at)}: {s.first}</span>
        <span dir={textDir()}>{tx('studio.family.PlayerCard.29')}{' '}{s.best} {s.unit}</span>
        <span dir={textDir()} style={{ color: 'var(--st-gold)', fontWeight: 700 }}>{date(last.recorded_at)}: {s.last}</span>
      </div>
    </section>
  );
}

function EditCard({ child, onSaved }: { child: Child; onSaved: () => void }) {
  const [pos, setPos] = useState(child.position);
  const [num, setNum] = useState(child.shirt_number?.toString() ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const hasTeam = child.team_names.length > 0;
  return (
    <form className="st-card st-form" onSubmit={async (e) => {
      e.preventDefault();
      const n = num.trim() === '' ? null : Number(num);
      if (n !== null && (!Number.isInteger(n) || n < 0 || n > 99)) {
        setError(tx('studio.family.PlayerCard.30'));
        return;
      }
      setBusy(true);
      setError('');
      try {
        await setPlayerCard(child.player_id, n, pos.trim());
        onSaved();
      } catch {
        setError(tx('studio.family.PlayerCard.31'));
        setBusy(false);
      }
    }}>
      <div className="st-grid2">
        <label>{tx('studio.family.PlayerCard.32')}<input maxLength={30} placeholder={tx('studio.family.PlayerCard.33')} value={pos} onChange={(e) => setPos(e.target.value)} /></label>
        <label>{tx('studio.family.PlayerCard.34')}<input inputMode="numeric" maxLength={2} disabled={hasTeam} value={num} onChange={(e) => setNum(e.target.value)} /></label>
      </div>
      {hasTeam && <small className="st-mut">{tx('studio.family.PlayerCard.35')}</small>}
      <button className="st-btn" disabled={busy}>{busy ? tx('studio.family.PlayerCard.36') : tx('studio.family.PlayerCard.37')}</button>
      <ErrorLine text={error} />
    </form>
  );
}
