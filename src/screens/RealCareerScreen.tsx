/**
 * Career tab with real data: a child's appearances, goals, starts, training
 * attendance, monthly trend, seasons, athletic progress and derived
 * highlights. Parents see their own children (tabs when there are several);
 * staff open any player of their team through #career/<player id>.
 * Nothing here is invented: a number with no source is not shown.
 */
import '../theme/career.css';
import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { InitialsAvatar } from '../components/Avatar';
import { BarChart, CHART_BLUE, CHART_LIME, type ChartSeries } from '../components/CareerChart';
import { Icon, type IconName } from '../components/Icon';
import { BottomSheet, ScreenTitle } from '../components/shell';
import { Button, Card, EmptyState, ProgressBar, SectionHeader, Segmented, StatTile, Tag } from '../components/ui';
import { Err, Field } from '../components/form';
import { useAuth } from '../auth/AuthContext';
import { friendlyError, isStaffRole } from '../lib/api';
import { myChildren, type MyChild } from '../lib/joinApi';
import {
  addFitnessTest,
  attributeLabels,
  dayLabel,
  fitnessSummary,
  getCareer,
  getFitnessTestTypes,
  latestAttributes,
  monthLabel,
  removeMetric,
  saveAssessment,
  type Career,
  type FitnessTestType,
} from '../lib/careerApi';
import { NoTeam, useMyKids } from './RealScreens';
import { MedicalSection } from './CareerProfile';
import { DevelopmentSection } from './DevelopmentSection';
import { LeaveTeamSection, PositionsSection, useProfileExtra } from './CareerAffiliations';
import { SelfStatsSection } from './CareerSelfStats';
import { IfaStatsSection } from './CareerIfaStats';
import { PlayerContactsSection } from './ContactsSection';
import { IfaTeamGamesLink } from './LeagueTable';
import { tx } from '../i18n';
import { positionLabel } from '../i18n/positions';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const today = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Jerusalem' });

