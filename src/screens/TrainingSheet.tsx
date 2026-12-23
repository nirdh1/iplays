/**
 * Add a training or a weekly series. Used by the coach board and by the
 * calendar. Types offered depend on who is adding:
 *   staff:   team training · goalkeepers of the team · picked players
 *   parents: team training · personal training (own child + teammates)
 *            · goalkeeper training (private / all the team's goalkeepers)
 */
import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { BottomSheet } from '../components/shell';
import { Button } from '../components/ui';
import { Err, Field } from '../components/form';
import { friendlyError } from '../lib/api';
import { addDays, localIso, sessionDate, todayYmd, ymd, type SessionInput, type SessionPatch, type TrainingAudience, type TrainingKind, type TrainingSession } from '../lib/coachApi';
import { calendarError, isGoalkeeperPosition } from '../lib/calendarApi';
import { intlLocale } from '../i18n/format';
import { tx } from '../i18n';

export interface RosterRef {
  id: string;
  name: string;
  position: string;
}

type TypeId = 'team' | 'personal' | 'gk_private' | 'gk_team' | 'picked';

const typeDef: Record<TypeId, { label: string; kind: TrainingKind; audience: TrainingAudience; title: string; hint: string }> = {
  team: { label: tx('screens.TrainingSheet.0'), kind: 'team', audience: 'team', title: tx('screens.TrainingSheet.0'), hint: tx('screens.TrainingSheet.1') },
  personal: { label: tx('screens.TrainingSheet.2'), kind: 'personal', audience: 'players', title: tx('screens.TrainingSheet.2'), hint: tx('screens.TrainingSheet.3') },
  gk_private: { label: tx('screens.TrainingSheet.4'), kind: 'goalkeeper', audience: 'players', title: tx('screens.TrainingSheet.5'), hint: tx('screens.TrainingSheet.6') },
  gk_team: { label: tx('screens.TrainingSheet.7'), kind: 'goalkeeper', audience: 'goalkeepers', title: tx('screens.TrainingSheet.7'), hint: tx('screens.TrainingSheet.8') },
  picked: { label: tx('screens.TrainingSheet.9'), kind: 'goalkeeper', audience: 'players', title: tx('screens.TrainingSheet.5'), hint: tx('screens.TrainingSheet.10') },
};

const durations = [45, 60, 75, 90, 120];
const repeats = [
  { n: 1, label: tx('screens.TrainingSheet.11') },
  { n: 4, label: tx('screens.TrainingSheet.12') },
  { n: 8, label: tx('screens.TrainingSheet.13') },
  { n: 12, label: tx('screens.TrainingSheet.14') },
  { n: 26, label: tx('screens.TrainingSheet.15') },
];

