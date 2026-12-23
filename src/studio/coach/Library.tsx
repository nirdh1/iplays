import { useEffect, useMemo, useState } from 'react';
import { useAuth } from '../../auth/AuthContext';
import { Icon } from '../../components/Icon';
import { Empty, ErrorLine, Loading } from '../ui';
import { friendly, type Business } from '../data';
import {
  ageGroups, archiveExercise, catsFor, copyExercise, getExercise, levelLabel, listCategories, listExercises, listFavorites, setFavorite,
  type Category, type Exercise,
} from '../../os/exercisesApi';
import { ExerciseEditor } from '../../os/ExerciseEditor';
import { ExerciseVideo } from '../../os/ExerciseVideo';
import { LibraryBase, LibrarySport } from '../../os/libraryBase';
import { Pitch } from '../../os/pitch/Pitch';
import { AnimatedPitch } from '../../os/pitch/AnimatedPitch';
import { presetLabel, type DiagramSport } from '../../os/pitch/model';
import { isCoachSport } from '../../lib/coachSports';
import '../../os/obsidian.css';
import { tx } from '../../i18n';

const BASE = 'studio/coach/library';
type Source = 'all' | 'system' | 'mine' | 'fav';

/** Training Center > exercise library: the coach's sport only (no sport switch), system + own exercises. */
export function CoachLibrary({ business, param, sub }: { business: Business; param: string; sub: string }) {
  const sport: DiagramSport = isCoachSport(business.sport) ? business.sport : 'football';
  const [cats, setCats] = useState<Category[] | null>(null);
  const [error, setError] = useState('');
  useEffect(() => { listCategories().then(setCats).catch((e) => setError(friendly(e))); }, []);
  if (error) return <ErrorLine text={error} />;
  if (!cats) return <Loading />;
  const editor = param === 'new' || (param && sub === 'edit');
  return (
    <LibraryBase.Provider value={BASE}>
      <LibrarySport.Provider value={sport}>
        {editor ? (
          <div className="os os-embed"><ExerciseEditor id={param === 'new' ? null : param} cats={cats} clubs={[]} /></div>
        ) : param ? (
          <ExercisePage key={param} id={param} cats={cats} sport={sport} />
        ) : (
          <LibraryList cats={cats} sport={sport} />
        )}
      </LibrarySport.Provider>
    </LibraryBase.Provider>
  );
}

const catLabel = (cats: Category[], code: string) => cats.find((c) => c.code === code)?.label ?? code;

/** True when the coach may see this exercise in their library: the sport's system exercises and their own. */
export function inLibrary(e: Exercise, sport: DiagramSport, me: string | undefined) {
  if (e.sport !== sport) return false;
  if (e.scope === 'personal') return e.owner_id === me;
  return e.scope === 'iplays' && e.coach_library;
}

export function ReviewTag({ ex }: { ex: Pick<Exercise, 'scope' | 'review_status'> }) {
  if (ex.scope !== 'iplays') return <span className="st-tag sky">{tx('studio.coach.Library.0')}</span>;
  return ex.review_status === 'approved'
    ? <span className="st-tag">{tx('studio.coach.Library.1')}</span>
    : <span className="st-tag gold" title={tx('studio.coach.Library.2')}>{tx('studio.coach.Library.3')}</span>;
}