export function RealCareerScreen({ playerId, onShowSample }: { playerId?: string; onShowSample: () => void }) {
  const { teams } = useAuth();
  const kids = useMyKids();
  // children who left every team stay here too: their career goes with them
  const [allMine, setAllMine] = useState<MyChild[]>([]);
  useEffect(() => {
    let alive = true;
    myChildren()
      .then((c) => alive && setAllMine(c))
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [teams.length]);
  const myKids = useMemo(() => {
    const seen = new Set<string>();
    const fromTeams = (kids ?? []).map((k) => ({ id: k.id, first_name: k.first_name }));
    const teamless = allMine.filter((c) => !c.team_ids.length).map((c) => ({ id: c.player_id, first_name: c.first_name }));
    return [...fromTeams, ...teamless].filter((k) => (seen.has(k.id) ? false : (seen.add(k.id), true)));
  }, [kids, allMine]);
  const direct = playerId && UUID.test(playerId) ? playerId : undefined;
  const [picked, setPicked] = useState<string | undefined>(undefined);
  const selected = direct ?? (picked && myKids.some((k) => k.id === picked) ? picked : myKids[0]?.id);
  const staffTeam = teams.find((t) => isStaffRole(t.role));

  return (
    <div className="ip-stack">
      <ScreenTitle title={tx('screens.RealCareerScreen.0')} />
      {!teams.length && !direct && !myKids.length ? (
        <NoTeam onShowSample={onShowSample} />
      ) : kids === null && !direct && !myKids.length ? (
        <p className="ip-muted">{tx('screens.RealCareerScreen.1')}</p>
      ) : !selected ? (
        <Card>
          <EmptyState
            icon="career"
            title={tx('screens.RealCareerScreen.2')}
            text={staffTeam ? tx('screens.RealCareerScreen.3') : tx('screens.RealCareerScreen.4')}
          />
          {staffTeam && (
            <div className="ip-btn-row">
              <Button variant="primary" icon="team" onClick={() => (window.location.hash = `myteam/${staffTeam.id}`)}>
                {tx('screens.RealCareerScreen.5')}{' '}{staffTeam.name}
              </Button>
            </div>
          )}
        </Card>
      ) : (
        <>
          {!direct && myKids.length > 1 && (
            <Segmented label={tx('screens.RealCareerScreen.6')} items={myKids.map((k) => ({ id: k.id, label: k.first_name }))} value={selected} onChange={setPicked} />
          )}
          <PlayerCareer key={selected} playerId={selected} />
        </>
      )}
    </div>
  );
}

/** A load error with the server's own words, so a missing migration or a bad row can be told apart. */
function careerLoadError(e: unknown): string {
  const err = e as { code?: string; message?: string };
  const code = err?.code ?? '';
  const msg = err?.message ?? String(e);
  if (code === 'PGRST202' || /Could not find the function/.test(msg)) return tx('screens.RealCareerScreen.7');
  if (code === '42P01' || /does not exist/.test(msg)) return tx('screens.RealCareerScreen.8', { v0: msg });
  if (/Failed to fetch/.test(msg)) return friendlyError(e);
  return tx('screens.RealCareerScreen.9', { v0: code ? `(${code}) ` : '', v1: msg });
}

function PlayerCareer({ playerId }: { playerId: string }) {
  const [career, setCareer] = useState<Career | null | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);
  const [sheet, setSheet] = useState<'assessment' | 'fitness' | null>(null);
  const { extra, reload: reloadExtra } = useProfileExtra(playerId);

  const load = useCallback(() => {
    return getCareer(playerId)
      .then((c) => {
        setCareer(c);
        setError(null);
      })
      .catch((e) => setError(careerLoadError(e)));
  }, [playerId]);
  useEffect(() => {
    void load();
  }, [load]);

  if (error) {
    return (
      <Card>
        <Err error={error} />
        <div className="ip-btn-row">
          <Button variant="secondary" size="sm" onClick={() => void load()}>
            {tx('screens.RealCareerScreen.10')}
          </Button>
        </div>
      </Card>
    );
  }
  if (career === undefined) return <p className="ip-muted">{tx('screens.RealCareerScreen.1')}</p>;
  if (career === null) {
    return (
      <Card>
        <EmptyState icon="career" title={tx('screens.RealCareerScreen.11')} text={tx('screens.RealCareerScreen.12')} />
      </Card>
    );
  }

  const p = career.player;
  const sport = career.sport ?? p.sport ?? 'football';
  const scoring = sport === 'football' || sport === 'basketball';
  const isBasket = sport === 'basketball';
  const goalsLabel = isBasket ? tx('screens.RealCareerScreen.13') : tx('screens.RealCareerScreen.14');
  const goals = isBasket ? career.totals.points : career.totals.goals;
  const t = career.totals;
  const rate = t.trainings ? Math.round((t.trainings_attended / t.trainings) * 100) : null;

  return (
    <>
      {!p.team_id && <NoCurrentTeam name={p.first_name} />}
      <Card tone="navy" className="ip-career-hero">
        <div className="ip-career-hero-id">
          <InitialsAvatar name={`${p.first_name} ${p.last_name}`} size={56} tone="lime" />
          <span>
            <strong>
              {p.first_name} {p.last_name}
            </strong>
            <span className="ip-on-navy-muted">{[p.shirt_number != null && `#${p.shirt_number}`, positionLabel(p.position), p.team_name].filter(Boolean).join(' · ')}</span>
            {p.team_id && sport === 'football' && <IfaTeamGamesLink teamId={p.team_id} className="ip-career-ifa-link" />}
          </span>
        </div>
        <div className="ip-career-hero-stats">
          <div>
            <strong>{t.appearances}</strong>
            <span>{tx('screens.RealCareerScreen.15')}</span>
          </div>
          {scoring && (
            <div>
              <strong className="ip-lime-text">{goals}</strong>
              <span>{goalsLabel}</span>
            </div>
          )}
          <div>
            <strong>{rate == null ? '–' : `${rate}%`}</strong>
            <span>{tx('screens.RealCareerScreen.16')}</span>
          </div>
        </div>
        {p.club && <span className="ip-on-navy-muted">{p.club}</span>}
      </Card>

      {extra && <PositionsSection career={career} extra={extra} onChanged={() => Promise.all([load(), reloadExtra()]).then(() => undefined)} />}
      <SelfStatsSection playerId={p.id} name={p.first_name} />
      {sport === 'football' && <IfaStatsSection playerId={p.id} name={p.first_name} teamName={p.team_name ?? ''} />}
      <MonthlyTrend career={career} sport={sport} />
      <Seasons career={career} scoring={scoring} goalsLabel={goalsLabel} isBasket={isBasket} />
      {career.assessments !== null && (
        <Athletic career={career} onAdd={setSheet} onChanged={load} />
      )}
      <DevelopmentSection playerId={p.id} name={p.first_name} />
      <PlayerContactsSection playerId={p.id} name={p.first_name} />
      <MedicalSection career={career} onChanged={load} />
      {extra && <LeaveTeamSection career={career} extra={extra} onChanged={() => Promise.all([load(), reloadExtra()]).then(() => undefined)} />}
      <Highlights career={career} isBasket={isBasket} />

      {career.edit_team_id && (
        <>
          <AssessmentSheet open={sheet === 'assessment'} playerId={p.id} teamId={career.edit_team_id} name={p.first_name} onClose={() => setSheet(null)} onSaved={load} />
          <FitnessSheet open={sheet === 'fitness'} playerId={p.id} teamId={career.edit_team_id} name={p.first_name} onClose={() => setSheet(null)} onSaved={load} />
        </>
      )}
    </>
  );
}

