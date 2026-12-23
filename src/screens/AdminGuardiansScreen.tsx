/**
 * #adminparents — Super Admin: find a child (or a parent by name / email) and
 * remove someone who is linked to the child but isn't really their parent.
 * Server side: supabase/migrations/20261103000000_guardian_removal.sql
 */
import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Icon } from '../components/Icon';
import { Button, Card, EmptyState, Tag } from '../components/ui';
import { InitialsAvatar } from '../components/Avatar';
import { BottomSheet } from '../components/shell';
import { Field } from '../components/form';
import { friendlyError } from '../lib/api';
import { isPlatformAdmin } from '../lib/ifaApi';
import { adminChildGuardians, adminRemoveGuardian, familyError, type AdminGuardianRow } from '../lib/familyApi';
import '../theme/coach.css';
import { intlLocale } from '../i18n/format';
import { tx } from '../i18n';

const errText = (e: unknown) => familyError(e) ?? friendlyError(e);

export function AdminGuardiansScreen({ onBack }: { onBack: () => void }) {
  const [allowed, setAllowed] = useState<boolean | null>(null);
  const [q, setQ] = useState('');
  const [rows, setRows] = useState<AdminGuardianRow[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [removing, setRemoving] = useState<AdminGuardianRow | null>(null);
  const [reason, setReason] = useState('');

  useEffect(() => {
    void isPlatformAdmin().then(setAllowed);
  }, []);

  async function search(e?: FormEvent) {
    e?.preventDefault();
    setBusy(true);
    setError(null);
    try {
      setRows(await adminChildGuardians(q.trim()));
    } catch (err) {
      setError(errText(err));
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (!removing) return;
    setBusy(true);
    setError(null);
    try {
      await adminRemoveGuardian(removing.player_id, removing.user_id, reason.trim());
      setRemoving(null);
      setReason('');
      await search();
    } catch (err) {
      setError(errText(err));
    } finally {
      setBusy(false);
    }
  }

  const kids = useMemo(() => {
    const map = new Map<string, { id: string; name: string; meta: string; members: AdminGuardianRow[] }>();
    for (const r of rows ?? []) {
      const k = map.get(r.player_id) ?? {
        id: r.player_id,
        name: r.child_name,
        meta: [r.birth_year, r.team_name].filter(Boolean).join(' · '),
        members: [],
      };
      k.members.push(r);
      map.set(r.player_id, k);
    }
    return [...map.values()];
  }, [rows]);

  return (
    <div className="ip-stack">
      <div className="ip-backbar">
        <button type="button" className="ip-icon-btn ip-icon-btn--soft" aria-label={tx('screens.AdminGuardiansScreen.0')} onClick={onBack}>
          <Icon name="back" size={20} />
        </button>
        <h1>{tx('screens.AdminGuardiansScreen.1')}</h1>
        <span />
      </div>
      {allowed === null ? (
        <p className="ip-muted ip-pad">{tx('screens.AdminGuardiansScreen.2')}</p>
      ) : !allowed ? (
        <Card>
          <EmptyState icon="shield" title={tx('screens.AdminGuardiansScreen.3')} text={tx('screens.AdminGuardiansScreen.4')} />
        </Card>
      ) : (
        <>
          <Card>
            <form className="ip-form" onSubmit={search}>
              <Field label={tx('screens.AdminGuardiansScreen.5')}>
                <input className="ip-input" value={q} onChange={(e) => setQ(e.target.value)} placeholder={tx('screens.AdminGuardiansScreen.6')} />
              </Field>
              <Button type="submit" variant="primary" disabled={busy || q.trim().length < 2}>
                {busy ? tx('screens.AdminGuardiansScreen.7') : tx('screens.AdminGuardiansScreen.8')}
              </Button>
              <p className="ip-footnote">{tx('screens.AdminGuardiansScreen.9')}</p>
            </form>
          </Card>
          {error && <p className="ip-error" role="alert">{error}</p>}
          {rows && kids.length === 0 && <p className="ip-muted ip-pad">{tx('screens.AdminGuardiansScreen.10')}</p>}
          {kids.map((k) => (
            <Card key={k.id} padded={false}>
              <div className="ip-member ip-family-head">
                <span className="ip-list-row-text">
                  <span className="ip-list-row-title">{k.name}</span>
                  {k.meta && <span className="ip-list-row-sub">{k.meta}</span>}
                </span>
              </div>
              {k.members.map((m) => (
                <div key={m.user_id} className="ip-member ip-request">
                  <InitialsAvatar name={m.member_name || m.member_email || '?'} size={36} tone={m.relation === 'parent' ? 'navy' : 'blue'} />
                  <span className="ip-list-row-text">
                    <span className="ip-list-row-title">{m.member_name || tx('screens.AdminGuardiansScreen.11')}</span>
                    <span className="ip-list-row-sub" dir="auto">
                      {[m.member_email, m.kinship, tx('screens.AdminGuardiansScreen.12', { v0: new Date(m.since).toLocaleDateString(intlLocale()) })].filter(Boolean).join(' · ')}
                    </span>
                  </span>
                  <span className="ip-find-actions">
                    <Tag tone={m.relation === 'parent' ? 'navy' : 'neutral'}>{m.relation === 'parent' ? tx('screens.AdminGuardiansScreen.13') : tx('screens.AdminGuardiansScreen.14')}</Tag>
                    <Button variant="ghost" size="sm" onClick={() => setRemoving(m)}>
                      {tx('screens.AdminGuardiansScreen.15')}
                    </Button>
                  </span>
                </div>
              ))}
            </Card>
          ))}
        </>
      )}
      <BottomSheet open={!!removing} onClose={() => setRemoving(null)} title={tx('screens.AdminGuardiansScreen.16')}>
        {removing && (
          <div className="ip-form ip-form--sheet">
            <p>
              {tx('screens.AdminGuardiansScreen.17')}{' '}<strong>{removing.member_name || removing.member_email}</strong>{' '}{tx('screens.AdminGuardiansScreen.18')}<strong>{removing.child_name}</strong>?
            </p>
            <Field label={tx('screens.AdminGuardiansScreen.19')}>
              <input className="ip-input" value={reason} maxLength={300} onChange={(e) => setReason(e.target.value)} placeholder={tx('screens.AdminGuardiansScreen.20')} />
            </Field>
            {error && <p className="ip-error" role="alert">{error}</p>}
            <Button variant="primary" disabled={busy} onClick={() => void remove()}>
              {busy ? tx('screens.AdminGuardiansScreen.21') : tx('screens.AdminGuardiansScreen.15')}
            </Button>
            <Button variant="ghost" onClick={() => setRemoving(null)}>
              {tx('screens.AdminGuardiansScreen.22')}
            </Button>
          </div>
        )}
      </BottomSheet>
    </div>
  );
}
