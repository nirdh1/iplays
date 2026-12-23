import { useEffect, useMemo, useState } from 'react';
import { Icon } from '../../components/Icon';
import { Loading, ErrorLine, Empty, Jersey } from '../ui';
import {
  addDays, bookingsFor, fmtDay, fmtTime, footLabel, lineOf, rosterGames, rosterProfile, roster, sameDay, sessionsBetween,
  type Booking, type Business, type RosterGame, type RosterProfile, type Session, type Trainee,
} from '../data';
import { InviteCard } from './CoachShell';
import { AddTrainee } from './AddTrainee';
import { ImportTrainees } from './ImportTrainees';
import { TrainingGroups } from './Groups';
import { TrialInbox } from './PublicPage';
import { tx } from '../../i18n';
import { positionLabel } from '../../i18n/positions';

const lines = [
  { id: 'gk', label: tx('studio.coach.Squad.0'), color: 'var(--st-gold)' },
  { id: 'def', label: tx('studio.coach.Squad.1'), color: 'var(--st-sky)' },
  { id: 'mid', label: tx('studio.coach.Squad.2'), color: 'var(--st-vio)' },
  { id: 'att', label: tx('studio.coach.Squad.3'), color: '#ff8f9a' },
] as const;

type Data = { list: Trainee[]; prof: Map<string, RosterProfile>; games: RosterGame[]; sessions: Session[]; bookings: Booking[]; came: Map<string, { n: number; last: number }> };
type Line = 'all' | 'gk' | 'def' | 'mid' | 'att' | 'none';
type Sort = 'name' | 'number' | 'attendance';
type Tab = 'all' | 'active' | 'inactive' | 'groups' | 'requests';
const tabs: [Tab, string][] = [['all', tx('studio.coach.Squad.4')], ['active', tx('studio.coach.Squad.5')], ['inactive', tx('studio.coach.Squad.6')], ['groups', tx('studio.coach.Squad.7')], ['requests', tx('studio.coach.Squad.8')]];

