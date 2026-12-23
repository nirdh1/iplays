import { venueText } from '../lib/venueLink';
/**
 * Executive Decision Cockpit, phase A (user approval 2026-11-11).
 * Area A: today's pitches (planned only; live status comes with phase C).
 * Area B: decision hub: three insights, each "what happened / why / what to do",
 *         linked to one intervention (opened once, never duplicated).
 * Area C (trends) stays in DashboardScreen with the existing components.
 */
import { useEffect, useState } from 'react';
import { friendlyError } from '../lib/api';
import type { Insight, SetupStep } from './insights';
import {
  STATUS_HE,
  israelDate,
  isOpen,
  listInterventions,
  openIntervention,
  ownerOptions,
  todaySessions,
  type Intervention,
  type OwnerOption,
  type TodaySession,
} from './interventionsApi';
import { ErrorNote, Loading, NoData, SourceTag } from './StateView';
import { intlLocale } from '../i18n/format';
import { tx } from '../i18n';

const LEVEL_HE = { critical: tx('os.Cockpit.0'), warn: tx('os.Cockpit.1'), chance: tx('os.Cockpit.2') };
const hhmm = (iso: string) => new Date(iso).toLocaleTimeString(intlLocale(), { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Jerusalem' });

/** Area A. Only what the calendar says; never a "live" state without a check-in. */
export function TodayPitches({ club }: { club: string }) {
  const [rows, setRows] = useState<TodaySession[] | null | undefined>(undefined);
  useEffect(() => {
    let live = true;
    setRows(undefined);
    todaySessions(club)
      .then((d) => live && setRows(d ?? null))
      .catch(() => live && setRows(null));
    return () => {
      live = false;
    };
  }, [club]);
  const now = Date.now();
  return (
    <section className="os-card os-cockpit__live" aria-labelledby="ck-live">
      <div className="os-card__head">
        <h2 id="ck-live">{tx('os.Cockpit.3')}</h2>
        <span className="os-badge os-badge--planned">{tx('os.Cockpit.4')}</span>
      </div>
      <p className="os-muted os-small">
        {tx('os.Cockpit.5')}
      </p>
      {rows === undefined ? (
        <Loading />
      ) : rows === null ? (
        <NoData>{tx('os.Cockpit.6')}</NoData>
      ) : rows.length === 0 ? (
        <NoData>{tx('os.Cockpit.7')}</NoData>
      ) : (
        <ul className="os-today">
          {rows.map((s) => {
            const start = new Date(s.starts_at).getTime();
            const end = start + s.duration_min * 60000;
            const when = now > end ? tx('os.Cockpit.8') : now >= start ? tx('os.Cockpit.9') : tx('os.Cockpit.10', { v0: hhmm(s.starts_at) });
            return (
              <li key={s.session_id}>
                <span className="os-today__time">{hhmm(s.starts_at)}</span>
                <span className="os-today__team">
                  <strong>{s.team_name}</strong>
                  <small>{venueText(s.location) || tx('os.Cockpit.11')}</small>
                </span>
                <span className="os-today__state">
                  <span className="os-chip os-chip--off">{when}</span>
                  {!s.has_plan && <span className="os-chip os-chip--warn">{tx('os.Cockpit.12')}</span>}
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

/** Area B. */
export function DecisionHub({ club, insights, canManage }: { club: string; insights: Insight[]; canManage: boolean }) {
  const [list, setList] = useState<Intervention[] | null | undefined>(undefined);
  const [opening, setOpening] = useState<Insight | null>(null);
  const reload = () =>
    listInterventions(club)
      .then((d) => setList(d ?? []))
      .catch(() => setList(null));
  useEffect(() => {
    setList(undefined);
    reload();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [club]);
  const openByKey = new Map((list ?? []).filter((i) => isOpen(i.status)).map((i) => [i.insight_key, i]));
  const open = (list ?? []).filter((i) => isOpen(i.status));
  const overdue = open.filter((i) => i.overdue).length;
  const checking = open.filter((i) => i.status === 'checking').length;

  return (
    <section className="os-card os-cockpit__hub" aria-labelledby="ck-hub">
      <div className="os-card__head">
        <h2 id="ck-hub">{tx('os.Cockpit.13')}</h2>
        <SourceTag source="db" />
      </div>
      {insights.length === 0 ? (
        <p className="os-muted">{tx('os.Cockpit.14')}</p>
      ) : (
        <div className="os-dash__actions">
          {insights.map((x, i) => {
            const linked = openByKey.get(x.key);
            return (
              <article key={x.key} className={`os-dash__action os-insight is-${x.level}`} data-insight={x.key}>
                <span className="os-dash__level">
                  {i + 1}. {LEVEL_HE[x.level]}
                </span>
                <h3>{x.title}</h3>
                <dl className="os-insight__dl">
                  <dt>{tx('os.Cockpit.15')}</dt>
                  <dd>{x.what}</dd>
                  <dt>{tx('os.Cockpit.16')}</dt>
                  <dd>{x.why}</dd>
                  <dt>{tx('os.Cockpit.17')}</dt>
                  <dd>{x.todo}</dd>
                </dl>
                <div className="os-row os-insight__actions">
                  {linked ? (
                    <a className="os-btn" href={`#os/interventions/${linked.id}`}>
                      {tx('os.Cockpit.18')}{' '}{STATUS_HE[linked.status]}
                    </a>
                  ) : canManage ? (
                    <button type="button" className="os-btn" onClick={() => setOpening(x)} disabled={list === undefined}>
                      {tx('os.Cockpit.19')}
                    </button>
                  ) : null}
                  <a className="os-btn os-btn--ghost" href={x.href}>
                    {x.cta}
                  </a>
                </div>
              </article>
            );
          })}
        </div>
      )}
      <a className="os-cockpit__open" href="#os/interventions">
        {list === undefined
          ? tx('os.Cockpit.20')
          : list === null
            ? tx('os.Cockpit.21')
            : tx('os.Cockpit.22', { v0: open.length, v1: checking ? tx('os.Cockpit.43', { v0: checking }) : '', v2: overdue ? tx('os.Cockpit.44', { v0: overdue }) : '' })}
      </a>
      {opening && (
        <OpenSheet
          club={club}
          insight={opening}
          onClose={() => setOpening(null)}
          onDone={(id) => {
            setOpening(null);
            reload();
            window.location.hash = `os/interventions/${id}`;
          }}
        />
      )}
    </section>
  );
}

function OpenSheet({ club, insight, onClose, onDone }: { club: string; insight: Insight; onClose: () => void; onDone: (id: string) => void }) {
  const [title, setTitle] = useState(insight.title);
  const [why, setWhy] = useState(`${insight.what} ${insight.why}`);
  const [plan, setPlan] = useState(insight.todo);
  const [owner, setOwner] = useState('');
  const [due, setDue] = useState(israelDate(14));
  const [owners, setOwners] = useState<OwnerOption[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    ownerOptions(club, insight.teamId)
      .then((d) => setOwners(d ?? []))
      .catch(() => setOwners([]));
  }, [club, insight.teamId]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const r = await openIntervention({
        club,
        team: insight.teamId,
        kind: insight.kind,
        title,
        why,
        plan,
        owner: owner || null,
        due,
        context: insight.context,
      });
      onDone(r.id);
    } catch (err) {
      setError(friendlyError(err));
      setBusy(false);
    }
  };

  return (
    <div className="os-sheet" role="dialog" aria-modal="true" aria-label={tx('os.Cockpit.19')}>
      <div className="os-sheet__panel">
        <div className="os-card__head">
          <h2>{tx('os.Cockpit.19')}</h2>
          <button type="button" className="os-icon-btn" aria-label={tx('os.Cockpit.23')} onClick={onClose}>
            ✕
          </button>
        </div>
        <p className="os-muted os-small">
          {tx('os.Cockpit.24')}
        </p>
        <form className="os-form os-iv__form" onSubmit={submit}>
          <label className="os-form__full">
            {tx('os.Cockpit.25')}
            <input value={title} onChange={(e) => setTitle(e.target.value)} required minLength={3} maxLength={160} />
          </label>
          <label className="os-form__full">
            {tx('os.Cockpit.26')}
            <textarea rows={3} value={why} onChange={(e) => setWhy(e.target.value)} maxLength={1000} />
          </label>
          <label className="os-form__full">
            {tx('os.Cockpit.27')}
            <textarea rows={3} value={plan} onChange={(e) => setPlan(e.target.value)} maxLength={1000} />
          </label>
          <label>
            {tx('os.Cockpit.28')}
            <select value={owner} onChange={(e) => setOwner(e.target.value)} disabled={!owners}>
              <option value="">{owners ? tx('os.Cockpit.29') : tx('os.Cockpit.30')}</option>
              {(owners ?? []).map((o) => (
                <option key={o.user_id} value={o.user_id}>
                  {o.name} · {o.role}
                </option>
              ))}
            </select>
          </label>
          <label>
            {tx('os.Cockpit.31')}
            <input type="date" value={due} min={israelDate(0)} max={israelDate(180)} onChange={(e) => setDue(e.target.value)} required />
          </label>
          {error && <ErrorNote message={error} />}
          <div className="os-row os-form__full">
            <button type="submit" className="os-btn" disabled={busy}>
              {busy ? tx('os.Cockpit.32') : tx('os.Cockpit.33')}
            </button>
            <button type="button" className="os-btn os-btn--ghost" onClick={onClose}>
              {tx('os.Cockpit.34')}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

/** "What's missing for the full picture": real steps, each with its link. Hidden once all are done. */
export function SetupGuide({ steps }: { steps: SetupStep[] }) {
  const done = steps.filter((s) => s.done).length;
  if (done === steps.length) return null;
  return (
    <section className="os-card os-setup" aria-labelledby="ck-setup">
      <div className="os-card__head">
        <h2 id="ck-setup">{tx('os.Cockpit.35')}</h2>
        <span className="os-setup__count">
          {done}{' '}{tx('os.Cockpit.36')}{' '}{steps.length}
        </span>
      </div>
      <span className="os-bar" aria-hidden="true">
        <span style={{ width: `${Math.max(4, (100 * done) / steps.length)}%` }} />
      </span>
      <ol className="os-setup__list">
        {steps.map((s) => (
          <li key={s.id} className={s.done ? 'is-done' : ''}>
            <span className="os-setup__mark" aria-hidden="true">
              {s.done ? '✓' : ''}
            </span>
            <span className="os-setup__text">
              <strong>{s.label}</strong>
              <small>{s.detail}</small>
            </span>
            {!s.done && (
              <a className="os-btn os-btn--ghost os-btn--sm" href={s.href}>
                {s.cta}
              </a>
            )}
          </li>
        ))}
      </ol>
    </section>
  );
}

/** Quick ways from the cockpit to the rest of the professional side. */
export function QuickLinks({ openCount }: { openCount: number | null }) {
  const scrollTo = (id: string) => document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  return (
    <nav className="os-quick" aria-label={tx('os.Cockpit.37')}>
      <a href="#os/interventions">{tx('os.Cockpit.38')}{openCount ? ` (${openCount})` : ''}</a>
      <button type="button" onClick={() => scrollTo('ck-duel')}>
        {tx('os.Cockpit.39')}
      </button>
      <button type="button" onClick={() => scrollTo('ck-trends')}>
        {tx('os.Cockpit.40')}
      </button>
      <a href="#os/library">{tx('os.Cockpit.41')}</a>
      <a href="#club/search">{tx('os.Cockpit.42')}</a>
    </nav>
  );
}
