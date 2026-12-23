import { useEffect, useState } from 'react';
import { friendlyError } from '../lib/api';
import { getAssignment, unassignPlan, type Assignment } from './plans/api';
import { ErrorNote, Loading, SourceTag } from './StateView';
import { intlLocale } from '../i18n/format';
import { tx } from '../i18n';

type SnapBlock = Assignment['snapshot']['blocks'][number] & { minutes?: number };

/** The plan assigned to one training (the frozen snapshot), on the session page. */
export function SessionPlanCard({ sessionId }: { sessionId: string }) {
  const [a, setA] = useState<Assignment | null | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    getAssignment(sessionId).then(setA).catch((e) => setError(friendlyError(e)));
  }, [sessionId]);

  const unassign = async () => {
    if (!window.confirm(tx('os.SessionPlanCard.0'))) return;
    setBusy(true);
    try {
      await unassignPlan(sessionId);
      setA(null);
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      setBusy(false);
    }
  };

  if (error) return <ErrorNote message={error} />;
  if (a === undefined) return <Loading />;
  if (!a)
    return (
      <section className="os-card">
        <div className="os-card__head">
          <h2>{tx('os.SessionPlanCard.1')}</h2>
        </div>
        <p className="os-muted">{tx('os.SessionPlanCard.2')}</p>
        <a className="os-btn os-btn--ghost" href="#os/plans">
          {tx('os.SessionPlanCard.3')}
        </a>
      </section>
    );
  const p = a.snapshot;
  const blocks = (p.blocks ?? []) as SnapBlock[];
  return (
    <section className="os-card">
      <div className="os-card__head">
        <h2>{tx('os.SessionPlanCard.4')}{' '}{p.title}</h2>
        <span className="os-ex-card__tags">
          <span className="os-chip os-chip--done">{p.total_min}{' '}{tx('os.SessionPlanCard.5')}</span>
          <SourceTag source="coach" />
        </span>
      </div>
      {p.goal && <p className="os-muted">{tx('os.SessionPlanCard.6')}{' '}{p.goal}</p>}
      <ol className="os-plan-lines">
        {blocks.map((b, i) => (
          <li key={i}>
            <span>
              {b.kind === 'stations' ? tx('os.SessionPlanCard.7', { v0: b.title ? `: ${b.title}` : '' }) : b.kind === 'break' ? b.title || tx('os.SessionPlanCard.8') : b.exercise?.title ?? b.title}
              {b.kind === 'stations' && (
                <span className="os-muted os-small">
                  {' '}
                  · {b.stations.length}{' '}{tx('os.SessionPlanCard.9')}{' '}{b.groups}{' '}{tx('os.SessionPlanCard.10')}{' '}{b.rounds}×{b.station_min}{' '}{tx('os.SessionPlanCard.11')}{' '}{b.transition_min}{' '}{tx('os.SessionPlanCard.12')}{' '}
                  {b.stations.map((s) => s.exercise?.title ?? s.title).join(' / ')}
                </span>
              )}
            </span>
            <span className="os-chip">{b.minutes ?? '—'}{' '}{tx('os.SessionPlanCard.5')}</span>
          </li>
        ))}
      </ol>
      <p className="os-muted os-small">{tx('os.SessionPlanCard.13')}{' '}{new Date(a.assigned_at).toLocaleDateString(intlLocale())}{tx('os.SessionPlanCard.14')}</p>
      <div className="os-row os-row--start">
        {a.plan_id && (
          <a className="os-btn os-btn--ghost" href={`#os/plans/${a.plan_id}`}>
            {tx('os.SessionPlanCard.15')}
          </a>
        )}
        <button type="button" className="os-btn os-btn--ghost" onClick={unassign} disabled={busy}>
          {tx('os.SessionPlanCard.16')}
        </button>
      </div>
    </section>
  );
}
