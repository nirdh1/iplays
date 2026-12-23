/**
 * IFA roster review for team staff. A newer saved roster page from the IFA
 * site only proposes changes; the roster stays as it is until staff accept a
 * change. "Keep" leaves the roster as it is and is not asked again.
 */
import { useCallback, useEffect, useState } from 'react';
import { Icon } from '../components/Icon';
import { Button, Card, SectionHeader } from '../components/ui';
import { friendlyError } from '../lib/api';
import { decideRosterChanges, myRosterReviewCounts, teamRosterReview, type RosterReviewRow } from '../lib/ifaApi';
import { FEDERATION } from '../lib/features';
import { tx } from '../i18n';

const KIND_LABEL: Record<RosterReviewRow['kind'], string> = {
  added: tx('screens.RosterReview.0'),
  missing: tx('screens.RosterReview.1'),
  returned: tx('screens.RosterReview.2'),
  renamed: tx('screens.RosterReview.3'),
};

function rowTitle(r: RosterReviewRow): string {
  if (r.kind === 'renamed') return `${r.old_value ?? ''} ← ${r.new_value ?? ''}`;
  return r.player_name || r.new_value || r.old_value || tx('screens.RosterReview.4');
}

function rowHint(r: RosterReviewRow): string {
  switch (r.kind) {
    case 'added':
      return tx('screens.RosterReview.5');
    case 'missing':
      return tx('screens.RosterReview.6');
    case 'returned':
      return tx('screens.RosterReview.7');
    case 'renamed':
      return tx('screens.RosterReview.8');
  }
}

/** Home screen: one line per team with differences waiting. */
function RosterReviewHomeCardImpl() {
  const [rows, setRows] = useState<{ team_id: string; team_name: string; pending: number }[]>([]);
  useEffect(() => {
    void myRosterReviewCounts().then(setRows);
  }, []);
  if (!rows.length) return null;
  return (
    <>
      {rows.map((t) => (
        <button
          key={t.team_id}
          type="button"
          className="ip-card ip-card--padded ip-coach-entry"
          onClick={() => (window.location.hash = `myteam/${t.team_id}`)}
        >
          <span className="ip-icon-tile ip-icon-tile--lime">
            <Icon name="team" size={20} />
          </span>
          <span className="ip-list-row-text">
            <span className="ip-list-row-title">
              {tx('screens.RosterReview.9')}{' '}{t.pending}
            </span>
            <span className="ip-list-row-sub">{t.team_name}{' '}{tx('screens.RosterReview.10')}</span>
          </span>
          <Icon name="chevron" size={18} className="ip-muted" />
        </button>
      ))}
    </>
  );
}

/** Team screen (staff): the differences, each with accept / keep, plus bulk. */
function RosterReviewSectionImpl({ teamId, onChanged }: { teamId: string; onChanged: () => void }) {
  const [rows, setRows] = useState<RosterReviewRow[]>([]);
  const [picked, setPicked] = useState<Set<number>>(new Set());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const r = await teamRosterReview(teamId);
    setRows(r);
    setPicked(new Set(r.map((x) => x.id)));
  }, [teamId]);

  useEffect(() => {
    void load();
  }, [load]);

  if (!rows.length) return null;

  async function decide(ids: number[], accept: boolean) {
    if (!ids.length) return;
    setBusy(true);
    setError(null);
    try {
      await decideRosterChanges(ids, accept);
      await load();
      onChanged();
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      setBusy(false);
    }
  }

  const toggle = (id: number) =>
    setPicked((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  const chosen = rows.filter((r) => picked.has(r.id)).map((r) => r.id);

  return (
    <section>
      <SectionHeader title={tx('screens.RosterReview.11', { v0: rows.length })} icon="bell" />
      <Card padded={false}>
        <p className="ip-muted ip-pad">{tx('screens.RosterReview.12')}</p>
        {rows.map((r) => (
          <div key={r.id} className="ip-member ip-request">
            <label className="ip-check" style={{ flex: 1, minWidth: 0 }}>
              <input type="checkbox" checked={picked.has(r.id)} onChange={() => toggle(r.id)} disabled={busy} />
              <span className="ip-list-row-text">
                <span className="ip-list-row-title">
                  {rowTitle(r)}
                  {r.shirt_number != null && ` · ${r.shirt_number}`}
                </span>
                <span className="ip-list-row-sub">
                  {KIND_LABEL[r.kind]} · {rowHint(r)}
                </span>
              </span>
            </label>
            <span className="ip-find-actions">
              <Button variant="primary" size="sm" disabled={busy} onClick={() => void decide([r.id], true)}>
                {tx('screens.RosterReview.13')}
              </Button>
              <Button variant="ghost" size="sm" disabled={busy} onClick={() => void decide([r.id], false)}>
                {tx('screens.RosterReview.14')}
              </Button>
            </span>
          </div>
        ))}
        {error && <p className="ip-error ip-pad" role="alert">{error}</p>}
        {rows.length > 1 && (
          <div className="ip-btn-row ip-pad">
            <Button variant="primary" icon="check" disabled={busy || !chosen.length} onClick={() => void decide(chosen, true)}>
              {tx('screens.RosterReview.15')}{chosen.length})
            </Button>
            <Button variant="secondary" disabled={busy || !chosen.length} onClick={() => void decide(chosen, false)}>
              {tx('screens.RosterReview.16')}
            </Button>
          </div>
        )}
      </Card>
    </section>
  );
}


/** Hidden while FEDERATION is off (see lib/features). */
export function RosterReviewHomeCard() {
  return FEDERATION ? <RosterReviewHomeCardImpl /> : null;
}

/** Hidden while FEDERATION is off (see lib/features). */
export function RosterReviewSection(props: Parameters<typeof RosterReviewSectionImpl>[0]) {
  return FEDERATION ? <RosterReviewSectionImpl {...props} /> : null;
}
