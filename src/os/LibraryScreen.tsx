import { useLibraryBase } from './libraryBase';
import { useEffect, useMemo, useState } from 'react';
import { useAuth } from '../auth/AuthContext';
import { friendlyError } from '../lib/api';
import {
  archiveExercise,
  byTopics,
  copyExercise,
  difficultyLabel,
  getExercise,
  listCategories,
  listExercises,
  myExerciseClubs,
  scopeLabel,
  type Category,
  type Exercise,
  type ExerciseClub,
  type ExerciseScope,
} from './exercisesApi';
import { ExerciseEditor } from './ExerciseEditor';
import { AnimatedPitch } from './pitch/AnimatedPitch';
import { ExerciseVideo } from './ExerciseVideo';
import { Pitch } from './pitch/Pitch';
import { presetLabel } from './pitch/model';
import { ErrorNote, Loading, NoData } from './StateView';
import { TopicChips, TopicTags, useTopics } from './TopicChips';
import { tx } from '../i18n';

/** #os/library, #os/library/<id>, #os/library/new, #os/library/<id>/edit */
export function LibraryScreen({ param, sub }: { param?: string; sub?: string }) {
  const [cats, setCats] = useState<Category[] | null>(null);
  const [clubs, setClubs] = useState<ExerciseClub[]>([]);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    listCategories().then(setCats).catch((e) => setError(friendlyError(e)));
    myExerciseClubs().then(setClubs).catch(() => setClubs([]));
  }, []);

  if (error) return <ErrorNote message={error} />;
  if (!cats) return <Loading />;
  if (param === 'new') return <ExerciseEditor id={null} cats={cats} clubs={clubs} />;
  if (param && sub === 'edit') return <ExerciseEditor id={param} cats={cats} clubs={clubs} />;
  if (param) return <ExercisePage id={param} cats={cats} clubs={clubs} />;
  return <LibraryList cats={cats} />;
}

export const catLabel = (cats: Category[], code: string) => cats.find((c) => c.code === code)?.label ?? code;

export function ReviewBadge({ ex }: { ex: Pick<Exercise, 'review_status'> }) {
  // the club's professional review is a Club OS process; a private coach in the studio has none
  if (useLibraryBase() !== 'os/library') return null;
  if (ex.review_status === 'pending_review') return <span className="os-chip os-chip--warn">{tx('os.LibraryScreen.0')}</span>;
  if (ex.review_status === 'approved') return <span className="os-chip os-chip--done">{tx('os.LibraryScreen.1')}</span>;
  return null;
}

type SourceFilter = 'all' | ExerciseScope;