/** A child who left their team: the profile stays; the parent finds the next team or records an outside club. */
function NoCurrentTeam({ name }: { name: string }) {
  return (
    <Card>
      <p>
        <strong>{name}{' '}{tx('screens.RealCareerScreen.17')}</strong>{' '}{tx('screens.RealCareerScreen.18')}
      </p>
      <div className="ip-btn-row">
        <Button variant="primary" icon="team" onClick={() => (window.location.hash = 'find')}>
          {tx('screens.RealCareerScreen.19')}
        </Button>
      </div>
    </Card>
  );
}

function MonthlyTrend({ career, sport }: { career: Career; sport: string }) {
  // last 6 months, but drop leading months with nothing at all (keep at least 3)
  let months = career.monthly.slice(-6);
  const empty = (m: (typeof months)[number]) => !m.appearances && !m.goals && !m.points && !m.trainings;
  while (months.length > 3 && empty(months[0])) months = months.slice(1);
  const scoring = sport === 'football' || sport === 'basketball';
  const isBasket = sport === 'basketball';
  const series: ChartSeries[] = scoring
    ? [
        { label: isBasket ? tx('screens.RealCareerScreen.13') : tx('screens.RealCareerScreen.14'), color: CHART_BLUE },
        { label: tx('screens.RealCareerScreen.15'), color: CHART_LIME },
      ]
    : [
        { label: tx('screens.RealCareerScreen.20'), color: CHART_BLUE },
        { label: tx('screens.RealCareerScreen.15'), color: CHART_LIME },
      ];
  const data = months.map((m) => ({
    month: monthLabel(m.month),
    values: scoring ? [isBasket ? m.points : m.goals, m.appearances] : [m.trainings_attended, m.appearances],
  }));
  const nothing = months.every(empty);
  const last = months[months.length - 1];
  return (
    <section>
      <SectionHeader title={tx('screens.RealCareerScreen.21')} icon="career" />
      <Card>
        {nothing ? (
          <p className="ip-muted">{tx('screens.RealCareerScreen.22')}</p>
        ) : (
          <>
            <BarChart data={data} series={series} />
            {last && last.trainings > 0 && (
              <div className="ip-stats ip-stats--compact">
                <StatTile value={`${last.trainings_attended}/${last.trainings}`} label={tx('screens.RealCareerScreen.23', { v0: monthLabel(last.month) })} />
                <StatTile value={last.appearances} label={tx('screens.RealCareerScreen.24', { v0: monthLabel(last.month) })} />
              </div>
            )}
          </>
        )}
        <p className="ip-footnote">{scoring ? tx('screens.RealCareerScreen.25') : tx('screens.RealCareerScreen.26')}</p>
      </Card>
    </section>
  );
}

function Seasons({ career, scoring, goalsLabel, isBasket }: { career: Career; scoring: boolean; goalsLabel: string; isBasket: boolean }) {
  if (!career.seasons.length) return null;
  return (
    <section>
      <SectionHeader title={tx('screens.RealCareerScreen.27')} icon="calendar" />
      <Card padded={false}>
        <ul className="ip-career-seasons">
          {career.seasons.map((s) => (
            <li key={s.season + s.team_id}>
              <span className="ip-list-row-text">
                <span className="ip-list-row-title">{s.team_name}</span>
                <span className="ip-list-row-sub">{tx('screens.RealCareerScreen.28')}{' '}{s.season}</span>
              </span>
              <span className="ip-career-season-nums">
                <span>
                  <strong>{s.appearances}</strong>{' '}{tx('screens.RealCareerScreen.15')}
                </span>
                {scoring && (
                  <span>
                    <strong>{isBasket ? s.points : s.goals}</strong> {goalsLabel}
                  </span>
                )}
              </span>
            </li>
          ))}
        </ul>
      </Card>
    </section>
  );
}

