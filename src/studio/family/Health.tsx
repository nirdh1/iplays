import { useCallback, useEffect, useState } from 'react';
import { Icon } from '../../components/Icon';
import { ErrorLine, Loading } from '../ui';
import { useAuth } from '../../auth/AuthContext';
import {
  HEALTH_QUESTIONS, friendly, healthFor, healthState, healthStatus, signHealth,
  type Child, type HealthDeclaration, type HealthStatus,
} from '../data';
import { intlLocale } from '../../i18n/format';
import { tx } from '../../i18n';

const fmtDate = (d: string) => new Date(d.length === 10 ? d + 'T12:00:00' : d).toLocaleDateString(intlLocale(), { day: 'numeric', month: 'numeric', year: 'numeric' });

/**
 * The family's health declaration for one child: yes/no questions, a short note, and a
 * signature. Kept as history; signing again replaces it for the coming year.
 */
export function HealthCard({ child }: { child: Child }) {
  const [h, setH] = useState<HealthDeclaration | null | undefined>(undefined);
  const [editing, setEditing] = useState(false);
  const [failed, setFailed] = useState(false);
  const load = useCallback(() => {
    healthFor(child.player_id).then((x) => { setH(x); setFailed(false); }).catch(() => { setH(null); setFailed(true); });
  }, [child.player_id]);
  useEffect(load, [load]);
  if (h === undefined) return <section className="st-card"><Loading /></section>;
  if (failed) return null; // before the SQL runs
  const state = healthState(h);
  const who = child.is_self ? tx('studio.family.Health.0') : tx('studio.family.Health.1', { v0: child.first_name });
  const coaches = child.is_self ? tx('studio.family.Health.2') : tx('studio.family.Health.3', { v0: child.first_name });
  return (
    <section className="st-card" style={{ display: 'grid', gap: 10 }} aria-label={tx('studio.family.Health.4')}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <Icon name="shield" size={20} />
        <h2 style={{ margin: 0, flex: 1 }}>{tx('studio.family.Health.4')}{' '}{who}</h2>
        {state === 'none' ? <span className="st-tag amber">{tx('studio.family.Health.5')}</span>
          : state === 'expired' ? <span className="st-tag amber">{tx('studio.family.Health.6')}</span>
          : <span className="st-tag sky">{tx('studio.family.Health.7')}</span>}
      </div>
      {editing ? (
        <HealthForm child={child} before={h} onDone={(saved) => { setEditing(false); if (saved) load(); }} />
      ) : (
        <>
          {h ? (
            <span className="st-mut">
              {tx('studio.family.Health.8')}{fmtDate(h.signed_at)}{' '}{tx('studio.family.Health.9')}{' '}{h.signer_name}{tx('studio.family.Health.10')}{' '}{fmtDate(h.valid_until)}.
              {h.any_yes ? tx('studio.family.Health.11', { v0: coaches }) : ''}
            </span>
          ) : (
            <span className="st-mut">{tx('studio.family.Health.12')}</span>
          )}
          <button type="button" className={h && state !== 'expired' ? 'st-btn line' : 'st-btn'} style={{ justifySelf: 'start' }} onClick={() => setEditing(true)}>
            {h ? tx('studio.family.Health.13') : tx('studio.family.Health.14')}
          </button>
        </>
      )}
    </section>
  );
}

