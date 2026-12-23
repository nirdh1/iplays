import { useEffect, useState } from 'react';
import { friendlyError } from '../lib/api';
import { getCareer, type Career } from '../lib/careerApi';
import { ErrorNote, Loading, NoData, SourceTag } from './StateView';
import { tx } from '../i18n';
import { positionLabel } from '../i18n/positions';

/** Player card, read only, from player_career() (same rules as V1). */
export function PlayerScreen({ playerId }: { playerId: string }) {
  const [career, setCareer] = useState<Career | null | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    setCareer(undefined);
    getCareer(playerId)
      .then((c) => live && setCareer(c))
      .catch((e) => live && setError(friendlyError(e)));
    return () => {
      live = false;
    };
  }, [playerId]);

  if (error) return <ErrorNote message={error} />;
  if (career === undefined) return <Loading />;
  if (career === null) return <NoData>{tx('os.PlayerScreen.0')}</NoData>;
  const { player: p, totals: t } = career;
  const rate = t.trainings ? Math.round((t.trainings_attended / t.trainings) * 100) : null;
  const lastAssess = career.assessments?.length ? career.assessments[career.assessments.length - 1] : null;
  const validUntil = career.medical?.length ? career.medical.map((m) => m.valid_until).sort().slice(-1)[0] : null;

  return (
    <div className="os-stack">
      <a className="os-back" href="#os/teams">
        {tx('os.PlayerScreen.1')}
      </a>
      <section className="os-card os-player">
        <span className="os-shirt os-shirt--lg">{p.shirt_number ?? '–'}</span>
        <div>
          <h2>
            {p.first_name} {p.last_name}
          </h2>
          <p className="os-muted">{[positionLabel(p.position), p.birth_year ? tx('os.PlayerScreen.2', { v0: p.birth_year }) : null, p.team_name].filter(Boolean).join(' · ')}</p>
        </div>
      </section>

      <section className="os-card">
        <div className="os-card__head">
          <h2>{tx('os.PlayerScreen.3')}</h2>
          <SourceTag source="db" />
        </div>
        <div className="os-kpis">
          <div className="os-kpi">
            <strong>{rate === null ? '—' : `${rate}%`}</strong>
            <span>{rate === null ? tx('os.PlayerScreen.4') : tx('os.PlayerScreen.5', { v0: t.trainings_attended, v1: t.trainings })}</span>
          </div>
          <div className="os-kpi">
            <strong>{t.appearances}</strong>
            <span>{tx('os.PlayerScreen.6')}</span>
          </div>
          <div className="os-kpi">
            <strong>{t.goals}</strong>
            <span>{tx('os.PlayerScreen.7')}</span>
          </div>
        </div>
      </section>

      <section className="os-card">
        <div className="os-card__head">
          <h2>{tx('os.PlayerScreen.8')}</h2>
          <SourceTag source="coach" />
        </div>
        {career.assessments === null ? (
          <NoData>{tx('os.PlayerScreen.9')}</NoData>
        ) : !lastAssess ? (
          <NoData>{tx('os.PlayerScreen.10')}</NoData>
        ) : (
          <div className="os-kpis">
            {(
              [
                ['speed', tx('os.PlayerScreen.11')],
                ['stamina', tx('os.PlayerScreen.12')],
                ['technique', tx('os.PlayerScreen.13')],
                ['vision', tx('os.PlayerScreen.14')],
              ] as const
            ).map(([k, label]) => (
              <div className="os-kpi" key={k}>
                <strong>{lastAssess[k] ?? '—'}</strong>
                <span>{label}</span>
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="os-card">
        <h2>{tx('os.PlayerScreen.15')}</h2>
        <ul className="os-list os-list--plain">
          <li>{tx('os.PlayerScreen.16')}</li>
          <li>{tx('os.PlayerScreen.17')}{' '}{career.medical === null ? tx('os.PlayerScreen.18') : validUntil ? tx('os.PlayerScreen.19', { v0: validUntil.split('-').reverse().join('.') }) : tx('os.PlayerScreen.20')}{tx('os.PlayerScreen.21')}</li>
        </ul>
      </section>

      <section className="os-state os-state--planned">
        <h2>{tx('os.PlayerScreen.22')}</h2>
        <p className="os-muted">{tx('os.PlayerScreen.23')}</p>
      </section>
    </div>
  );
}
