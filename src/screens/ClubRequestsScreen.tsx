/**
 * #clubrequests — requests to manage a club or join its staff, for the people
 * who approve them (club owner / admins; platform admins for clubs with no
 * admin yet). Platform admins also build the club catalog from IFA teams here.
 */
import { useCallback, useEffect, useState } from 'react';
import { Icon } from '../components/Icon';
import { Button, Card, EmptyState, SectionHeader, Tag } from '../components/ui';
import { Err } from '../components/form';
import { friendlyError } from '../lib/api';
import { isPlatformAdmin } from '../lib/ifaApi';
import {
  catalogClubTeams,
  clubError,
  clubStatusLabel,
  ifaClubSuggestions,
  pendingClubs,
  setClubStatus,
  type PendingClub,
  pendingClubAccessRequests,
  reviewClubAccess,
  teamRoleLabel,
  type AccessRequest,
  type IfaClubSuggestion,
} from '../lib/clubApi';
import '../theme/club.css';
import { FEDERATION } from '../lib/features';
import { tx } from '../i18n';

const errText = (e: unknown) => clubError(e) ?? friendlyError(e);

export function ClubRequestsScreen({ onBack }: { onBack: () => void }) {
  const [requests, setRequests] = useState<AccessRequest[] | null>(null);
  const [admin, setAdmin] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setRequests(await pendingClubAccessRequests());
    } catch (e) {
      setError(errText(e));
    }
  }, []);

  useEffect(() => {
    void load();
    void isPlatformAdmin().then(setAdmin);
  }, [load]);

  const review = async (r: AccessRequest, approve: boolean) => {
    const note = approve ? '' : window.prompt(tx('screens.ClubRequestsScreen.0')) ?? '';
    setError(null);
    try {
      await reviewClubAccess(r.id, approve, note);
      await load();
    } catch (e) {
      setError(errText(e));
    }
  };

  return (
    <div className="ip-stack ip-club">
      <div className="ip-backbar">
        <button type="button" className="ip-icon-btn ip-icon-btn--soft" aria-label={tx('screens.ClubRequestsScreen.1')} onClick={onBack}>
          <Icon name="back" size={20} />
        </button>
        <h1>{tx('screens.ClubRequestsScreen.2')}</h1>
        <span />
      </div>
      <Err error={error} />
      <SectionHeader title={requests ? tx('screens.ClubRequestsScreen.3', { v0: requests.length }) : tx('screens.ClubRequestsScreen.4')} icon="shield" />
      {requests === null ? (
        <p className="ip-muted">{tx('screens.ClubRequestsScreen.5')}</p>
      ) : requests.length === 0 ? (
        <Card>
          <EmptyState icon="check" title={tx('screens.ClubRequestsScreen.6')} text={tx('screens.ClubRequestsScreen.7')} />
        </Card>
      ) : (
        <Card padded={false}>
          {requests.map((r) => (
            <div key={r.id} className="ip-club-row ip-club-request">
              <span className="ip-list-row-text">
                <span className="ip-list-row-title">
                  {r.requester} · {r.kind === 'club_admin' ? tx('screens.ClubRequestsScreen.8') : tx('screens.ClubRequestsScreen.9', { v0: teamRoleLabel[r.team_role] })}
                  {r.club_name}
                </span>
                <span className="ip-club-tags">
                  {r.club_city && <span className="ip-list-row-sub">{r.club_city}</span>}
                  {!r.managed && <Tag tone="warning">{clubStatusLabel.catalog}</Tag>}
                  {r.role_title && <Tag tone="navy">{r.role_title}</Tag>}
                  {r.teams.map((t) => (
                    <Tag key={t.id}>{t.name}</Tag>
                  ))}
                </span>
                {r.message && <span className="ip-list-row-sub">“{r.message}”</span>}
                {r.contact_phone && (
                  <a className="ip-list-row-sub" href={`tel:${r.contact_phone}`} dir="ltr">
                    {r.contact_phone}
                  </a>
                )}
                {!r.managed && r.kind === 'club_admin' && (
                  <span className="ip-list-row-sub">{tx('screens.ClubRequestsScreen.10')}</span>
                )}
              </span>
              <Button variant="primary" size="sm" onClick={() => review(r, true)}>
                {tx('screens.ClubRequestsScreen.11')}
              </Button>
              <Button variant="ghost" size="sm" onClick={() => review(r, false)}>
                {tx('screens.ClubRequestsScreen.12')}
              </Button>
            </div>
          ))}
        </Card>
      )}
      {admin && <PendingClubs />}
      {admin && <IfaCatalog />}
    </div>
  );
}