function HealthForm({ child, before, onDone }: { child: Child; before: HealthDeclaration | null; onDone: (saved: boolean) => void }) {
  const { profile } = useAuth();
  const [answers, setAnswers] = useState<Record<string, boolean | undefined>>({});
  const [details, setDetails] = useState('');
  const [signer, setSigner] = useState(profile?.full_name ?? before?.signer_name ?? '');
  const [agree, setAgree] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const anyYes = HEALTH_QUESTIONS.some((q) => answers[q.id] === true);
  const subject = child.is_self ? tx('studio.family.Health.15') : tx('studio.family.Health.16', { v0: child.first_name });
  return (
    <form className="st-form" onSubmit={async (e) => {
      e.preventDefault();
      setError('');
      if (HEALTH_QUESTIONS.some((q) => answers[q.id] === undefined)) return setError(tx('studio.family.Health.17'));
      if (signer.trim().length < 2) return setError(tx('studio.family.Health.18'));
      if (!agree) return setError(tx('studio.family.Health.19'));
      setBusy(true);
      try {
        await signHealth(child.player_id, Object.fromEntries(HEALTH_QUESTIONS.map((q) => [q.id, !!answers[q.id]])), details.trim(), signer.trim());
        onDone(true);
      } catch (x) {
        setError(friendly(x));
        setBusy(false);
      }
    }}>
      <span className="st-mut">{tx('studio.family.Health.20')}{' '}{subject}.</span>
      {HEALTH_QUESTIONS.map((q, i) => (
        <div key={q.id} role="group" aria-label={q.text} style={{ display: 'grid', gap: 6, paddingBottom: 8, borderBottom: '1px solid rgba(255,255,255,.06)' }}>
          <span>{i + 1}. {q.text}</span>
          <div style={{ display: 'flex', gap: 6 }}>
            {([[false, tx('studio.family.Health.21')], [true, tx('studio.family.Health.22')]] as const).map(([v, l]) => (
              <button key={l} type="button" className={answers[q.id] === v ? 'st-toggle on' : 'st-toggle'} aria-pressed={answers[q.id] === v}
                onClick={() => setAnswers((a) => ({ ...a, [q.id]: v }))}>{l}</button>
            ))}
          </div>
        </div>
      ))}
      {anyYes && (
        <>
          <span className="st-tag amber" style={{ justifySelf: 'start', whiteSpace: 'normal' }}>{tx('studio.family.Health.23')}</span>
          <label>{tx('studio.family.Health.24')}<textarea rows={2} maxLength={500} placeholder={tx('studio.family.Health.25')} value={details} onChange={(e) => setDetails(e.target.value)} /></label>
          <small className="st-mut">{tx('studio.family.Health.26')}</small>
        </>
      )}
      <label>{tx('studio.family.Health.27')}<input maxLength={80} autoComplete="name" value={signer} onChange={(e) => setSigner(e.target.value)} /></label>
      <label style={{ display: 'flex', alignItems: 'flex-start', gap: 8, flexDirection: 'row' }}>
        <input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} style={{ width: 20, height: 20, flex: 'none', marginTop: 2 }} />
        <span>{child.is_self ? tx('studio.family.Health.28') : tx('studio.family.Health.29')}{' '}{tx('studio.family.Health.30')}</span>
      </label>
      <small className="st-mut">{tx('studio.family.Health.31')}{' '}{child.is_self ? tx('studio.family.Health.2') : tx('studio.family.Health.3', { v0: child.first_name })}{' '}{tx('studio.family.Health.32')}</small>
      <ErrorLine text={error} />
      <div className="st-actions">
        <button className="st-btn" disabled={busy}>{busy ? tx('studio.family.Health.33') : tx('studio.family.Health.34')}</button>
        <button type="button" className="st-btn plain" onClick={() => onDone(false)}>{tx('studio.family.Health.35')}</button>
      </div>
    </form>
  );
}

/** For the coach (owner): the trainee's declaration status, and what to read when a "yes" was marked. */
export function CoachHealthCard({ business, playerId, firstName }: { business: string; playerId: string; firstName: string }) {
  const [h, setH] = useState<HealthStatus | null | undefined>(undefined);
  useEffect(() => { healthStatus(business).then((rows) => setH(rows.find((r) => r.player_id === playerId) ?? null)); }, [business, playerId]);
  if (h === undefined || h === null) return null;
  const state = healthState(h);
  return (
    <section className="st-card" style={{ display: 'grid', gap: 8 }} aria-label={tx('studio.family.Health.4')}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <Icon name="shield" size={20} />
        <h2 style={{ margin: 0, flex: 1 }}>{tx('studio.family.Health.4')}</h2>
        {state === 'none' ? <span className="st-tag amber">{tx('studio.family.Health.36')}</span>
          : state === 'expired' ? <span className="st-tag amber">{tx('studio.family.Health.6')}</span>
          : state === 'yes' ? <span className="st-tag red">{tx('studio.family.Health.37')}</span>
          : <span className="st-tag sky">{tx('studio.family.Health.38')}</span>}
      </div>
      {state === 'none' && <span className="st-mut">{tx('studio.family.Health.39')}{' '}{firstName}{' '}{tx('studio.family.Health.40')}</span>}
      {state === 'expired' && <span className="st-mut">{tx('studio.family.Health.41')}{fmtDate(h.valid_until!)}{tx('studio.family.Health.42')}</span>}
      {state === 'ok' && <span className="st-mut">{tx('studio.family.Health.8')}{fmtDate(h.signed_at!)}{tx('studio.family.Health.43')}{' '}{fmtDate(h.valid_until!)}.</span>}
      {state === 'yes' && (
        <>
          <span className="st-mut">{tx('studio.family.Health.8')}{fmtDate(h.signed_at!)}{tx('studio.family.Health.44')}</span>
          <ul style={{ margin: 0, paddingInlineStart: 18, display: 'grid', gap: 4 }}>
            {HEALTH_QUESTIONS.filter((q) => h.answers?.[q.id]).map((q) => <li key={q.id}>{q.text}</li>)}
          </ul>
          {h.details && <span><b>{tx('studio.family.Health.45')}</b> {h.details}</span>}
          <small className="st-mut">{tx('studio.family.Health.46')}</small>
        </>
      )}
    </section>
  );
}

/** Family home: a one-line nudge when the declaration is missing or expired. Hidden otherwise. */
export function HealthNudge({ child }: { child: Child }) {
  const [state, setState] = useState<ReturnType<typeof healthState> | null>(null);
  useEffect(() => {
    setState(null);
    healthFor(child.player_id).then((h) => setState(healthState(h)), () => setState(null));
  }, [child.player_id]);
  if (state !== 'none' && state !== 'expired') return null;
  return (
    <a className="st-todo" href="#studio/family/profile">
      <span className="ic"><Icon name="shield" size={22} /></span>
      <span className="grow"><b>{state === 'none' ? tx('studio.family.Health.47') : tx('studio.family.Health.48')}</b><span className="sub">{tx('studio.family.Health.49')}</span></span>
      <Icon name="chevron" size={18} />
    </a>
  );
}
