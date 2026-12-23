/**
 * Career page: positions (primary + secondary, from a fixed list) and a
 * small "left the team" action. Affiliation history stays in the DB but is
 * no longer shown. Nothing changes at the IFA.
 */
import '../theme/career.css';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { BottomSheet } from '../components/shell';
import { Button, Card, SectionHeader, Segmented, Tag } from '../components/ui';
import { Err, Field } from '../components/form';
import { friendlyError } from '../lib/api';
import {
  footLabel,
  getProfileExtra,
  NO_POSITION,
  parentEndAffiliation,
  positionsBySport,
  setPlayerProfile,
  type Career,
  type ProfileExtra,
  type StrongFoot,
  type TeamAffiliation,
} from '../lib/careerApi';
import { tx } from '../i18n';
import { positionLabel } from '../i18n/positions';

const today = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Jerusalem' });

/** Loads the extra profile data once per player and hands it to both sections. */
export function useProfileExtra(playerId: string) {
  const [extra, setExtra] = useState<ProfileExtra | null | undefined>(undefined);
  const load = useCallback(
    () =>
      getProfileExtra(playerId)
        .then(setExtra)
        .catch(() => setExtra(null)), // migration not run yet: the sections stay hidden
    [playerId],
  );
  useEffect(() => {
    void load();
  }, [load]);
  return { extra, reload: load };
}

/* ---------------------------------------------------------------- positions */

export function PositionsSection({ career, extra, onChanged }: { career: Career; extra: ProfileExtra; onChanged: () => Promise<void> }) {
  const [open, setOpen] = useState(false);
  const p = career.player;
  const sport = career.sport ?? p.sport ?? 'football';
  const showFoot = sport === 'football';
  const editable = extra.can_edit;
  return (
    <section>
      <SectionHeader title={tx('screens.CareerAffiliations.0')} icon="user" action={editable ? tx('screens.CareerAffiliations.1') : undefined} onAction={() => setOpen(true)} />
      <Card>
        <div className="ip-profile-facts">
          <div>
            <span>{tx('screens.CareerAffiliations.2')}</span>
            <strong>{positionLabel(extra.position) || NO_POSITION}</strong>
          </div>
          {showFoot && (
            <div>
              <span>{tx('screens.CareerAffiliations.3')}</span>
              <strong>{p.strong_foot ? footLabel[p.strong_foot] : tx('screens.CareerAffiliations.4')}</strong>
            </div>
          )}
        </div>
        {extra.secondary_positions.length > 0 && (
          <div className="ip-position-tags">
            <span>{tx('screens.CareerAffiliations.5')}</span>
            <div>
              {extra.secondary_positions.map((x) => (
                <Tag key={x}>{positionLabel(x)}</Tag>
              ))}
            </div>
          </div>
        )}
      </Card>
      {editable && (
        <PositionsSheet open={open} career={career} extra={extra} sport={sport} showFoot={showFoot} onClose={() => setOpen(false)} onSaved={onChanged} />
      )}
    </section>
  );
}

