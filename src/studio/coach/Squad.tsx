import { useEffect, useMemo, useState } from 'react';
import { Icon } from '../../components/Icon';
import { Loading, ErrorLine, Empty, Jersey } from '../ui';
import {
  addDays, bookingsFor, fmtDay, fmtTime, footLabel, lineOf, rosterGames, rosterProfile, roster, sameDay, sessionsBetween,
  type Booking, type Business, type RosterGame, type RosterProfile, type Session, type Trainee,
} from '../data';
import { InviteCard } from './CoachShell';

const lines = [
  { id: 'gk', label: 'שוערים', color: 'var(--st-gold)' },
  { id: 'def', label: 'הגנה', color: 'var(--st-sky)' },
  { id: 'mid', label: 'קישור', color: 'var(--st-vio)' },
  { id: 'att', label: 'התקפה', color: '#ff8f9a' },
] as const;

type Data = { list: Trainee[]; prof: Map<string, RosterProfile>; games: RosterGame[]; sessions: Session[]; bookings: Booking[] };

/** The coach's squad: who plays where, strong foot, who is coming next, and when they play with their teams. */
export function Squad({ business }: { business: Business }) {
  const [d, setD] = useState<Data | null>(null);
  const [q, setQ] = useState('');
  const [error, setError] = useState('');
  useEffect(() => {
    let live = true;
    (async () => {
      const now = new Date();
      const [list, prof, games, sessions] = await Promise.all([
        roster(business.id),
        rosterProfile(business.id).catch(() => [] as RosterProfile[]),
        rosterGames(business.id, 14).catch(() => [] as RosterGame[]),
        sessionsBetween(business.id, addDays(now, -1), addDays(now, 14)),
      ]);
      const upcoming = sessions.filter((s) => s.status === 'scheduled' && new Date(s.ends_at) > now);
      const bookings = await bookingsFor(business.id, upcoming.map((s) => s.id));
      if (live) setD({ list, prof: new Map(prof.map((p) => [p.player_id, p])), games, sessions: upcoming, bookings });
    })().catch(() => live && setError('טעינת הסגל נכשלה'));
    return () => {
      live = false;
    };
  }, [business.id]);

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
    return { football, mix, noPos, feet, noFoot, years, next, coming, gameNear, nextGame, byDay };
  }, [d, business.sport]);

  if (error) return <ErrorLine text={error} />;
  if (!d || !view) return <Loading />;
  const name = (id: string) => {
    const t = d.list.find((x) => x.player_id === id);
    return t ? `${t.first_name} ${t.last_name}`.trim() : '';
  };
  const shown = d.list.filter((t) => `${t.first_name} ${t.last_name} ${t.shirt_number ?? ''} ${t.position}`.includes(q.trim()));
  const total = d.list.length;

  return (
    <div className="st-cols">
      <div>
        {total > 0 && (
          <section className="st-hero vio" style={{ display: 'grid', gap: 12 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 8 }}>
              <b style={{ fontSize: 18 }}>תמהיל הסגל</b>
              <span className="st-num" style={{ fontSize: 30 }}>{total} <span className="st-k">שחקנים</span></span>
            </div>
            {view.football && (
              <>
                <div style={{ display: 'flex', height: 14, borderRadius: 8, overflow: 'hidden', background: 'rgba(0,0,0,.3)' }} role="img"
                  aria-label={view.mix.map((m) => `${m.label} ${m.n}`).join(', ') + (view.noPos ? `, ללא עמדה ${view.noPos}` : '')}>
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
                {view.mix.find((m) => m.id === 'gk')!.n === 0 && <span className="st-tag gold" style={{ justifySelf: 'start' }}>אין שוער בסגל</span>}
              </>
            )}
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
              <span className="st-k" style={{ color: '#c3aeff' }}>רגל חזקה</span>
              {view.feet.map((x) => <span key={x.f} className="st-tag" style={{ background: 'rgba(0,0,0,.25)', color: '#fff' }}>{footLabel[x.f]} {x.n}</span>)}
              {view.noFoot > 0 && <span className="st-mut" style={{ fontSize: 13 }}>{view.noFoot} לא עדכנו</span>}
            </div>
            {view.years.length > 0 && (
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                <span className="st-k" style={{ color: '#c3aeff' }}>שנתונים</span>
                {view.years.map(([y, n]) => <span key={y} className="st-tag" style={{ background: 'rgba(0,0,0,.25)', color: '#fff' }}><bdi dir="ltr">{y}</bdi> · {n}</span>)}
              </div>
            )}
            {view.noPos > 0 && <small style={{ color: '#c9cfea' }}>{view.noPos} שחקנים עוד לא בחרו עמדה. ההורים מעדכנים עמדה ורגל חזקה בפרופיל.</small>}
          </section>
        )}

        {view.next && (
          <section className="st-card" style={{ display: 'grid', gap: 8 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
              <h2 style={{ margin: 0 }}>מי מגיע · {sameDay(new Date(view.next.starts_at), new Date()) ? 'היום' : fmtDay(view.next.starts_at)} <span className="st-num">{fmtTime(view.next.starts_at)}</span></h2>
              <span className={view.coming.length >= view.next.capacity ? 'st-tag gold' : 'st-tag'}>{view.coming.length}/{view.next.capacity}</span>
            </div>
            <span className="st-mut">{view.next.title} · {view.next.venue}</span>
            {view.coming.length === 0 ? <span className="st-mut">עוד אין נרשמים</span> : (
              <>
                {view.football && (
                  <span className="st-k">{lines.map((l) => ({ l, n: view.coming.filter((t) => lineOf(t.position) === l.id).length })).filter((x) => x.n).map((x) => `${x.n} ${x.l.label}`).join(' · ') || 'עמדות לא עודכנו'}</span>
                )}
                {view.coming.map((t) => {
                  const g = view.gameNear(t.player_id, new Date(view.next!.starts_at));
                  const foot = d.prof.get(t.player_id)?.strong_foot;
                  return (
                    <a key={t.player_id} className="st-row" href={`#studio/coach/players/${t.player_id}`}>
                      <Jersey number={t.shirt_number} name={`${t.first_name} ${t.last_name}`} />
                      <span className="grow" style={{ display: 'grid' }}>
                        <b>{t.first_name} {t.last_name}</b>
                        <span className="st-mut">{[t.position, foot ? `רגל ${footLabel[foot]}` : ''].filter(Boolean).join(' · ') || ' '}</span>
                      </span>
                      {g && <span className="st-tag gold" title={`${g.team_name} מול ${g.opponent}`}>משחק {sameDay(new Date(g.starts_at), new Date(view.next!.starts_at)) ? 'באותו יום' : new Date(g.starts_at) > new Date(view.next!.starts_at) ? 'למחרת' : 'אתמול'}</span>}
                    </a>
                  );
                })}
                {view.coming.some((t) => view.gameNear(t.player_id, new Date(view.next!.starts_at))) && (
                  <small className="st-mut">שחקן שמשחק סמוך לאימון: עומס מופחת, בלי ספרינטים מקסימליים, דגש על טכניקה והתאוששות.</small>
                )}
              </>
            )}
          </section>
        )}

        <section className="st-card">
          <h2>{total ? `${total} שחקנים` : 'שחקנים'}</h2>
          {total > 6 && (
            <div className="st-form" style={{ marginBottom: 6 }}>
              <input aria-label="חיפוש שחקן" placeholder="חיפוש לפי שם, מספר או עמדה" value={q} onChange={(e) => setQ(e.target.value)} />
            </div>
          )}
          {shown.length === 0 ? <Empty>{total ? 'לא נמצא' : 'עדיין אין שחקנים. שלח להורים קישור הרשמה.'}</Empty> : shown.map((t) => {
            const p = d.prof.get(t.player_id);
            const g = view.nextGame(t.player_id);
            return (
              <a key={t.player_id} className="st-row" href={`#studio/coach/players/${t.player_id}`}>
                <Jersey number={t.shirt_number} name={`${t.first_name} ${t.last_name}`} />
                <span className="grow" style={{ display: 'grid' }}>
                  <b>{t.first_name} {t.last_name}</b>
                  <span className="st-mut">{[t.position, p?.strong_foot ? `רגל ${footLabel[p.strong_foot]}` : '', p?.team_names[0], t.birth_year].filter(Boolean).join(' · ') || ' '}</span>
                </span>
                {g && <span className="st-tag">משחק {fmtDay(g.starts_at)}</span>}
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
            <h2 style={{ margin: 0 }}>משחקים של השחקנים · שבועיים</h2>
          </div>
          {view.byDay.size === 0 ? (
            <span className="st-mut">אין משחקים קרובים. משחקי הקבוצה מופיעים כאן כשההורים מחברים את השחקן לקבוצה שלו בפרופיל.</span>
          ) : [...view.byDay.entries()].map(([k, gs]) => (
            <div key={k} style={{ display: 'grid', gap: 4, borderTop: '1px solid var(--st-line)', paddingTop: 8 }}>
              <span className="st-k">{fmtDay(gs[0].starts_at)}</span>
              {gs.map((g) => (
                <div key={g.player_id + g.match_id} style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
                  <b className="st-num" style={{ fontSize: 18, minWidth: 48 }}>{fmtTime(g.starts_at)}</b>
                  <span style={{ flex: 1, display: 'grid' }}>
                    <b>{name(g.player_id)}</b>
                    <span className="st-mut">{g.team_name} {g.home ? 'נגד' : 'אצל'} {g.opponent}</span>
                  </span>
                  <span className="st-tag muted">{g.home ? 'בית' : 'חוץ'}</span>
                </div>
              ))}
            </div>
          ))}
          <small className="st-mut">רק התאריך והיריבה. בלי מיקום ובלי פרטי ילדים אחרים.</small>
        </section>
        <InviteCard />
      </div>
    </div>
  );
}