/** Super Admin: clubs and academies opened at sign-up, waiting for approval. Approving opens club powers and Club OS. */
function PendingClubs() {
  const [rows, setRows] = useState<PendingClub[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(async () => {
    try {
      setRows(await pendingClubs());
    } catch (e) {
      setError(errText(e));
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);
  const decide = async (c: PendingClub, ok: boolean) => {
    setError(null);
    try {
      await setClubStatus(c.club_id, ok ? 'verified' : 'suspended');
      await load();
    } catch (e) {
      setError(errText(e));
    }
  };
  return (
    <>
      <SectionHeader title={rows ? tx('screens.ClubRequestsScreen.13', { v0: rows.length }) : tx('screens.ClubRequestsScreen.14')} icon="shield" />
      <Err error={error} />
      {rows === null ? (
        <p className="ip-muted">{tx('screens.ClubRequestsScreen.5')}</p>
      ) : rows.length === 0 ? (
        <Card>
          <EmptyState icon="check" title={tx('screens.ClubRequestsScreen.15')} text={tx('screens.ClubRequestsScreen.16')} />
        </Card>
      ) : (
        <Card padded={false}>
          {rows.map((c) => (
            <div key={c.club_id} className="ip-club-row ip-club-request">
              <span className="ip-list-row-text">
                <span className="ip-list-row-title">{c.name}</span>
                <span className="ip-club-tags">
                  {c.city && <span className="ip-list-row-sub">{c.city}</span>}
                  <Tag tone={c.kind === 'academy' ? 'blue' : 'navy'}>{c.kind === 'academy' ? tx('screens.ClubRequestsScreen.17') : tx('screens.ClubRequestsScreen.18')}</Tag>
                  {FEDERATION && c.ifa_registered && <Tag tone="lime">{tx('screens.ClubRequestsScreen.19')}</Tag>}
                  <span className="ip-list-row-sub">{c.teams}{' '}{tx('screens.ClubRequestsScreen.20')}</span>
                </span>
                <span className="ip-list-row-sub">{tx('screens.ClubRequestsScreen.21')}{' '}{c.opened_by || tx('screens.ClubRequestsScreen.22')}{c.opened_email ? ` · ${c.opened_email}` : ''}</span>
              </span>
              <Button variant="primary" size="sm" onClick={() => decide(c, true)}>
                {tx('screens.ClubRequestsScreen.11')}
              </Button>
              <Button variant="ghost" size="sm" onClick={() => decide(c, false)}>
                {tx('screens.ClubRequestsScreen.12')}
              </Button>
            </div>
          ))}
        </Card>
      )}
    </>
  );
}

/** Platform admin: turn imported IFA teams into catalog clubs (no owner until a request is approved). */
function IfaCatalogImpl() {
  const [rows, setRows] = useState<IfaClubSuggestion[] | null>(null);
  const [edits, setEdits] = useState<Record<string, { name: string; city: string }>>({});
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState(false);

  const load = useCallback(async () => {
    try {
      setRows(await ifaClubSuggestions());
    } catch (e) {
      setError(errText(e));
    }
  }, []);

  useEffect(() => {
    if (open) void load();
  }, [open, load]);

  if (!open) {
    return (
      <Button variant="secondary" icon="grid" onClick={() => setOpen(true)}>
        {tx('screens.ClubRequestsScreen.23')}
      </Button>
    );
  }

  const value = (r: IfaClubSuggestion) => edits[r.base_name] ?? { name: r.base_name, city: (r.venue_hint ?? '').split(/[\s-]/)[0] ?? '' };

  return (
    <section className="ip-stack">
      <SectionHeader title={rows ? tx('screens.ClubRequestsScreen.24', { v0: rows.length }) : tx('screens.ClubRequestsScreen.25')} icon="grid" />
      <p className="ip-muted ip-club-hint">
        {tx('screens.ClubRequestsScreen.26')}
      </p>
      <Err error={error} />
      {rows === null ? (
        <p className="ip-muted">{tx('screens.ClubRequestsScreen.5')}</p>
      ) : rows.length === 0 ? (
        <Card>
          <EmptyState icon="check" title={tx('screens.ClubRequestsScreen.27')} text={tx('screens.ClubRequestsScreen.28')} />
        </Card>
      ) : (
        <Card padded={false}>
          {rows.map((r) => {
            const v = value(r);
            return (
              <div key={r.base_name} className="ip-club-row">
                <span className="ip-list-row-text">
                  <span className="ip-club-grid">
                    <input
                      className="ip-input"
                      value={v.name}
                      maxLength={80}
                      aria-label={tx('screens.ClubRequestsScreen.29')}
                      onChange={(e) => setEdits((x) => ({ ...x, [r.base_name]: { ...v, name: e.target.value } }))}
                    />
                    <input
                      className="ip-input"
                      value={v.city}
                      maxLength={60}
                      aria-label={tx('screens.ClubRequestsScreen.30')}
                      placeholder={tx('screens.ClubRequestsScreen.30')}
                      onChange={(e) => setEdits((x) => ({ ...x, [r.base_name]: { ...v, city: e.target.value } }))}
                    />
                  </span>
                  <span className="ip-list-row-sub">
                    {r.team_names.join(' · ')}
                    {r.venue_hint ? tx('screens.ClubRequestsScreen.31', { v0: r.venue_hint }) : ''}
                  </span>
                </span>
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={!v.name.trim() || !v.city.trim()}
                  onClick={() =>
                    catalogClubTeams({ clubId: r.existing_club, name: v.name, city: v.city, teamIds: r.team_ids })
                      .then(load)
                      .catch((e) => setError(errText(e)))
                  }
                >
                  {r.existing_club ? tx('screens.ClubRequestsScreen.32') : tx('screens.ClubRequestsScreen.33')}
                </Button>
              </div>
            );
          })}
        </Card>
      )}
    </section>
  );
}


/** Hidden while FEDERATION is off (see lib/features). */
function IfaCatalog() {
  return FEDERATION ? <IfaCatalogImpl /> : null;
}