function Athletic({ career, onAdd, onChanged }: { career: Career; onAdd: (s: 'assessment' | 'fitness') => void; onChanged: () => Promise<void> }) {
  const assessments = career.assessments ?? [];
  const attrs = latestAttributes(assessments);
  const tests = fitnessSummary(career.fitness ?? []);
  const editable = !!career.edit_team_id;
  const [manage, setManage] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const lastDate = assessments.length ? assessments[assessments.length - 1].date : null;

  async function remove(kind: 'assessment' | 'fitness', id: string) {
    if (!window.confirm(tx('screens.RealCareerScreen.29'))) return;
    try {
      await removeMetric(kind, id);
      await onChanged();
    } catch (e) {
      setError(friendlyError(e));
    }
  }

  return (
    <section>
      <SectionHeader title={tx('screens.RealCareerScreen.30')} icon="bolt" action={editable && (assessments.length || tests.length) ? (manage ? tx('screens.RealCareerScreen.31') : tx('screens.RealCareerScreen.32')) : undefined} onAction={() => setManage((v) => !v)} />
      <Card>
        {!attrs.length && !tests.length ? (
          <p className="ip-muted">{editable ? tx('screens.RealCareerScreen.33') : tx('screens.RealCareerScreen.34')}</p>
        ) : (
          <>
            {attrs.length > 0 && (
              <div className="ip-progress-list">
                {attrs.map((a) => (
                  <ProgressBar key={a.key} label={a.label} value={a.value * 10} display={`${a.value}/10`} delta={a.delta} />
                ))}
              </div>
            )}
            {lastDate && <p className="ip-footnote">{tx('screens.RealCareerScreen.35')}{dayLabel(lastDate)}{' '}{tx('screens.RealCareerScreen.36')}</p>}
            {tests.length > 0 && (
              <ul className="ip-fitness-list">
                {tests.map((f) => (
                  <li key={f.test}>
                    <span className="ip-list-row-text">
                      <span className="ip-list-row-title">{f.label}</span>
                      <span className="ip-list-row-sub">
                        {dayLabel(f.date)}
                        {f.count > 1 && !f.isBest && tx('screens.RealCareerScreen.37', { v0: fmt(f.best.value) })}
                      </span>
                    </span>
                    <span className="ip-fitness-value">
                      <strong dir="ltr">{fmt(f.value)}</strong> {f.unit}
                      {f.isBest ? (
                        <Tag tone="lime" icon="star">{tx('screens.RealCareerScreen.38')}</Tag>
                      ) : f.change != null && f.change !== 0 ? (
                        <Tag tone={f.better ? 'lime' : 'neutral'}>{`${f.change > 0 ? '+' : '−'}${fmt(Math.abs(f.change))}`}</Tag>
                      ) : null}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
        {manage && (
          <ul className="ip-fitness-list ip-fitness-list--manage">
            {[...assessments].reverse().map((a) => (
              <li key={a.id}>
                <span className="ip-list-row-text">
                  <span className="ip-list-row-title">{tx('screens.RealCareerScreen.39')}{' '}{dayLabel(a.date)}</span>
                  <span className="ip-list-row-sub">
                    {attributeLabels.filter((x) => a[x.key] != null).map((x) => `${x.label} ${a[x.key]}`).join(' · ')}
                  </span>
                </span>
                <button type="button" className="ip-icon-btn" aria-label={tx('screens.RealCareerScreen.40')} onClick={() => remove('assessment', a.id)}>
                  <Icon name="close" size={18} />
                </button>
              </li>
            ))}
            {[...(career.fitness ?? [])].reverse().map((f) => (
              <li key={f.id}>
                <span className="ip-list-row-text">
                  <span className="ip-list-row-title">{f.label} · {dayLabel(f.date)}</span>
                  <span className="ip-list-row-sub">
                    {fmt(f.value)} {f.unit}
                  </span>
                </span>
                <button type="button" className="ip-icon-btn" aria-label={tx('screens.RealCareerScreen.41')} onClick={() => remove('fitness', f.id)}>
                  <Icon name="close" size={18} />
                </button>
              </li>
            ))}
          </ul>
        )}
        <Err error={error} />
        {editable && (
          <div className="ip-btn-row">
            <Button variant="secondary" size="sm" icon="plus" onClick={() => onAdd('assessment')}>
              {tx('screens.RealCareerScreen.42')}
            </Button>
            <Button variant="secondary" size="sm" icon="plus" onClick={() => onAdd('fitness')}>
              {tx('screens.RealCareerScreen.43')}
            </Button>
          </div>
        )}
        {!editable && <p className="ip-footnote">{tx('screens.RealCareerScreen.44')}</p>}
      </Card>
    </section>
  );
}

const fmt = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(2).replace(/0$/, ''));

function Highlights({ career, isBasket }: { career: Career; isBasket: boolean }) {
  const items: { date: string; title: string; detail: string; icon: IconName }[] = [];
  const gm = career.goal_matches;
  if (gm.length) {
    const first = gm[0];
    items.push({ date: first.date, title: isBasket ? tx('screens.RealCareerScreen.45') : tx('screens.RealCareerScreen.46'), detail: tx('screens.RealCareerScreen.47', { v0: first.opponent }), icon: 'goal' });
  }
  if (isBasket) {
    const best = gm.reduce<(typeof gm)[number] | null>((b, m) => (!b || m.points > b.points ? m : b), null);
    if (best && gm.length > 1) items.push({ date: best.date, title: tx('screens.RealCareerScreen.48', { v0: best.points }), detail: tx('screens.RealCareerScreen.47', { v0: best.opponent }), icon: 'star' });
  } else {
    for (const m of gm) {
      if (m.goals >= 3) items.push({ date: m.date, title: m.goals === 3 ? tx('screens.RealCareerScreen.49') : tx('screens.RealCareerScreen.50', { v0: m.goals }), detail: tx('screens.RealCareerScreen.47', { v0: m.opponent }), icon: 'star' });
      else if (m.goals === 2) items.push({ date: m.date, title: tx('screens.RealCareerScreen.51'), detail: tx('screens.RealCareerScreen.47', { v0: m.opponent }), icon: 'goal' });
    }
  }
  for (const f of fitnessSummary(career.fitness ?? [])) {
    if (f.isBest) items.push({ date: f.date, title: tx('screens.RealCareerScreen.52', { v0: f.label }), detail: `${fmt(f.value)} ${f.unit}`, icon: 'bolt' });
  }
  if (!items.length) return null;
  items.sort((a, b) => b.date.localeCompare(a.date));
  return (
    <section>
      <SectionHeader title={tx('screens.RealCareerScreen.53')} icon="star" />
      <Card padded={false}>
        <ol className="ip-timeline">
          {items.slice(0, 6).map((h) => (
            <li key={h.date + h.title}>
              <span className={`ip-icon-tile ip-icon-tile--${h.icon === 'star' ? 'lime' : 'blue'}`}>
                <Icon name={h.icon} size={20} />
              </span>
              <span className="ip-list-row-text">
                <span className="ip-list-row-title">{h.title}</span>
                <span className="ip-list-row-sub">{h.detail}</span>
              </span>
              <Tag>{dayLabel(h.date).slice(0, 5)}</Tag>
            </li>
          ))}
        </ol>
      </Card>
    </section>
  );
}

function AssessmentSheet({ open, playerId, teamId, name, onClose, onSaved }: { open: boolean; playerId: string; teamId: string; name: string; onClose: () => void; onSaved: () => Promise<void> }) {
  const [date, setDate] = useState(today());
  const [vals, setVals] = useState<Record<string, number | null>>({});
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (open) {
      setDate(today());
      setVals({});
      setNote('');
      setError(null);
    }
  }, [open]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!attributeLabels.some((a) => vals[a.key] != null)) {
      setError(tx('screens.RealCareerScreen.54'));
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await saveAssessment({
        playerId,
        teamId,
        date,
        speed: vals.speed ?? null,
        stamina: vals.stamina ?? null,
        technique: vals.technique ?? null,
        vision: vals.vision ?? null,
        note,
      });
      await onSaved();
      onClose();
    } catch (err) {
      setError(friendlyError(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <BottomSheet open={open} onClose={onClose} title={tx('screens.RealCareerScreen.55', { v0: name })}>
      <form className="ip-form ip-form--sheet" onSubmit={submit}>
        <p className="ip-footnote">{tx('screens.RealCareerScreen.56')}{' '}{name}{' '}{tx('screens.RealCareerScreen.57')}</p>
        {attributeLabels.map((a) => (
          <div key={a.key} className="ip-rate-row">
            <span>{a.label}</span>
            <span className="ip-rate-scale" role="radiogroup" aria-label={a.label}>
              {Array.from({ length: 10 }, (_, i) => i + 1).map((n) => (
                <button
                  type="button"
                  key={n}
                  role="radio"
                  aria-checked={vals[a.key] === n}
                  className={vals[a.key] === n ? 'is-on' : ''}
                  onClick={() => setVals((v) => ({ ...v, [a.key]: v[a.key] === n ? null : n }))}
                >
                  {n}
                </button>
              ))}
            </span>
          </div>
        ))}
        <Field label={tx('screens.RealCareerScreen.58')}>
          <input className="ip-input" type="date" dir="ltr" max={today()} value={date} onChange={(e) => setDate(e.target.value)} required />
        </Field>
        <Field label={tx('screens.RealCareerScreen.59')}>
          <input className="ip-input" value={note} onChange={(e) => setNote(e.target.value.slice(0, 300))} placeholder={tx('screens.RealCareerScreen.60')} />
        </Field>
        <Err error={error} />
        <Button type="submit" variant="primary" block disabled={busy}>
          {busy ? tx('screens.RealCareerScreen.61') : tx('screens.RealCareerScreen.62')}
        </Button>
      </form>
    </BottomSheet>
  );
}

function FitnessSheet({ open, playerId, teamId, name, onClose, onSaved }: { open: boolean; playerId: string; teamId: string; name: string; onClose: () => void; onSaved: () => Promise<void> }) {
  const [types, setTypes] = useState<FitnessTestType[]>([]);
  const [test, setTest] = useState('');
  const [value, setValue] = useState('');
  const [date, setDate] = useState(today());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (!open) return;
    setValue('');
    setDate(today());
    setError(null);
    getFitnessTestTypes()
      .then((t) => {
        setTypes(t);
        setTest((cur) => cur || t[0]?.code || '');
      })
      .catch((e) => setError(friendlyError(e)));
  }, [open]);
  const unit = types.find((t) => t.code === test)?.unit ?? '';

  async function submit(e: FormEvent) {
    e.preventDefault();
    const v = Number(value.replace(',', '.'));
    if (!test || !value || !Number.isFinite(v) || v < 0) {
      setError(tx('screens.RealCareerScreen.63'));
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await addFitnessTest({ playerId, teamId, test, value: v, date, note: '' });
      await onSaved();
      onClose();
    } catch (err) {
      setError(friendlyError(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <BottomSheet open={open} onClose={onClose} title={tx('screens.RealCareerScreen.64', { v0: name })}>
      <form className="ip-form ip-form--sheet" onSubmit={submit}>
        <Field label={tx('screens.RealCareerScreen.65')}>
          <select className="ip-input" value={test} onChange={(e) => setTest(e.target.value)}>
            {types.map((t) => (
              <option key={t.code} value={t.code}>
                {t.label}
              </option>
            ))}
          </select>
        </Field>
        <Field label={unit ? tx('screens.RealCareerScreen.66', { v0: unit }) : tx('screens.RealCareerScreen.67')}>
          <input className="ip-input" inputMode="decimal" dir="ltr" value={value} onChange={(e) => setValue(e.target.value.replace(/[^\d.,]/g, '').slice(0, 8))} placeholder={tx('screens.RealCareerScreen.68')} required />
        </Field>
        <Field label={tx('screens.RealCareerScreen.58')}>
          <input className="ip-input" type="date" dir="ltr" max={today()} value={date} onChange={(e) => setDate(e.target.value)} required />
        </Field>
        <Err error={error} />
        <Button type="submit" variant="primary" block disabled={busy}>
          {busy ? tx('screens.RealCareerScreen.61') : tx('screens.RealCareerScreen.62')}
        </Button>
      </form>
    </BottomSheet>
  );
}
