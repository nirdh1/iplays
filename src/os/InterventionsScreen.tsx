/**
 * Management interventions (phase A): list and one intervention's life cycle
 * identify -> decide -> act -> check -> result. Metrics are measured by the
 * server from real rows; "no data" is shown as such, never as 0.
 * Before/after is shown with a causality caveat (Stitch decision tracking).
 */
import { useEffect, useState } from 'react';
import { friendlyError } from '../lib/api';
import {
  METRIC_HE,
  OUTCOME_HE,
  STATUS_HE,
  actOnIntervention,
  cancelIntervention,
  closeIntervention,
  fmtMetric,
  getIntervention,
  isOpen,
  israelDate,
  listInterventions,
  measureIntervention,
  ownerOptions,
  type Intervention,
  type InterventionDetail,
  type LogEntry,
  type Outcome,
  type OwnerOption,
} from './interventionsApi';
import { ErrorNote, Loading, NoData, SourceTag } from './StateView';
import { intlLocale } from '../i18n/format';
import { tx } from '../i18n';

const fmtDate = (iso: string | null) => (iso ? new Date(iso.length === 10 ? `${iso}T12:00:00` : iso).toLocaleDateString(intlLocale(), { day: 'numeric', month: 'numeric', year: '2-digit' }) : '');
const fmtWhen = (iso: string) =>
  new Date(iso).toLocaleString(intlLocale(), { day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Jerusalem' });

export function InterventionsScreen({ id }: { id?: string }) {
  return id ? <InterventionPage key={id} id={id} /> : <InterventionList />;
}

type Filter = 'open' | 'done' | 'all';

function InterventionList() {
  const [list, setList] = useState<Intervention[] | null | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter>('open');
  useEffect(() => {
    listInterventions(null)
      .then((d) => setList(d ?? []))
      .catch((e) => setError(friendlyError(e)));
  }, []);
  if (error) return <ErrorNote message={error} />;
  if (list === undefined) return <Loading />;
  const shown = (list ?? []).filter((i) => (filter === 'all' ? true : filter === 'open' ? isOpen(i.status) : !isOpen(i.status)));
  const clubs = new Set((list ?? []).map((i) => i.club_id));
  return (
    <div className="os-stack">
      <div className="os-row os-row--between">
        <div className="os-seg" role="group" aria-label={tx('os.InterventionsScreen.0')}>
          {(['open', 'done', 'all'] as Filter[]).map((f) => (
            <button key={f} type="button" aria-pressed={filter === f} className={filter === f ? 'is-on is-present' : ''} onClick={() => setFilter(f)}>
              {f === 'open' ? tx('os.InterventionsScreen.1') : f === 'done' ? tx('os.InterventionsScreen.2') : tx('os.InterventionsScreen.3')}
            </button>
          ))}
        </div>
        <a className="os-btn os-btn--ghost" href="#os/dashboard">
          {tx('os.InterventionsScreen.4')}
        </a>
      </div>
      {(list ?? []).length === 0 ? (
        <NoData>
          {tx('os.InterventionsScreen.5')}
        </NoData>
      ) : shown.length === 0 ? (
        <NoData>{filter === 'open' ? tx('os.InterventionsScreen.6') : tx('os.InterventionsScreen.7')}</NoData>
      ) : (
        <ul className="os-ivlist">
          {shown.map((i) => (
            <li key={i.id}>
              <a href={`#os/interventions/${i.id}`} className={`os-ivcard is-${i.status}${i.overdue ? ' is-overdue' : ''}`}>
                <span className="os-ivcard__top">
                  <span className={`os-chip os-iv-status is-${i.status}`}>{STATUS_HE[i.status]}</span>
                  {i.overdue && <span className="os-chip os-chip--warn">{tx('os.InterventionsScreen.8')}</span>}
                  <span className="os-muted os-small">
                    {i.team_name ?? tx('os.InterventionsScreen.9')}
                    {clubs.size > 1 && i.club_name ? ` · ${i.club_name}` : ''}
                  </span>
                </span>
                <strong>{i.title}</strong>
                <span className="os-ivcard__meta">
                  <span>{tx('os.InterventionsScreen.10')}{' '}{i.owner_name ?? tx('os.InterventionsScreen.11')}</span>
                  {i.due_on && <span>{tx('os.InterventionsScreen.12')}{' '}{fmtDate(i.due_on)}</span>}
                  <span>
                    {fmtMetric(i.metric, i.baseline_value)} ← {fmtMetric(i.metric, i.current_value ?? null)}
                  </span>
                </span>
              </a>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

const STEPS = [
  { id: 'identify', label: tx('os.InterventionsScreen.13') },
  { id: 'decide', label: tx('os.InterventionsScreen.14') },
  { id: 'act', label: tx('os.InterventionsScreen.15') },
  { id: 'check', label: tx('os.InterventionsScreen.16') },
  { id: 'result', label: tx('os.InterventionsScreen.17') },
];
function stepOf(i: Intervention) {
  if (i.status === 'closed' || i.status === 'canceled') return 4;
  if (i.status === 'checking') return 3;
  if (i.status === 'in_progress') return 2;
  return 1;
}

function InterventionPage({ id }: { id: string }) {
  const [iv, setIv] = useState<InterventionDetail | null | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const load = () =>
    getIntervention(id)
      .then((d) => setIv(d ?? null))
      .catch((e) => setError(friendlyError(e)));
  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);
  const run = async (f: () => Promise<unknown>) => {
    setBusy(true);
    setError(null);
    try {
      await f();
      await load();
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      setBusy(false);
    }
  };

  if (iv === undefined && !error) return <Loading />;
  if (!iv)
    return (
      <div className="os-stack">
        {error && <ErrorNote message={error} />}
        <NoData>{tx('os.InterventionsScreen.18')}</NoData>
        <a className="os-back" href="#os/interventions">
          {tx('os.InterventionsScreen.19')}
        </a>
      </div>
    );

  const m = METRIC_HE[iv.metric];
  const open = isOpen(iv.status);
  const step = stepOf(iv);
  const diff = iv.baseline_value !== null && iv.current_value !== null ? Number(iv.current_value) - Number(iv.baseline_value) : null;

  return (
    <div className="os-stack os-iv">
      <a className="os-back" href="#os/interventions">
        {tx('os.InterventionsScreen.20')}
      </a>
      <header className="os-iv__head">
        <span className="os-muted os-small">
          {iv.team_name ?? tx('os.InterventionsScreen.9')}{' '}{tx('os.InterventionsScreen.21')}{' '}{fmtDate(iv.created_at)}
        </span>
        <h2>{iv.title}</h2>
        <div className="os-row">
          <span className={`os-chip os-iv-status is-${iv.status}`}>{STATUS_HE[iv.status]}</span>
          {iv.overdue && <span className="os-chip os-chip--warn">{tx('os.InterventionsScreen.22')}</span>}
          {iv.outcome && <span className="os-chip">{OUTCOME_HE[iv.outcome]}</span>}
        </div>
      </header>

      <ol className="os-steps" aria-label={tx('os.InterventionsScreen.23')}>
        {STEPS.map((s, k) => (
          <li key={s.id} className={k < step ? 'is-done' : k === step ? 'is-now' : ''} aria-current={k === step ? 'step' : undefined}>
            <span>{k + 1}</span>
            {s.label}
          </li>
        ))}
      </ol>

      {error && <ErrorNote message={error} />}

      <section className="os-card">
        <div className="os-card__head">
          <h3>{tx('os.InterventionsScreen.24')}</h3>
          <SourceTag source="db" />
        </div>
        <p className="os-muted os-small">{m.label}{tx('os.InterventionsScreen.25')}</p>
        <div className="os-iv__ba">
          <div>
            <span className="os-muted os-small">{tx('os.InterventionsScreen.26')}{' '}{fmtDate(iv.baseline_at)}</span>
            <strong>{fmtMetric(iv.metric, iv.baseline_value)}</strong>
          </div>
          <div aria-hidden="true" className="os-iv__arrow">
            ←
          </div>
          <div>
            <span className="os-muted os-small">{iv.current_at ? tx('os.InterventionsScreen.27', { v0: fmtWhen(iv.current_at) }) : tx('os.InterventionsScreen.28')}</span>
            <strong>{iv.current_at ? fmtMetric(iv.metric, iv.current_value) : tx('os.InterventionsScreen.29')}</strong>
          </div>
          {diff !== null && (
            <div className={`os-iv__diff ${diff > 0 === m.higherIsBetter && diff !== 0 ? 'is-up' : diff === 0 ? '' : 'is-down'}`}>
              {diff === 0 ? tx('os.InterventionsScreen.30') : `${diff > 0 ? '+' : ''}${iv.metric === 'form_ppg' ? diff.toFixed(1) : Math.round(diff)}${m.unit}`}
            </div>
          )}
        </div>
        {iv.baseline_value === null && <p className="os-muted os-small">{tx('os.InterventionsScreen.31')}</p>}
        <p className="os-muted os-small">{tx('os.InterventionsScreen.32')}</p>
        {open && iv.can_work && (
          <button type="button" className="os-btn os-btn--ghost" disabled={busy} onClick={() => run(() => measureIntervention(iv.id))}>
            {tx('os.InterventionsScreen.33')}
          </button>
        )}
      </section>

      <section className="os-card">
        <h3>{tx('os.InterventionsScreen.34')}</h3>
        <dl className="os-insight__dl">
          <dt>{tx('os.InterventionsScreen.35')}</dt>
          <dd>{iv.why || '—'}</dd>
          <dt>{tx('os.InterventionsScreen.36')}</dt>
          <dd>{iv.action_plan || '—'}</dd>
          <dt>{tx('os.InterventionsScreen.37')}</dt>
          <dd>{iv.owner_name ?? tx('os.InterventionsScreen.11')}</dd>
          <dt>{tx('os.InterventionsScreen.38')}</dt>
          <dd>{iv.due_on ? fmtDate(iv.due_on) : tx('os.InterventionsScreen.11')}</dd>
        </dl>
        {open && iv.can_manage && <ManageForm iv={iv} busy={busy} run={run} />}
      </section>

      {open && iv.can_work && (
        <section className="os-card">
          <h3>{tx('os.InterventionsScreen.39')}</h3>
          <div className="os-row">
            {iv.status !== 'in_progress' && (
              <button type="button" className="os-btn" disabled={busy} onClick={() => run(() => actOnIntervention(iv.id, 'status', 'in_progress'))}>
                {tx('os.InterventionsScreen.40')}
              </button>
            )}
            {iv.status !== 'checking' && (
              <button type="button" className="os-btn" disabled={busy} onClick={() => run(() => actOnIntervention(iv.id, 'status', 'checking'))}>
                {tx('os.InterventionsScreen.41')}
              </button>
            )}
          </div>
          <NoteForm busy={busy} onSave={(t) => run(() => actOnIntervention(iv.id, 'note', t))} />
        </section>
      )}

      {open && iv.can_manage && <CloseForm iv={iv} busy={busy} run={run} />}

      {!open && iv.conclusion && (
        <section className="os-card">
          <h3>{tx('os.InterventionsScreen.42')}</h3>
          <p>{iv.conclusion}</p>
        </section>
      )}

      <section className="os-card">
        <h3>{tx('os.InterventionsScreen.43')}</h3>
        {iv.log.length === 0 ? (
          <NoData>{tx('os.InterventionsScreen.44')}</NoData>
        ) : (
          <ol className="os-ivlog">
            {iv.log.map((l, k) => (
              <li key={k}>
                <span className="os-muted os-small">
                  {fmtWhen(l.at)} · {l.actor_name ?? tx('os.InterventionsScreen.45')}
                </span>
                <span>{logText(l, iv)}</span>
              </li>
            ))}
          </ol>
        )}
      </section>
    </div>
  );
}

function logText(l: LogEntry, iv: Intervention) {
  switch (l.action) {
    case 'opened':
      return tx('os.InterventionsScreen.46', { v0: fmtMetric(iv.metric, l.value) });
    case 'status':
      return tx('os.InterventionsScreen.47', { v0: STATUS_HE[(l.data.to as Intervention['status']) ?? 'open'] });
    case 'note':
      return l.note ?? '';
    case 'owner':
      return tx('os.InterventionsScreen.48');
    case 'due':
      return tx('os.InterventionsScreen.49', { v0: fmtDate((l.data.due_on as string) ?? null) });
    case 'plan':
      return tx('os.InterventionsScreen.50', { v0: l.note ?? '' });
    case 'measured':
      return tx('os.InterventionsScreen.51', { v0: fmtMetric(iv.metric, l.value) });
    case 'closed':
      return tx('os.InterventionsScreen.52', { v0: OUTCOME_HE[(l.data.outcome as Outcome) ?? 'inconclusive'], v1: fmtMetric(iv.metric, l.value) });
    case 'canceled':
      return tx('os.InterventionsScreen.53', { v0: l.note ?? '' });
  }
}

function NoteForm({ busy, onSave }: { busy: boolean; onSave: (t: string) => void }) {
  const [t, setT] = useState('');
  return (
    <form
      className="os-form os-form--one os-form--inline"
      onSubmit={(e) => {
        e.preventDefault();
        if (t.trim()) {
          onSave(t.trim());
          setT('');
        }
      }}
    >
      <label className="os-form__full">
        {tx('os.InterventionsScreen.54')}
        <textarea rows={2} value={t} onChange={(e) => setT(e.target.value)} maxLength={2000} placeholder={tx('os.InterventionsScreen.55')} />
      </label>
      <button type="submit" className="os-btn os-btn--ghost" disabled={busy || !t.trim()}>
        {tx('os.InterventionsScreen.56')}
      </button>
    </form>
  );
}

type Run = (f: () => Promise<unknown>) => Promise<void>;

function ManageForm({ iv, busy, run }: { iv: Intervention; busy: boolean; run: Run }) {
  const [owners, setOwners] = useState<OwnerOption[] | null>(null);
  const [owner, setOwner] = useState(iv.owner_id ?? '');
  const [due, setDue] = useState(iv.due_on ?? israelDate(14));
  const [plan, setPlan] = useState(iv.action_plan);
  useEffect(() => {
    ownerOptions(iv.club_id, iv.team_id)
      .then((d) => setOwners(d ?? []))
      .catch(() => setOwners([]));
  }, [iv.club_id, iv.team_id]);
  const save = () =>
    run(async () => {
      if ((owner || null) !== (iv.owner_id || null)) await actOnIntervention(iv.id, 'owner', owner);
      if (due !== iv.due_on) await actOnIntervention(iv.id, 'due', due);
      if (plan.trim() !== iv.action_plan) await actOnIntervention(iv.id, 'plan', plan);
    });
  return (
    <details className="os-iv__manage">
      <summary>{tx('os.InterventionsScreen.57')}</summary>
      <div className="os-form os-form--inline">
        <label>
          {tx('os.InterventionsScreen.37')}
          <select value={owner} onChange={(e) => setOwner(e.target.value)} disabled={!owners}>
            <option value="">{tx('os.InterventionsScreen.58')}</option>
            {(owners ?? []).map((o) => (
              <option key={o.user_id} value={o.user_id}>
                {o.name} · {o.role}
              </option>
            ))}
          </select>
        </label>
        <label>
          {tx('os.InterventionsScreen.38')}
          <input type="date" value={due} min={israelDate(0)} max={israelDate(180)} onChange={(e) => setDue(e.target.value)} />
        </label>
        <label className="os-form__full">
          {tx('os.InterventionsScreen.36')}
          <textarea rows={3} value={plan} onChange={(e) => setPlan(e.target.value)} maxLength={1000} />
        </label>
        <button type="button" className="os-btn" disabled={busy} onClick={save}>
          {tx('os.InterventionsScreen.59')}
        </button>
      </div>
    </details>
  );
}

function CloseForm({ iv, busy, run }: { iv: Intervention; busy: boolean; run: Run }) {
  const [outcome, setOutcome] = useState<Outcome | ''>('');
  const [text, setText] = useState('');
  const [reason, setReason] = useState('');
  const ok = outcome !== '' && text.trim().length >= 10;
  return (
    <section className="os-card">
      <h3>{tx('os.InterventionsScreen.60')}</h3>
      <p className="os-muted os-small">{tx('os.InterventionsScreen.61')}</p>
      <div className="os-seg os-seg--wrap" role="radiogroup" aria-label={tx('os.InterventionsScreen.17')}>
        {(Object.keys(OUTCOME_HE) as Outcome[]).map((o) => (
          <button key={o} type="button" role="radio" aria-checked={outcome === o} className={outcome === o ? 'is-on is-present' : ''} onClick={() => setOutcome(o)}>
            {OUTCOME_HE[o]}
          </button>
        ))}
      </div>
      <div className="os-form os-form--one os-form--inline">
        <label className="os-form__full">
          {tx('os.InterventionsScreen.42')}
          <textarea rows={3} value={text} onChange={(e) => setText(e.target.value)} maxLength={2000} placeholder={tx('os.InterventionsScreen.62')} />
        </label>
        <button type="button" className="os-btn" disabled={busy || !ok} onClick={() => run(() => closeIntervention(iv.id, outcome as Outcome, text.trim()))}>
          {tx('os.InterventionsScreen.63')}
        </button>
        {!ok && <span className="os-muted os-small">{tx('os.InterventionsScreen.64')}</span>}
      </div>
      <details className="os-iv__manage">
        <summary>{tx('os.InterventionsScreen.65')}</summary>
        <div className="os-form os-form--inline">
          <label className="os-form__full">
            {tx('os.InterventionsScreen.66')}
            <input value={reason} onChange={(e) => setReason(e.target.value)} maxLength={300} placeholder={tx('os.InterventionsScreen.67')} />
          </label>
          <button type="button" className="os-btn os-btn--ghost" disabled={busy || reason.trim().length < 3} onClick={() => run(() => cancelIntervention(iv.id, reason.trim()))}>
            {tx('os.InterventionsScreen.68')}
          </button>
        </div>
      </details>
    </section>
  );
}