export function TrainingSheet({
  open,
  onClose,
  onSave,
  staff,
  roster,
  myPlayerIds,
  allowTeam = true,
  initialType,
  logDone,
}: {
  open: boolean;
  onClose: () => void;
  onSave: (input: SessionInput) => Promise<void>;
  staff: boolean;
  /** the team's players (to pick participants); empty = team trainings only */
  roster: RosterRef[];
  /** my children in this team */
  myPlayerIds: string[];
  allowTeam?: boolean;
  initialType?: TypeId;
  /** logging a training that already happened (derby card): today, past dates allowed */
  logDone?: boolean;
}) {
  const myGk = roster.some((p) => myPlayerIds.includes(p.id) && isGoalkeeperPosition(p.position));
  const types = useMemo<TypeId[]>(() => {
    const list: TypeId[] = allowTeam ? ['team'] : [];
    if (!roster.length) return list.length ? list : ['team'];
    if (staff) return [...list, 'gk_team', 'picked'];
    if (myPlayerIds.length) list.push('personal');
    if (myGk) list.push('gk_private', 'gk_team');
    return list;
  }, [allowTeam, roster.length, staff, myPlayerIds.length, myGk]);

  const blank = () => ({ date: logDone ? todayYmd() : addDays(todayYmd(), 1), time: logDone ? `${String(Math.max(0, new Date().getHours() - 1)).padStart(2, '0')}:00` : '17:00', duration_min: 90, title: '', location: '', note: '', repeatWeeks: 1 });
  const [type, setType] = useState<TypeId>('team');
  const [f, setF] = useState(blank);
  const [players, setPlayers] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    const t = initialType && types.includes(initialType) ? initialType : types[0];
    setType(t);
    setF(blank());
    setPlayers(myPlayerIds.length === 1 && !staff ? [...myPlayerIds] : []);
    setError(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);
  // the roster loads after the sheet opens: pick the asked-for type once it is offered
  const typesKey = types.join(',');
  useEffect(() => {
    if (open && initialType && types.includes(initialType)) setType(initialType);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [typesKey]);

  const def = typeDef[type];
  const picking = def.audience === 'players';
  const pickable = picking ? roster : [];
  const valid = !!f.date && !!f.time && (!picking || (players.length > 0 && (staff || players.some((p) => myPlayerIds.includes(p)))));
  const weekday = f.date ? new Date(`${f.date}T12:00`).toLocaleDateString(intlLocale(), { weekday: 'long' }) : '';
  const toggle = (id: string) => setPlayers((x) => (x.includes(id) ? x.filter((y) => y !== id) : [...x, id]));

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!valid) return;
    setBusy(true);
    setError(null);
    try {
      await onSave({
        ...f,
        title: f.title.trim() || def.title,
        kind: def.kind,
        audience: def.audience,
        players: picking ? players : [],
      });
    } catch (err) {
      setError(calendarError(err) ?? friendlyError(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <BottomSheet open={open} onClose={onClose} title={tx('screens.TrainingSheet.16')}>
      <form className="ip-form ip-form--sheet" onSubmit={submit}>
        {types.length > 1 && (
          <Field label={tx('screens.TrainingSheet.17')}>
            <div className="ip-player-chips">
              {types.map((t) => (
                <button key={t} type="button" className={type === t ? 'is-on' : ''} aria-pressed={type === t} onClick={() => setType(t)}>
                  {typeDef[t].label}
                </button>
              ))}
            </div>
          </Field>
        )}
        {types.length > 1 && <p className="ip-footnote">{def.hint}</p>}

        {picking && (
          <Field label={staff ? tx('screens.TrainingSheet.18') : tx('screens.TrainingSheet.19')}>
            <div className="ip-player-chips">
              {pickable.map((p) => (
                <button key={p.id} type="button" className={players.includes(p.id) ? 'is-on' : ''} aria-pressed={players.includes(p.id)} onClick={() => toggle(p.id)}>
                  {p.name}
                  {isGoalkeeperPosition(p.position) ? ' 🧤' : ''}
                </button>
              ))}
            </div>
          </Field>
        )}

        <div className="ip-field-row">
          <Field label={tx('screens.TrainingSheet.20')}>
            <input type="date" className="ip-input" min={logDone ? undefined : todayYmd()} max={logDone ? todayYmd() : undefined} value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} required />
          </Field>
          <Field label={tx('screens.TrainingSheet.21')}>
            <input type="time" className="ip-input" value={f.time} onChange={(e) => setF({ ...f, time: e.target.value })} required />
          </Field>
        </div>
        <Field label={tx('screens.TrainingSheet.22')}>
          <div className="ip-player-chips">
            {durations.map((d) => (
              <button key={d} type="button" className={f.duration_min === d ? 'is-on' : ''} aria-pressed={f.duration_min === d} onClick={() => setF({ ...f, duration_min: d })}>
                {d === 60 ? tx('screens.TrainingSheet.21') : d === 90 ? tx('screens.TrainingSheet.23') : d === 120 ? tx('screens.TrainingSheet.24') : tx('screens.TrainingSheet.25', { v0: d })}
              </button>
            ))}
          </div>
        </Field>
        <Field label={weekday ? tx('screens.TrainingSheet.26', { v0: weekday }) : tx('screens.TrainingSheet.27')}>
          <div className="ip-player-chips">
            {repeats.map((r) => (
              <button key={r.n} type="button" className={f.repeatWeeks === r.n ? 'is-on' : ''} aria-pressed={f.repeatWeeks === r.n} onClick={() => setF({ ...f, repeatWeeks: r.n })}>
                {r.label}
              </button>
            ))}
          </div>
        </Field>
        <Field label={tx('screens.TrainingSheet.28')}>
          <input className="ip-input" value={f.title} maxLength={60} placeholder={def.title} onChange={(e) => setF({ ...f, title: e.target.value })} />
        </Field>
        <Field label={tx('screens.TrainingSheet.29')}>
          <input className="ip-input" value={f.location} maxLength={80} onChange={(e) => setF({ ...f, location: e.target.value })} placeholder={tx('screens.TrainingSheet.30')} />
          <small className="ip-muted">{tx('screens.TrainingSheet.31')}</small>
        </Field>
        <Field label={tx('screens.TrainingSheet.32')}>
          <input className="ip-input" value={f.note} maxLength={300} onChange={(e) => setF({ ...f, note: e.target.value })} placeholder={tx('screens.TrainingSheet.33')} />
        </Field>
        {picking && !valid && players.length > 0 && !staff && <p className="ip-muted">{tx('screens.TrainingSheet.34')}</p>}
        <Err error={error} />
        <Button type="submit" variant="primary" block disabled={busy || !valid}>
          {busy ? tx('screens.TrainingSheet.35') : f.repeatWeeks > 1 ? tx('screens.TrainingSheet.36', { v0: f.repeatWeeks }) : tx('screens.TrainingSheet.37')}
        </Button>
      </form>
    </BottomSheet>
  );
}

const hm = (iso: string) => {
  const d = new Date(iso);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
};
const durationLabel = (d: number) => (d === 60 ? tx('screens.TrainingSheet.21') : d === 90 ? tx('screens.TrainingSheet.23') : d === 120 ? tx('screens.TrainingSheet.24') : tx('screens.TrainingSheet.25', { v0: d }));

/** What to save: this training, and (optionally) the later ones of its weekly series. */
export interface TrainingEdit {
  patch: Required<SessionPatch>;
  /** the later trainings of the series get the same time, length, title, place and note */
  following: boolean;
}

/**
 * Edit one training: date, time, length, title, place and note. For a weekly
 * series, the same changes (except the date) can go to the later trainings too.
 */
export function TrainingEditSheet({
  session,
  laterInSeries,
  onClose,
  onSave,
}: {
  session: TrainingSession | null;
  /** how many later trainings the series has */
  laterInSeries: number;
  onClose: () => void;
  onSave: (edit: TrainingEdit) => Promise<void>;
}) {
  const [f, setF] = useState({ date: '', time: '', duration_min: 90, title: '', location: '', note: '' });
  const [following, setFollowing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!session) return;
    setF({
      date: sessionDate(session),
      time: hm(session.starts_at),
      duration_min: session.duration_min || 90,
      title: session.title,
      location: session.location ?? '',
      note: session.note ?? '',
    });
    setFollowing(false);
    setError(null);
  }, [session]);

  const options = durations.includes(f.duration_min) ? durations : [...durations, f.duration_min].sort((a, b) => a - b);
  const valid = !!f.date && !!f.time;

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!valid || !session) return;
    setBusy(true);
    setError(null);
    try {
      await onSave({
        patch: {
          starts_at: localIso(f.date, f.time),
          duration_min: f.duration_min,
          title: f.title.trim() || session.title || tx('screens.TrainingSheet.38'),
          location: f.location.trim(),
          note: f.note.trim(),
        },
        following: following && laterInSeries > 0,
      });
    } catch (err) {
      setError(calendarError(err) ?? friendlyError(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <BottomSheet open={!!session} onClose={onClose} title={tx('screens.TrainingSheet.39')}>
      <form className="ip-form ip-form--sheet" onSubmit={submit}>
        <div className="ip-field-row">
          <Field label={tx('screens.TrainingSheet.20')}>
            <input type="date" className="ip-input" min={ymd(new Date(Date.now() - 864e5))} value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} required />
          </Field>
          <Field label={tx('screens.TrainingSheet.21')}>
            <input type="time" className="ip-input" value={f.time} onChange={(e) => setF({ ...f, time: e.target.value })} required />
          </Field>
        </div>
        <Field label={tx('screens.TrainingSheet.22')}>
          <div className="ip-player-chips">
            {options.map((d) => (
              <button key={d} type="button" className={f.duration_min === d ? 'is-on' : ''} aria-pressed={f.duration_min === d} onClick={() => setF({ ...f, duration_min: d })}>
                {durationLabel(d)}
              </button>
            ))}
          </div>
        </Field>
        <Field label={tx('screens.TrainingSheet.28')}>
          <input className="ip-input" value={f.title} maxLength={60} onChange={(e) => setF({ ...f, title: e.target.value })} />
        </Field>
        <Field label={tx('screens.TrainingSheet.29')}>
          <input className="ip-input" value={f.location} maxLength={80} onChange={(e) => setF({ ...f, location: e.target.value })} placeholder={tx('screens.TrainingSheet.30')} />
          <small className="ip-muted">{tx('screens.TrainingSheet.31')}</small>
        </Field>
        <Field label={tx('screens.TrainingSheet.32')}>
          <input className="ip-input" value={f.note} maxLength={300} onChange={(e) => setF({ ...f, note: e.target.value })} placeholder={tx('screens.TrainingSheet.40')} />
        </Field>
        {laterInSeries > 0 && (
          <label className="ip-check-row">
            <input type="checkbox" checked={following} onChange={(e) => setFollowing(e.target.checked)} />
            <span>{tx('screens.TrainingSheet.41')}{' '}{laterInSeries}{' '}{tx('screens.TrainingSheet.42')}</span>
          </label>
        )}
        <Err error={error} />
        <Button type="submit" variant="primary" block disabled={busy || !valid}>
          {busy ? tx('screens.TrainingSheet.35') : tx('screens.TrainingSheet.43')}
        </Button>
      </form>
    </BottomSheet>
  );
}