function PositionsSheet({
  open,
  career,
  extra,
  sport,
  showFoot,
  onClose,
  onSaved,
}: {
  open: boolean;
  career: Career;
  extra: ProfileExtra;
  sport: string;
  showFoot: boolean;
  onClose: () => void;
  onSaved: () => Promise<void>;
}) {
  const p = career.player;
  const options = extra.position_list ?? positionsBySport[sport] ?? [];
  const [primary, setPrimary] = useState('');
  const [secondary, setSecondary] = useState<string[]>([]);
  const [foot, setFoot] = useState<StrongFoot | ''>('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (!open) return;
    // an old free-text position that isn't in the list starts as "not decided"
    setPrimary(options.length && !options.includes(extra.position) ? '' : extra.position);
    setSecondary(extra.secondary_positions);
    setFoot(p.strong_foot ?? '');
    setError(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const toggle = (x: string) => setSecondary((s) => (s.includes(x) ? s.filter((y) => y !== x) : [...s, x]));

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await setPlayerProfile(p.id, primary, secondary.filter((x) => x !== primary), foot || null);
      await onSaved();
      onClose();
    } catch (err) {
      setError(friendlyError(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <BottomSheet open={open} onClose={onClose} title={tx('screens.CareerAffiliations.6', { v0: p.first_name })}>
      <form className="ip-form ip-form--sheet" onSubmit={submit}>
        <Field label={tx('screens.CareerAffiliations.2')}>
          {options.length ? (
            <select className="ip-input" value={primary} onChange={(e) => setPrimary(e.target.value)}>
              <option value="">{NO_POSITION}</option>
              {options.map((o) => (
                <option key={o} value={o}>
                  {positionLabel(o)}
                </option>
              ))}
            </select>
          ) : (
            <input className="ip-input" value={primary} onChange={(e) => setPrimary(e.target.value.slice(0, 30))} placeholder={NO_POSITION} />
          )}
        </Field>
        {options.length > 0 && (
          <Field label={tx('screens.CareerAffiliations.7')}>
            <div className="ip-chip-row" role="group" aria-label={tx('screens.CareerAffiliations.5')}>
              {options
                .filter((o) => o !== primary)
                .map((o) => (
                  <button type="button" key={o} aria-pressed={secondary.includes(o)} className={`ip-chip ${secondary.includes(o) ? 'is-on' : ''}`} onClick={() => toggle(o)}>
                    {o}
                  </button>
                ))}
            </div>
          </Field>
        )}
        {showFoot && (
          <Field label={tx('screens.CareerAffiliations.3')}>
            <Segmented
              label={tx('screens.CareerAffiliations.3')}
              items={[
                { id: 'right', label: tx('screens.CareerAffiliations.8') },
                { id: 'left', label: tx('screens.CareerAffiliations.9') },
                { id: 'both', label: tx('screens.CareerAffiliations.10') },
              ]}
              value={foot as StrongFoot}
              onChange={(v) => setFoot(v === foot ? '' : v)}
            />
          </Field>
        )}
        <Err error={error} />
        <Button type="submit" variant="primary" block disabled={busy}>
          {busy ? tx('screens.CareerAffiliations.11') : tx('screens.CareerAffiliations.12')}
        </Button>
      </form>
    </BottomSheet>
  );
}

/* ------------------------------------------------------------- leave team */

/**
 * The "frameworks and history" list was removed from the UI (it did not add
 * to the experience). The data stays in the DB; only the "left the team"
 * action is kept, as a small card, so a parent or a player who owns their
 * profile can still record a move.
 */
export function LeaveTeamSection({ career, extra, onChanged }: { career: Career; extra: ProfileExtra; onChanged: () => Promise<void> }) {
  const [leaving, setLeaving] = useState<TeamAffiliation | null>(null);
  const active = extra.teams.filter((t) => !t.ended_on);
  if (!(extra.is_owner ?? extra.is_parent) || !active.length) return null;

  return (
    <section>
      <Card>
        <div className="ip-btn-row">
          {active.map((t) => (
            <Button key={`${t.team_id}-${t.started_on}`} variant="secondary" size="sm" onClick={() => setLeaving(t)}>
              {active.length > 1 ? tx('screens.CareerAffiliations.13', { v0: t.team_name }) : tx('screens.CareerAffiliations.14')}
            </Button>
          ))}
        </div>
      </Card>
      <LeaveSheet team={leaving} career={career} self={!extra.is_parent} onClose={() => setLeaving(null)} onSaved={onChanged} />
    </section>
  );
}

function LeaveSheet({
  team,
  career,
  self,
  onClose,
  onSaved,
}: {
  team: TeamAffiliation | null;
  career: Career;
  /** The player themself (not a parent) is marking the move. */
  self: boolean;
  onClose: () => void;
  onSaved: () => Promise<void>;
}) {
  const [confirming, setConfirming] = useState(false);
  const [moved, setMoved] = useState('');
  const [date, setDate] = useState(today());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (team) {
      setMoved('');
      setDate(today());
      setError(null);
      setConfirming(false);
    }
  }, [team]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!team) return;
    // First press only asks for confirmation; the second one saves.
    if (!confirming) {
      setConfirming(true);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await parentEndAffiliation(career.player.id, team.team_id, moved.trim(), date);
      await onSaved();
      onClose();
    } catch (err) {
      setError(friendlyError(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <BottomSheet open={team !== null} onClose={onClose} title={team ? tx('screens.CareerAffiliations.15', { v0: career.player.first_name, v1: team.team_name }) : tx('screens.CareerAffiliations.16')}>
      <form className="ip-form ip-form--sheet" onSubmit={submit}>
        {confirming && team ? (
          <>
            <p>
              <strong>{self ? tx('screens.CareerAffiliations.17', { v0: team.team_name }) : tx('screens.CareerAffiliations.18', { v0: career.player.first_name, v1: team.team_name })}</strong>
            </p>
            <p className="ip-footnote">
              {tx('screens.CareerAffiliations.19')}
            </p>
            <Err error={error} />
            <Button type="submit" variant="primary" block disabled={busy}>
              {busy ? tx('screens.CareerAffiliations.11') : tx('screens.CareerAffiliations.20')}
            </Button>
            <Button type="button" variant="secondary" block disabled={busy} onClick={() => setConfirming(false)}>
              {tx('screens.CareerAffiliations.21')}
            </Button>
          </>
        ) : (
          <>
            <Field label={tx('screens.CareerAffiliations.22')}>
              <input className="ip-input" value={moved} onChange={(e) => setMoved(e.target.value.slice(0, 80))} placeholder={tx('screens.CareerAffiliations.23')} />
            </Field>
            <Field label={tx('screens.CareerAffiliations.24')}>
              <input className="ip-input" type="date" dir="ltr" value={date} onChange={(e) => setDate(e.target.value)} required />
            </Field>
            <p className="ip-footnote">
              {tx('screens.CareerAffiliations.25')}{' '}{career.player.first_name}{' '}{tx('screens.CareerAffiliations.26')}
            </p>
            <Button type="submit" variant="primary" block>
              {tx('screens.CareerAffiliations.27')}
            </Button>
          </>
        )}
      </form>
    </BottomSheet>
  );
}
