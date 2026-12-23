/**
 * "Derby" card on the parent / player home (user 2026-11-09): the child's birth
 * year in the sister clubs of the house (north / south / center) side by side,
 * to push kids to train more, personal trainings included. Team averages only:
 * team_derby() never returns a child's own numbers.
 */
import { useCallback, useEffect, useState } from 'react';
import { Card, SectionHeader } from '../components/ui';
import { supabase } from '../lib/supabase';
import type { MyTeam, Player } from '../lib/api';
import { AddTrainingButton } from './CalendarExtras';
import { tx } from '../i18n';

export interface DerbyArea {
  area: string;
  teams: number;
  enough: boolean;
  kids: number | null;
  team_per_week: number | null;
  personal_per_kid_week: number | null;
  pct_kids_personal: number | null;
  personal_total: number | null;
}
export interface Derby {
  birth_year: number;
  weeks: number;
  our_area: string;
  areas: DerbyArea[];
  /** the caller's own children in this team only */
  mine?: { player_id: string; first_name: string; personal: number }[];
}

/** Trainings per kid per week: team trainings held + personal ones logged. */
export const totalPerWeek = (a: DerbyArea) => (a.team_per_week === null || a.personal_per_kid_week === null ? null : a.team_per_week + a.personal_per_kid_week);

/** The headline that pushes: who leads and by how much, from our side. */
export function derbyHeadline(d: Derby): string {
  const ours = d.areas.find((a) => a.area === d.our_area);
  const others = d.areas.filter((a) => a.area !== d.our_area && a.enough);
  if (!ours?.enough || !others.length) return '';
  const best = [...others].sort((a, b) => (b.personal_per_kid_week ?? 0) - (a.personal_per_kid_week ?? 0))[0];
  const diff = (best.personal_per_kid_week ?? 0) - (ours.personal_per_kid_week ?? 0);
  const perMonth = Math.round(Math.abs(diff) * 4 * 10) / 10;
  if (perMonth < 0.5) return tx('screens.DerbyCard.0', { v0: d.our_area, v1: best.area });
  if (diff > 0) return tx('screens.DerbyCard.1', { v0: best.area, v1: perMonth, v2: d.our_area });
  return tx('screens.DerbyCard.2', { v0: d.our_area, v1: d.our_area, v2: perMonth, v3: best.area });
}

const fmt = (v: number | null, digits = 1) => (v === null ? '—' : v.toFixed(digits));

export function DerbyHomeCard({ team, kids }: { team: MyTeam; kids: (Player & { team: MyTeam })[] }) {
  const [d, setD] = useState<Derby | null | undefined>(undefined);
  const load = useCallback(() => {
    if (!supabase) return setD(null);
    supabase
      .rpc('team_derby', { p_team: team.id, p_weeks: 4 })
      .then(({ data, error }) => setD(error || !data ? null : (data as Derby)));
  }, [team.id]);
  useEffect(load, [load]);
  if (!d) return null;
  const shown = d.areas.filter((a) => a.enough);
  if (shown.length < 2) return null;
  const maxTotal = Math.max(...shown.map((a) => totalPerWeek(a) ?? 0), 1);
  const headline = derbyHeadline(d);
  const myKids = kids.filter((k) => k.team.id === team.id);
  return (
    <section>
      <SectionHeader title={tx('screens.DerbyCard.3', { v0: d.birth_year, v1: shown.map((a) => a.area).join(tx('screens.DerbyCard.18')) })} icon="trophy" />
      <Card className="ip-derby">
        {headline && <p className="ip-derby-headline">{headline}</p>}
        <div className="ip-derby-areas">
          {shown.map((a) => {
            const total = totalPerWeek(a) ?? 0;
            const teamW = ((a.team_per_week ?? 0) / maxTotal) * 100;
            const persW = ((a.personal_per_kid_week ?? 0) / maxTotal) * 100;
            return (
              <div key={a.area} className={`ip-derby-area${a.area === d.our_area ? ' is-us' : ''}`}>
                <div className="ip-derby-row">
                  <strong>
                    {a.area}
                    {a.area === d.our_area ? tx('screens.DerbyCard.4') : ''}
                  </strong>
                  <span className="ip-derby-total">{fmt(total)}{' '}{tx('screens.DerbyCard.5')}</span>
                </div>
                <div className="ip-derby-bar" aria-hidden="true">
                  <span className="ip-derby-bar-team" style={{ inlineSize: `${teamW}%` }} />
                  <span className="ip-derby-bar-personal" style={{ inlineSize: `${persW}%` }} />
                </div>
                <div className="ip-derby-sub">
                  <span>{tx('screens.DerbyCard.6')}{' '}{fmt(a.team_per_week)}</span>
                  <span>{tx('screens.DerbyCard.7')}{' '}{fmt(a.personal_per_kid_week)}</span>
                  <span>{a.pct_kids_personal ?? 0}{tx('screens.DerbyCard.8')}</span>
                  <span>{tx('screens.DerbyCard.9')}{' '}{a.personal_total ?? 0}{' '}{tx('screens.DerbyCard.10')}</span>
                </div>
              </div>
            );
          })}
        </div>
        <ul className="ip-derby-legend">
          <li className="is-team">{tx('screens.DerbyCard.11')}</li>
          <li className="is-personal">{tx('screens.DerbyCard.12')}</li>
        </ul>
        {(d.mine ?? []).map((k) => (
          <p key={k.player_id} className="ip-derby-mine">
            {k.personal > 0
              ? tx('screens.DerbyCard.13', { v0: k.first_name, v1: k.personal, v2: d.weeks, v3: d.our_area, v4: d.our_area })
              : tx('screens.DerbyCard.14', { v0: k.first_name, v1: d.weeks, v2: d.our_area })}
          </p>
        ))}
        {myKids.length > 0 && (
          <AddTrainingButton teams={[team]} kids={myKids} onAdded={load} label={tx('screens.DerbyCard.15')} variant="primary" logDone />
        )}
        <p className="ip-muted ip-derby-note">
          {tx('screens.DerbyCard.16')}{d.weeks}{' '}{tx('screens.DerbyCard.17')}
        </p>
      </Card>
    </section>
  );
}