/** The coach's trainees: list, search, filters, groups and join requests. */
export function Squad({ business, focus = '' }: { business: Business; focus?: string }) {
  const [d, setD] = useState<Data | null>(null);
  const [tab, setTab] = useState<Tab>(focus === 'groups' || focus === 'requests' || focus === 'inactive' ? focus : 'all');
  const [q, setQ] = useState('');
  const [line, setLine] = useState<Line>('all');
  const [year, setYear] = useState<number | 0>(0);
  const [foot, setFoot] = useState<'' | 'right' | 'left' | 'both'>('');
  const [gameSoon, setGameSoon] = useState(false);
  const [away, setAway] = useState(false);
  const [sort, setSort] = useState<Sort>('name');
  const [error, setError] = useState('');
  const [tick, setTick] = useState(0);
  useEffect(() => {
    let live = true;
    (async () => {
      const now = new Date();
      const [list, prof, games, sessions] = await Promise.all([
        roster(business.id),
        rosterProfile(business.id).catch(() => [] as RosterProfile[]),
        rosterGames(business.id, 14).catch(() => [] as RosterGame[]),
        sessionsBetween(business.id, addDays(now, -60), addDays(now, 14)),
      ]);
      const live2 = sessions.filter((s) => s.status === 'scheduled');
      const upcoming = live2.filter((s) => new Date(s.ends_at) > now);
      const all = await bookingsFor(business.id, live2.map((s) => s.id));
      const startOf = new Map(live2.map((s) => [s.id, new Date(s.starts_at).getTime()]));
      const came = new Map<string, { n: number; last: number }>();
      all.forEach((b) => {
        if (b.status !== 'booked' || (b.attendance !== 'present' && b.attendance !== 'late')) return;
        const t = startOf.get(b.session_id) ?? 0;
        const c = came.get(b.player_id) ?? { n: 0, last: 0 };
        came.set(b.player_id, { n: c.n + 1, last: Math.max(c.last, t) });
      });
      const upIds = new Set(upcoming.map((s) => s.id));
      if (live) setD({ list, prof: new Map(prof.map((p) => [p.player_id, p])), games, sessions: upcoming, bookings: all.filter((b) => upIds.has(b.session_id)), came });
    })().catch(() => live && setError(tx('studio.coach.Squad.9')));
    return () => {
      live = false;
    };
  }, [business.id, tick]);

  const view = useMemo(() => {
    if (!d) return null;
    const football = business.sport === 'football' || [...d.prof.values()].some((p) => p.sport === 'football');
    const mix = lines.map((l) => ({ ...l, n: d.list.filter((t) => lineOf(t.position) === l.id).length }));
    const noPos = d.list.filter((t) => !t.position.trim()).length;
    const feet = (['right', 'left', 'both'] as const).map((f) => ({ f, n: d.list.filter((t) => d.prof.get(t.player_id)?.strong_foot === f).length }));
    const noFoot = d.list.length - feet.reduce((n, x) => n + x.n, 0);
    const years = [...d.list.reduce((m, t) => (t.birth_year ? m.set(t.birth_year, (m.get(t.birth_year) ?? 0) + 1) : m), new Map<number, number>())].sort((a, b) => a[0] - b[0]);
    const next = d.sessions[0];
    const coming = next ? d.bookings.filter((b) => b.session_id === next.id && b.status === 'booked').map((b) => d.list.find((t) => t.player_id === b.player_id)).filter(Boolean) as Trainee[] : [];
    const gameNear = (player: string, at: Date) => d.games.find((g) => g.player_id === player && Math.abs(new Date(g.starts_at).getTime() - at.getTime()) < 36 * 3600e3);
    const nextGame = (player: string) => d.games.find((g) => g.player_id === player);
    const byDay = d.games.reduce((m, g) => {
      const k = new Date(g.starts_at).toDateString();
      m.set(k, [...(m.get(k) ?? []), g]);
      return m;
    }, new Map<string, RosterGame[]>());
    const booked = new Set(d.bookings.filter((b) => b.status === 'booked').map((b) => b.player_id));
    const active = new Set(d.list.filter((t) => d.came.has(t.player_id) || booked.has(t.player_id)).map((t) => t.player_id));
    return { football, mix, noPos, feet, noFoot, years, next, coming, gameNear, nextGame, byDay, active };
  }, [d, business.sport]);

  if (error) return <ErrorLine text={error} />;
  if (!d || !view) return <Loading />;
  const name = (id: string) => {
    const t = d.list.find((x) => x.player_id === id);
    return t ? `${t.first_name} ${t.last_name}`.trim() : '';
  };
  const needle = q.trim();
  const weekAhead = Date.now() + 7 * 864e5;
  const awayCut = Date.now() - 21 * 864e5;
  const shown = d.list
    .filter((t) => tab === 'active' ? view.active.has(t.player_id) : tab === 'inactive' ? !view.active.has(t.player_id) : true)
    .filter((t) => !needle || `${t.first_name} ${t.last_name} ${t.shirt_number ?? ''} ${t.position} ${positionLabel(t.position)} ${d.prof.get(t.player_id)?.team_names.join(' ') ?? ''}`.includes(needle))
    .filter((t) => line === 'all' || (line === 'none' ? !lineOf(t.position) : lineOf(t.position) === line))
    .filter((t) => !year || t.birth_year === year)
    .filter((t) => !foot || d.prof.get(t.player_id)?.strong_foot === foot)
    .filter((t) => !gameSoon || d.games.some((g) => g.player_id === t.player_id && new Date(g.starts_at).getTime() < weekAhead))
    .filter((t) => !away || (d.came.get(t.player_id)?.last ?? 0) < awayCut)
    .sort((a, b) => sort === 'number' ? (a.shirt_number ?? 999) - (b.shirt_number ?? 999)
      : sort === 'attendance' ? (d.came.get(b.player_id)?.n ?? 0) - (d.came.get(a.player_id)?.n ?? 0)
      : `${a.first_name} ${a.last_name}`.localeCompare(`${b.first_name} ${b.last_name}`, 'he'));
  const filtered = tab === 'active' || tab === 'inactive' || line !== 'all' || !!year || !!foot || gameSoon || away || !!needle;
  const total = d.list.length;

  const tabBar = (
    <div className="st-chips" role="tablist" aria-label={tx('studio.coach.Squad.10')} style={{ marginBottom: 12 }}>
      {tabs.map(([k, l]) => (
        <button key={k} type="button" role="tab" aria-selected={tab === k} className={tab === k ? 'st-chip on' : 'st-chip'}
          onClick={() => { setTab(k); window.history.replaceState(null, '', `#studio/coach/trainees${k === 'all' || k === 'active' ? '' : '/' + k}`); }}>
          {l}{k === 'active' ? ` ${view.active.size}` : k === 'inactive' ? ` ${total - view.active.size}` : ''}
        </button>
      ))}
    </div>
  );
  if (tab === 'groups') return <div>{tabBar}<TrainingGroups business={business} list={d.list} /></div>;
  if (tab === 'requests') return (
    <div>{tabBar}
      <section className="st-card" style={{ display: 'grid', gap: 8 }}>
        <h2 style={{ margin: 0 }}>{tx('studio.coach.Squad.8')}</h2>
        <span className="st-mut">{tx('studio.coach.Squad.11')}</span>
        <TrialInbox business={business} />
      </section>
      <InviteCard />
    </div>
  );

  return (
    <div>
    {tabBar}
    <div className="st-cols">
      <div>
        {total > 0 && tab === 'all' && (
          <section className="st-hero vio" style={{ display: 'grid', gap: 12 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 8 }}>
              <b style={{ fontSize: 18 }}>{view.football ? tx('studio.coach.Squad.12') : tx('studio.coach.Squad.13')}</b>
              <span className="st-num" style={{ fontSize: 30 }}>{total} <span className="st-k">{tx('studio.coach.Squad.14')}</span></span>
            </div>
            {view.football && (
              <>
                <div style={{ display: 'flex', height: 14, borderRadius: 8, overflow: 'hidden', background: 'rgba(0,0,0,.3)' }} role="img"
                  aria-label={view.mix.map((m) => `${m.label} ${m.n}`).join(', ') + (view.noPos ? tx('studio.coach.Squad.15', { v0: view.noPos }) : '')}>
                  {view.mix.map((m) => m.n > 0 && <i key={m.id} style={{ width: `${(m.n / total) * 100}%`, background: m.color }} />)}
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: 6 }}>
                  {view.mix.map((m) => (
                    <div key={m.id} style={{ background: 'rgba(0,0,0,.25)', borderRadius: 12, padding: '8px 4px', display: 'grid', justifyItems: 'center' }}>
                      <b className="st-num" style={{ fontSize: 24, color: m.color }}>{m.n}</b>
                      <span style={{ fontSize: 12, color: '#c9cfea' }}>{m.label}</span>
                    </div>
                  ))}
                </div>
                {view.mix.find((m) => m.id === 'gk')!.n === 0 && <span className="st-tag gold" style={{ justifySelf: 'start' }}>{tx('studio.coach.Squad.16')}</span>}
              </>
            )}
            {view.football && <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
              <span className="st-k" style={{ color: '#c3aeff' }}>{tx('studio.coach.Squad.17')}</span>
              {view.feet.map((x) => <span key={x.f} className="st-tag" style={{ background: 'rgba(0,0,0,.25)', color: '#fff' }}>{footLabel[x.f]} {x.n}</span>)}
              {view.noFoot > 0 && <span className="st-mut" style={{ fontSize: 13 }}>{view.noFoot}{' '}{tx('studio.coach.Squad.18')}</span>}
            </div>}
            {view.years.length > 0 && (
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                <span className="st-k" style={{ color: '#c3aeff' }}>{tx('studio.coach.Squad.19')}</span>
                {view.years.map(([y, n]) => <span key={y} className="st-tag" style={{ background: 'rgba(0,0,0,.25)', color: '#fff' }}><bdi dir="ltr">{y}</bdi> · {n}</span>)}
              </div>
            )}
            {view.noPos > 0 && <small style={{ color: '#c9cfea' }}>{view.noPos}{' '}{tx('studio.coach.Squad.20')}</small>}
          </section>
        )}

        {view.next && (
          <section className="st-card" style={{ display: 'grid', gap: 8 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
              <h2 style={{ margin: 0 }}>{tx('studio.coach.Squad.21')}{' '}{sameDay(new Date(view.next.starts_at), new Date()) ? tx('studio.coach.Squad.22') : fmtDay(view.next.starts_at)} <span className="st-num">{fmtTime(view.next.starts_at)}</span></h2>
              <span className={view.coming.length >= view.next.capacity ? 'st-tag gold' : 'st-tag'}>{view.coming.length}/{view.next.capacity}</span>
            </div>
            <span className="st-mut">{view.next.title} · {view.next.venue}</span>
            {view.coming.length === 0 ? <span className="st-mut">{tx('studio.coach.Squad.23')}</span> : (
              <>
                {view.football && (
                  <span className="st-k">{lines.map((l) => ({ l, n: view.coming.filter((t) => lineOf(t.position) === l.id).length })).filter((x) => x.n).map((x) => `${x.n} ${x.l.label}`).join(' · ') || tx('studio.coach.Squad.24')}</span>
                )}
                {view.coming.map((t) => {
                  const g = view.gameNear(t.player_id, new Date(view.next!.starts_at));
                  const foot = d.prof.get(t.player_id)?.strong_foot;
                  return (
                    <a key={t.player_id} className="st-row" href={`#studio/coach/trainees/${t.player_id}`}>
                      <Jersey number={t.shirt_number} name={`${t.first_name} ${t.last_name}`} />
                      <span className="grow" style={{ display: 'grid' }}>
                        <b>{t.first_name} {t.last_name}</b>
                        <span className="st-mut">{[positionLabel(t.position), foot ? tx('studio.coach.Squad.25', { v0: footLabel[foot] }) : ''].filter(Boolean).join(' · ') || ' '}</span>
                      </span>
                      {g && <span className="st-tag gold" title={tx('studio.coach.Squad.26', { v0: g.team_name, v1: g.opponent })}>{tx('studio.coach.Squad.27')}{' '}{sameDay(new Date(g.starts_at), new Date(view.next!.starts_at)) ? tx('studio.coach.Squad.28') : new Date(g.starts_at) > new Date(view.next!.starts_at) ? tx('studio.coach.Squad.29') : tx('studio.coach.Squad.30')}</span>}
                    </a>
                  );
                })}
                {view.coming.some((t) => view.gameNear(t.player_id, new Date(view.next!.starts_at))) && (
                  <small className="st-mut">{tx('studio.coach.Squad.31')}</small>
                )}
              </>
            )}
          </section>
        )}

        <section className="st-card">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 8 }}>
            <h2 style={{ margin: 0 }}>{total ? tx('studio.coach.Squad.32', { v0: total }) : tx('studio.coach.Squad.14')}</h2>
            {filtered && <span className="st-mut">{tx('studio.coach.Squad.33')}{' '}{shown.length}{' '}{tx('studio.coach.Squad.34')}{' '}{total}</span>}
          </div>
          <AddTrainee business={business} startOpen={focus === 'add'} />
          <ImportTrainees business={business} existing={d.list} onDone={() => setTick((t) => t + 1)} />
          {total > 0 && (
            <div className="st-form" style={{ display: 'grid', gap: 8, margin: '10px 0 6px' }}>
              <input type="search" aria-label={tx('studio.coach.Squad.35')} placeholder={tx('studio.coach.Squad.36')} value={q} onChange={(e) => setQ(e.target.value)} />
              {view.football && <div className="st-chips" role="group" aria-label={tx('studio.coach.Squad.37')}>
                {([['all', tx('studio.coach.Squad.4')], ['gk', tx('studio.coach.Squad.0')], ['def', tx('studio.coach.Squad.1')], ['mid', tx('studio.coach.Squad.2')], ['att', tx('studio.coach.Squad.3')], ['none', tx('studio.coach.Squad.38')]] as [Line, string][]).map(([k, l]) => (
                  <button key={k} type="button" className={line === k ? 'st-chip on' : 'st-chip'} aria-pressed={line === k} onClick={() => setLine(k)}>{l}</button>
                ))}
              </div>}
              <div className="st-chips" role="group" aria-label={tx('studio.coach.Squad.39')}>
                <button type="button" className={gameSoon ? 'st-chip on' : 'st-chip'} aria-pressed={gameSoon} onClick={() => setGameSoon((x) => !x)}>{tx('studio.coach.Squad.40')}</button>
                <button type="button" className={away ? 'st-chip on' : 'st-chip'} aria-pressed={away} onClick={() => setAway((x) => !x)}>{tx('studio.coach.Squad.41')}</button>
              </div>
              <div className="st-grid2" style={{ gridTemplateColumns: 'repeat(3, minmax(0, 1fr))' }}>
                <label>{tx('studio.coach.Squad.42')}<select value={year} onChange={(e) => setYear(Number(e.target.value))}>
                  <option value={0}>{tx('studio.coach.Squad.43')}</option>
                  {view.years.map(([y]) => <option key={y} value={y}>{y}</option>)}
                </select></label>
                {view.football && <label>{tx('studio.coach.Squad.44')}<select value={foot} onChange={(e) => setFoot(e.target.value as typeof foot)}>
                  <option value="">{tx('studio.coach.Squad.43')}</option>
                  {(['right', 'left', 'both'] as const).map((f) => <option key={f} value={f}>{footLabel[f]}</option>)}
                </select></label>}
                <label>{tx('studio.coach.Squad.45')}<select value={sort} onChange={(e) => setSort(e.target.value as Sort)}>
                  <option value="name">{tx('studio.coach.Squad.46')}</option>
                  <option value="number">{tx('studio.coach.Squad.47')}</option>
                  <option value="attendance">{tx('studio.coach.Squad.48')}</option>
                </select></label>
              </div>
              {filtered && <button type="button" className="st-btn plain" style={{ justifySelf: 'start', minHeight: 36 }} onClick={() => { setQ(''); setTab('all'); setLine('all'); setYear(0); setFoot(''); setGameSoon(false); setAway(false); }}>{tx('studio.coach.Squad.49')}</button>}
            </div>
          )}
          {shown.length === 0 ? <Empty>{total ? tx('studio.coach.Squad.50') : tab === 'inactive' ? tx('studio.coach.Squad.51') : tab === 'active' ? tx('studio.coach.Squad.52') : tx('studio.coach.Squad.53')}</Empty> : shown.map((t) => {
            const p = d.prof.get(t.player_id);
            const g = view.nextGame(t.player_id);
            return (
              <a key={t.player_id} className="st-row" href={`#studio/coach/trainees/${t.player_id}`}>
                <Jersey number={t.shirt_number} name={`${t.first_name} ${t.last_name}`} />
                <span className="grow" style={{ display: 'grid' }}>
                  <b>{t.first_name} {t.last_name}</b>
                  <span className="st-mut">{[positionLabel(t.position), view.football && p?.strong_foot ? tx('studio.coach.Squad.25', { v0: footLabel[p.strong_foot] }) : '', p?.team_names[0], t.birth_year].filter(Boolean).join(' · ') || ' '}</span>
                </span>
                {g && <span className="st-tag">{tx('studio.coach.Squad.27')}{' '}{fmtDay(g.starts_at)}</span>}
                <span className="st-mut" style={{ fontSize: 12, minWidth: 44, textAlign: 'center' }} title={tx('studio.coach.Squad.54')}><b className="st-num" style={{ fontSize: 18, color: 'var(--st-ink)' }}>{d.came.get(t.player_id)?.n ?? 0}</b><br />{tx('studio.coach.Squad.55')}</span>
                <Icon name="chevron" size={18} />
              </a>
            );
          })}
        </section>
      </div>
      <div>
        <section className="st-card" style={{ display: 'grid', gap: 10 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Icon name="ball" size={20} />
            <h2 style={{ margin: 0 }}>{tx('studio.coach.Squad.56')}</h2>
          </div>
          {view.byDay.size === 0 ? (
            <span className="st-mut">{tx('studio.coach.Squad.57')}</span>
          ) : [...view.byDay.entries()].map(([k, gs]) => (
            <div key={k} style={{ display: 'grid', gap: 4, borderTop: '1px solid var(--st-line)', paddingTop: 8 }}>
              <span className="st-k">{fmtDay(gs[0].starts_at)}</span>
              {gs.map((g) => (
                <div key={g.player_id + g.match_id} style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
                  <b className="st-num" style={{ fontSize: 18, minWidth: 48 }}>{fmtTime(g.starts_at)}</b>
                  <span style={{ flex: 1, display: 'grid' }}>
                    <b>{name(g.player_id)}</b>
                    <span className="st-mut">{g.team_name} {g.home ? tx('studio.coach.Squad.58') : tx('studio.coach.Squad.59')} {g.opponent}</span>
                  </span>
                  <span className="st-tag muted">{g.home ? tx('studio.coach.Squad.60') : tx('studio.coach.Squad.61')}</span>
                </div>
              ))}
            </div>
          ))}
          <small className="st-mut">{tx('studio.coach.Squad.62')}</small>
        </section>
        <InviteCard />
      </div>
    </div>
    </div>
  );
}