function LibraryList({ cats, sport }: { cats: Category[]; sport: DiagramSport }) {
  const me = useAuth().session?.user.id;
  const [rows, setRows] = useState<Exercise[] | null>(null);
  const [favs, setFavs] = useState<Set<string>>(new Set());
  const [error, setError] = useState('');
  const [q, setQ] = useState('');
  const [src, setSrc] = useState<Source>('all');
  const [cat, setCat] = useState('');
  const [age, setAge] = useState('');
  const [level, setLevel] = useState(0);
  const [dur, setDur] = useState('');
  const [players, setPlayers] = useState('');
  const [equip, setEquip] = useState('');
  const [home, setHome] = useState(false);
  const [more, setMore] = useState(false);
  useEffect(() => {
    listExercises().then((r) => setRows(r.filter((e) => inLibrary(e, sport, me)))).catch((e) => setError(friendly(e)));
    listFavorites().then(setFavs);
  }, [sport, me]);
  const sportCats = useMemo(() => catsFor(cats, sport).filter((c) => rows?.some((r) => r.category === c.code)), [cats, sport, rows]);
  const equipment = useMemo(() => [...new Set((rows ?? []).flatMap((r) => r.equipment.map((x) => x.replace(/^(\d+|שני|שלושה|ארבעה|חמישה|שישה)\s+/, '').trim())))].filter(Boolean).sort((a, b) => a.localeCompare(b, 'he')).slice(0, 40), [rows]);
  if (error) return <ErrorLine text={error} />;
  if (!rows) return <Loading />;
  const needle = q.trim();
  const g = ageGroups.find((x) => x.id === age);
  const n = Number(players);
  const shown = rows.filter((e) =>
    (src === 'all' || (src === 'system' ? e.scope === 'iplays' : src === 'mine' ? e.scope === 'personal' : favs.has(e.id)))
    && (!needle || `${e.title} ${e.objective} ${e.description} ${catLabel(cats, e.category)}`.includes(needle))
    && (!cat || e.category === cat)
    && (!g || (e.age_from <= g.to && e.age_to >= g.from))
    && (!level || (level === 3 ? e.difficulty >= 3 : e.difficulty === level))
    && (!dur || (dur === 's' ? e.duration_min <= 10 : dur === 'm' ? e.duration_min > 10 && e.duration_min <= 15 : e.duration_min > 15))
    && (!players || !Number.isFinite(n) || n <= 0 || (e.players_min <= n && e.players_max >= n))
    && (!equip || e.equipment.some((x) => x.includes(equip)))
    && (!home || e.home_practice));
  const filtered = src !== 'all' || !!needle || !!cat || !!age || !!level || !!dur || !!players || !!equip || home;
  const toggleFav = async (id: string) => {
    const on = !favs.has(id);
    setFavs((s) => { const x = new Set(s); if (on) x.add(id); else x.delete(id); return x; });
    try { await setFavorite(id, on); } catch (e) {
      setFavs((s) => { const x = new Set(s); if (on) x.delete(id); else x.add(id); return x; });
      setError(friendly(e));
    }
  };
  const sportName = sport === 'basketball' ? tx('studio.coach.Library.4') : tx('studio.coach.Library.5');
  return (
    <div style={{ display: 'grid', gap: 12 }}>
      <section className="st-card" style={{ display: 'grid', gap: 10 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <h2 style={{ margin: 0, flex: 1 }}>{tx('studio.coach.Library.6')}{' '}{sportName}</h2>
          <a className="st-btn" href={`#${BASE}/new`}><Icon name="plus" size={16} />{' '}{tx('studio.coach.Library.7')}</a>
        </div>
        <div className="st-form" style={{ display: 'grid', gap: 8 }}>
          <input type="search" aria-label={tx('studio.coach.Library.8')} placeholder={tx('studio.coach.Library.9')} value={q} onChange={(e) => setQ(e.target.value)} />
          <div className="st-chips" role="group" aria-label={tx('studio.coach.Library.10')}>
            {([['all', tx('studio.coach.Library.11')], ['system', tx('studio.coach.Library.12')], ['mine', tx('studio.coach.Library.13')], ['fav', tx('studio.coach.Library.14')]] as [Source, string][]).map(([k, l]) => (
              <button key={k} type="button" className={src === k ? 'st-chip on' : 'st-chip'} aria-pressed={src === k} onClick={() => setSrc(k)}>{l}</button>
            ))}
          </div>
          <div className="st-chips" role="group" aria-label={tx('studio.coach.Library.15')}>
            {ageGroups.map((x) => (
              <button key={x.id} type="button" className={age === x.id ? 'st-chip on' : 'st-chip'} aria-pressed={age === x.id} onClick={() => setAge(age === x.id ? '' : x.id)}>{x.label}</button>
            ))}
          </div>
          <div className="st-grid2" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))' }}>
            <label>{tx('studio.coach.Library.16')}<select value={cat} onChange={(e) => setCat(e.target.value)}>
              <option value="">{tx('studio.coach.Library.11')}</option>
              {sportCats.map((c) => <option key={c.code} value={c.code}>{c.label}</option>)}
            </select></label>
            <label>{tx('studio.coach.Library.17')}<select value={level} onChange={(e) => setLevel(Number(e.target.value))}>
              <option value={0}>{tx('studio.coach.Library.11')}</option><option value={1}>{tx('studio.coach.Library.18')}</option><option value={2}>{tx('studio.coach.Library.19')}</option><option value={3}>{tx('studio.coach.Library.20')}</option>
            </select></label>
          </div>
          {more ? (
            <div className="st-grid2" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))' }}>
              <label>{tx('studio.coach.Library.21')}<select value={dur} onChange={(e) => setDur(e.target.value)}>
                <option value="">{tx('studio.coach.Library.11')}</option><option value="s">{tx('studio.coach.Library.22')}</option><option value="m">{tx('studio.coach.Library.23')}</option><option value="l">{tx('studio.coach.Library.24')}</option>
              </select></label>
              <label>{tx('studio.coach.Library.25')}<input type="number" inputMode="numeric" min={1} max={40} value={players} onChange={(e) => setPlayers(e.target.value)} placeholder={tx('studio.coach.Library.26')} /></label>
              <label>{tx('studio.coach.Library.27')}<select value={equip} onChange={(e) => setEquip(e.target.value)}>
                <option value="">{tx('studio.coach.Library.11')}</option>
                {equipment.map((x) => <option key={x} value={x}>{x}</option>)}
              </select></label>
              <label className="st-check" style={{ alignSelf: 'end' }}><input type="checkbox" checked={home} onChange={(e) => setHome(e.target.checked)} />{' '}{tx('studio.coach.Library.28')}</label>
            </div>
          ) : (
            <button type="button" className="st-btn plain" style={{ justifySelf: 'start', minHeight: 34 }} onClick={() => setMore(true)}><Icon name="filter" size={16} />{' '}{tx('studio.coach.Library.29')}</button>
          )}
          {filtered && <span className="st-mut">{tx('studio.coach.Library.30')}{' '}{shown.length}{' '}{tx('studio.coach.Library.31')}{' '}{rows.length} · <button type="button" className="st-link" onClick={() => { setQ(''); setSrc('all'); setCat(''); setAge(''); setLevel(0); setDur(''); setPlayers(''); setEquip(''); setHome(false); }}>{tx('studio.coach.Library.32')}</button></span>}
        </div>
      </section>
      {shown.length === 0 ? (
        <Empty>{src === 'fav' ? tx('studio.coach.Library.33') : src === 'mine' ? tx('studio.coach.Library.34') : tx('studio.coach.Library.35')}</Empty>
      ) : (
        <ul className="st-exgrid">
          {shown.map((e) => (
            <li key={e.id} className="st-excard">
              <a href={`#${BASE}/${e.id}`} className="st-excard__link">
                <Pitch sport={e.sport} preset={e.pitch_preset} areaW={e.area_w_m} areaL={e.area_l_m} diagram={e.diagram} className="os-pitch--thumb" />
                <span className="st-excard__body">
                  <b>{e.title}</b>
                  <span className="st-mut">{catLabel(cats, e.category)} · {e.duration_min}{' '}{tx('studio.coach.Library.36')}{' '}{e.age_from}–{e.age_to >= 99 ? tx('studio.coach.Library.37') : e.age_to}</span>
                  <span className="st-excard__tags">
                    <span className="st-tag muted">{levelLabel(e.difficulty)}</span>
                    {e.home_practice && <span className="st-tag sky">{tx('studio.coach.Library.38')}</span>}
                    <ReviewTag ex={e} />
                  </span>
                </span>
              </a>
              <button type="button" className={favs.has(e.id) ? 'st-fav on' : 'st-fav'} aria-pressed={favs.has(e.id)} aria-label={favs.has(e.id) ? tx('studio.coach.Library.39', { v0: e.title }) : tx('studio.coach.Library.40', { v0: e.title })} onClick={() => toggleFav(e.id)}>
                <Icon name="heart" size={18} />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function ExercisePage({ id, cats, sport }: { id: string; cats: Category[]; sport: DiagramSport }) {
  const me = useAuth().session?.user.id;
  const [ex, setEx] = useState<Exercise | null | undefined>(undefined);
  const [fav, setFav] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    getExercise(id).then(setEx).catch((e) => { setError(friendly(e)); setEx(null); });
    listFavorites().then((s) => setFav(s.has(id)));
  }, [id]);
  if (ex === undefined) return <Loading />;
  if (!ex) return <>{error && <ErrorLine text={error} />}<Empty>{tx('studio.coach.Library.41')}</Empty></>;
  const mine = ex.scope === 'personal' && ex.owner_id === me;
  const copy = async () => {
    setBusy(true); setError('');
    try { const nid = await copyExercise(ex.id, 'personal', null); window.location.hash = `${BASE}/${nid}/edit`; }
    catch (e) { setError(friendly(e)); setBusy(false); }
  };
  const toggleFav = async () => {
    const on = !fav; setFav(on);
    try { await setFavorite(ex.id, on); } catch (e) { setFav(!on); setError(friendly(e)); }
  };
  const remove = async () => {
    if (!window.confirm(tx('studio.coach.Library.42'))) return;
    try { await archiveExercise(ex.id, true); window.location.hash = BASE; } catch (e) { setError(friendly(e)); }
  };
  const row = (label: string, text: string) => text.trim() ? <div className="st-exrow"><b>{label}</b><p>{text}</p></div> : null;
  return (
    <div style={{ display: 'grid', gap: 12 }}>
      <a href={`#${BASE}`} className="st-mut" style={{ justifySelf: 'start' }}>{tx('studio.coach.Library.43')}</a>
      <div className="st-cols">
        <div>
          <section className="st-card" style={{ display: 'grid', gap: 8 }}>
            <div style={{ display: 'flex', gap: 8, alignItems: 'flex-start' }}>
              <h1 style={{ margin: 0, flex: 1, fontSize: 22 }}>{ex.title}</h1>
              <button type="button" className={fav ? 'st-fav on' : 'st-fav'} aria-pressed={fav} aria-label={fav ? tx('studio.coach.Library.44') : tx('studio.coach.Library.45')} onClick={toggleFav}><Icon name="heart" size={20} /></button>
            </div>
            <div className="st-excard__tags">
              <span className="st-tag muted">{sport === 'basketball' ? tx('studio.coach.Library.4') : tx('studio.coach.Library.5')}</span>
              <span className="st-tag muted">{catLabel(cats, ex.category)}</span>
              <span className="st-tag muted">{tx('studio.coach.Library.46')}{' '}{levelLabel(ex.difficulty)}</span>
              {ex.home_practice && <span className="st-tag sky">{tx('studio.coach.Library.28')}</span>}
              <ReviewTag ex={ex} />
            </div>
            {ex.description && <p style={{ margin: 0 }}>{ex.description}</p>}
            <dl className="st-exfacts">
              <div><dt>{tx('studio.coach.Library.15')}</dt><dd>{ex.age_from}–{ex.age_to >= 99 ? tx('studio.coach.Library.37') : ex.age_to}</dd></div>
              <div><dt>{tx('studio.coach.Library.21')}</dt><dd>{ex.duration_min}{' '}{tx('studio.coach.Library.47')}</dd></div>
              <div><dt>{tx('studio.coach.Library.48')}</dt><dd>{ex.players_min}–{ex.players_max}</dd></div>
              {ex.repetitions != null && <div><dt>{tx('studio.coach.Library.49')}</dt><dd>{ex.repetitions}</dd></div>}
              {ex.sets != null && <div><dt>{tx('studio.coach.Library.50')}</dt><dd>{ex.sets}</dd></div>}
              {ex.rest_seconds != null && <div><dt>{tx('studio.coach.Library.51')}</dt><dd>{ex.rest_seconds}{' '}{tx('studio.coach.Library.52')}</dd></div>}
              <div><dt>{tx('studio.coach.Library.53')}</dt><dd>{ex.pitch_preset === 'custom' ? tx('studio.coach.Library.54', { v0: ex.area_l_m, v1: ex.area_w_m }) : presetLabel[ex.pitch_preset]}</dd></div>
            </dl>
            {ex.equipment.length > 0 && <span><b>{tx('studio.coach.Library.55')}{' '}</b>{ex.equipment.join(' · ')}</span>}
          </section>
          <section className="st-card" style={{ display: 'grid', gap: 10 }}>
            {row(tx('studio.coach.Library.56'), ex.objective)}
            {row(tx('studio.coach.Library.57'), ex.setup)}
            {ex.steps.length > 0 && (
              <div className="st-exrow"><b>{tx('studio.coach.Library.58')}</b>
                <ol style={{ margin: 0, paddingInlineStart: 20, display: 'grid', gap: 4 }}>{ex.steps.map((s, i) => <li key={i}>{s}</li>)}</ol>
              </div>
            )}
            {row(tx('studio.coach.Library.59'), ex.coaching_points)}
            {row(tx('studio.coach.Library.60'), ex.common_mistakes)}
            {row(tx('studio.coach.Library.61'), ex.safety_notes)}
            {row(tx('studio.coach.Library.62'), ex.easier_variation)}
            {row(tx('studio.coach.Library.63'), ex.harder_variation)}
          </section>
        </div>
        <div>
          <section className="st-card" style={{ display: 'grid', gap: 8 }}>
            <AnimatedPitch sport={ex.sport} preset={ex.pitch_preset} areaW={ex.area_w_m} areaL={ex.area_l_m} diagram={ex.diagram} className="os-pitch--page" />
            <small className="st-mut">{tx('studio.coach.Library.64')}</small>
          </section>
          {ex.video_url && <section className="st-card"><ExerciseVideo url={ex.video_url} title={ex.title} /></section>}
          <section className="st-card" style={{ display: 'grid', gap: 8 }}>
            {mine ? (
              <>
                <a className="st-btn" href={`#${BASE}/${ex.id}/edit`}><Icon name="edit" size={16} />{' '}{tx('studio.coach.Library.65')}</a>
                <button type="button" className="st-btn line" onClick={remove}>{tx('studio.coach.Library.66')}</button>
              </>
            ) : (
              <>
                <button type="button" className="st-btn" disabled={busy} onClick={copy}><Icon name="copy" size={16} /> {busy ? tx('studio.coach.Library.67') : tx('studio.coach.Library.68')}</button>
                <small className="st-mut">{tx('studio.coach.Library.69')}</small>
              </>
            )}
            <a className="st-btn line" href={`#studio/coach/plans/new/${ex.id}`}>{tx('studio.coach.Library.70')}</a>
            {ex.home_practice
              ? <a className="st-btn line" href={`#studio/coach/homework/new/${ex.id}`}>{tx('studio.coach.Library.71')}</a>
              : <small className="st-mut">{tx('studio.coach.Library.72')}</small>}
            {ex.scope === 'iplays' && ex.review_status !== 'approved' && (
              <small className="st-mut">{tx('studio.coach.Library.73')}</small>
            )}
          </section>
          {error && <ErrorLine text={error} />}
        </div>
      </div>
    </div>
  );
}