function LibraryList({ cats }: { cats: Category[] }) {
  const base = useLibraryBase();
  const [rows, setRows] = useState<Exercise[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [q, setQ] = useState('');
  const [cat, setCat] = useState('');
  const [age, setAge] = useState('');
  const [players, setPlayers] = useState('');
  const [maxMin, setMaxMin] = useState('');
  const [source, setSource] = useState<SourceFilter>('all');
  const [today, setToday] = useState<string[]>([]);
  const topics = useTopics();

  useEffect(() => {
    listExercises().then(setRows).catch((e) => setError(friendlyError(e)));
  }, []);

  const shown = useMemo(() => {
    if (!rows) return [];
    const term = q.trim().toLowerCase();
    const a = Number(age);
    const p = Number(players);
    const m = Number(maxMin);
    const filtered = rows.filter(
      (r) =>
        (!term || r.title.toLowerCase().includes(term) || r.description.toLowerCase().includes(term)) &&
        (!cat || r.category === cat) &&
        (!age || (a >= r.age_from && a <= r.age_to)) &&
        (!players || (p >= r.players_min && p <= r.players_max)) &&
        (!maxMin || r.duration_min <= m) &&
        (source === 'all' || r.scope === source),
    );
    return byTopics(filtered, today);
  }, [rows, q, cat, age, players, maxMin, source, today]);

  if (error) return <ErrorNote message={error} />;
  if (!rows) return <Loading />;
  const draftCats = cats.some((c) => !c.approved);
  const count = (s: ExerciseScope) => rows.filter((r) => r.scope === s).length;

  return (
    <div className="os-stack">
      <section className="os-card">
        <div className="os-row">
          <div className="os-seg os-seg--wrap" role="group" aria-label={tx('os.LibraryScreen.2')}>
            {(['all', 'iplays', 'club', 'personal'] as SourceFilter[]).filter((s) => s !== 'club' || base === 'os/library' || count('club') > 0).map((s) => (
              <button key={s} type="button" className={source === s ? 'is-on is-present' : ''} aria-pressed={source === s} onClick={() => setSource(s)}>
                {s === 'all' ? tx('os.LibraryScreen.3', { v0: rows.length }) : `${scopeLabel[s]} (${count(s)})`}
              </button>
            ))}
          </div>
          <a className="os-btn" href={`#${base}/new`}>
            {tx('os.LibraryScreen.4')}
          </a>
        </div>
        <TopicChips topics={topics} value={today} onChange={setToday} label={tx('os.LibraryScreen.5')} />
        <div className="os-form os-form--inline">
          <label>
            {tx('os.LibraryScreen.6')}
            <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={tx('os.LibraryScreen.7')} />
          </label>
          <label>
            {tx('os.LibraryScreen.8')}
            <select value={cat} onChange={(e) => setCat(e.target.value)}>
              <option value="">{tx('os.LibraryScreen.9')}</option>
              {cats.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.label}
                </option>
              ))}
            </select>
          </label>
          <label>
            {tx('os.LibraryScreen.10')}
            <input type="number" inputMode="numeric" min={5} max={21} value={age} onChange={(e) => setAge(e.target.value)} placeholder={tx('os.LibraryScreen.11')} />
          </label>
          <label>
            {tx('os.LibraryScreen.12')}
            <input type="number" inputMode="numeric" min={1} max={40} value={players} onChange={(e) => setPlayers(e.target.value)} placeholder={tx('os.LibraryScreen.13')} />
          </label>
          <label>
            {tx('os.LibraryScreen.14')}
            <input type="number" inputMode="numeric" min={1} max={120} value={maxMin} onChange={(e) => setMaxMin(e.target.value)} placeholder={tx('os.LibraryScreen.15')} />
          </label>
        </div>
        {draftCats && base === 'os/library' && <p className="os-muted os-small">{tx('os.LibraryScreen.16')}</p>}
      </section>

      <p className="os-muted os-small" aria-live="polite">
        {shown.length}{' '}{tx('os.LibraryScreen.17')}
      </p>
      {shown.length === 0 ? (
        <NoData>{rows.length === 0 ? tx('os.LibraryScreen.18') : tx('os.LibraryScreen.19')}</NoData>
      ) : (
        <ul className="os-ex-grid">
          {shown.map((r) => (
            <li key={r.id}>
              <a className="os-ex-card" href={`#${base}/${r.id}`}>
                <Pitch preset={r.pitch_preset} areaW={r.area_w_m} areaL={r.area_l_m} diagram={r.diagram} className="os-pitch--thumb" />
                <div className="os-ex-card__body">
                  <strong>{r.title}</strong>
                  <span className="os-muted os-small">
                    {catLabel(cats, r.category)} · {r.duration_min}{' '}{tx('os.LibraryScreen.20')}{' '}{r.players_min}–{r.players_max}{' '}{tx('os.LibraryScreen.21')}{' '}{r.age_from}–{r.age_to}
                  </span>
                  <TopicTags topics={topics} codes={r.topics} highlight={today} />
                  <span className="os-ex-card__tags">
                    <span className="os-source">{scopeLabel[r.scope]}</span>
                    <ReviewBadge ex={r} />
                  </span>
                </div>
              </a>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function canWrite(ex: Exercise, me: string | undefined, clubs: ExerciseClub[]) {
  if (ex.scope === 'personal') return ex.owner_id === me;
  if (ex.scope === 'club') return clubs.some((c) => c.club_id === ex.club_id && c.can_write);
  return false;
}

function ExercisePage({ id, cats, clubs }: { id: string; cats: Category[]; clubs: ExerciseClub[] }) {
  const base = useLibraryBase();
  const auth = useAuth();
  const me = auth.session?.user.id;
  const [ex, setEx] = useState<Exercise | null | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const topics = useTopics();

  useEffect(() => {
    setEx(undefined);
    getExercise(id).then(setEx).catch((e) => setError(friendlyError(e)));
  }, [id]);

  if (error) return <ErrorNote message={error} />;
  if (ex === undefined) return <Loading />;
  if (ex === null) return <NoData>{tx('os.LibraryScreen.22')}</NoData>;

  const writable = canWrite(ex, me, clubs);
  const writeClubs = clubs.filter((c) => c.can_write);

  const copy = async (scope: 'personal' | 'club', club: string | null) => {
    setBusy(true);
    setNote(null);
    try {
      const nid = await copyExercise(ex.id, scope, club);
      window.location.hash = `${base}/${nid}/edit`;
    } catch (e) {
      setNote(friendlyError(e));
    } finally {
      setBusy(false);
    }
  };
  const archive = async () => {
    if (!window.confirm(tx('os.LibraryScreen.23'))) return;
    setBusy(true);
    try {
      await archiveExercise(ex.id, true);
      window.location.hash = base;
    } catch (e) {
      setNote(friendlyError(e));
      setBusy(false);
    }
  };

  return (
    <div className="os-stack">
      <a className="os-back" href={`#${base}`}>
        {tx('os.LibraryScreen.24')}
      </a>
      <section className="os-card">
        <div className="os-card__head">
          <h2>{ex.title}</h2>
          <span className="os-ex-card__tags">
            <span className="os-source">{scopeLabel[ex.scope]}</span>
            <ReviewBadge ex={ex} />
          </span>
        </div>
        <p className="os-muted">
          {catLabel(cats, ex.category)} · {ex.duration_min}{' '}{tx('os.LibraryScreen.25')}{' '}{ex.players_min}–{ex.players_max}{' '}{tx('os.LibraryScreen.21')}{' '}{ex.age_from}–{ex.age_to}{' '}{tx('os.LibraryScreen.26')}{' '}{difficultyLabel[ex.difficulty]}
        </p>
        <TopicTags topics={topics} codes={ex.topics} />
        <AnimatedPitch preset={ex.pitch_preset} areaW={ex.area_w_m} areaL={ex.area_l_m} diagram={ex.diagram} className="os-pitch--page" />
        {ex.video_url && (
          <div className="os-video-row">
            <ExerciseVideo url={ex.video_url} title={ex.title} />
          </div>
        )}
        <p className="os-muted os-small">
          {ex.pitch_preset === 'custom' ? tx('os.LibraryScreen.27', { v0: ex.area_l_m, v1: ex.area_w_m }) : presetLabel[ex.pitch_preset]}
        </p>
      </section>

      <div className="os-grid">
        <section className="os-card">
          <h2>{tx('os.LibraryScreen.28')}</h2>
          <p className="os-pre">{ex.description || '—'}</p>
        </section>
        <section className="os-card">
          <h2>{tx('os.LibraryScreen.29')}</h2>
          <p className="os-pre">{ex.coaching_points || '—'}</p>
          {ex.equipment.length > 0 && (
            <>
              <h2>{tx('os.LibraryScreen.30')}</h2>
              <p>{ex.equipment.join(' · ')}</p>
            </>
          )}
        </section>
      </div>

      <section className="os-card">
        <h2>{tx('os.LibraryScreen.31')}</h2>
        <div className="os-row os-row--start">
          {writable && (
            <a className="os-btn" href={`#${base}/${ex.id}/edit`}>
              {tx('os.LibraryScreen.32')}
            </a>
          )}
          <button type="button" className="os-btn os-btn--ghost" disabled={busy} onClick={() => copy('personal', null)}>
            {tx('os.LibraryScreen.33')}
          </button>
          {writeClubs.map((c) => (
            <button key={c.club_id} type="button" className="os-btn os-btn--ghost" disabled={busy} onClick={() => copy('club', c.club_id)}>
              {tx('os.LibraryScreen.34')}{' '}{c.name}
            </button>
          ))}
          {writable && (
            <button type="button" className="os-btn os-btn--ghost" disabled={busy} onClick={archive}>
              {tx('os.LibraryScreen.35')}
            </button>
          )}
        </div>
        {ex.scope === 'iplays' && <p className="os-muted os-small">{tx('os.LibraryScreen.36')}{base === 'os/library' ? tx('os.LibraryScreen.37') : ''}{' '}{tx('os.LibraryScreen.38')}</p>}
        {note && <ErrorNote message={note} />}
      </section>
    </div>
  );
}
