/**
 * Family tab: the people linked to each of my children (parents, grandparents,
 * ...), what each may do, one-time invite links, and accepting an invite.
 * Server side: supabase/migrations/20261101996000_family_members.sql
 */
import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { Button, Card, SectionHeader, Segmented, Tag } from '../components/ui';
import { InitialsAvatar } from '../components/Avatar';
import { BottomSheet } from '../components/shell';
import { Icon } from '../components/Icon';
import { Field } from '../components/form';
import { useAuth, clearFamilyInvite, readFamilyInvite } from '../auth/AuthContext';
import { friendlyError } from '../lib/api';
import type { Relation } from '../lib/joinApi';
import {
  KINSHIPS,
  PARENT_KINSHIPS,
  PERM_LABELS,
  acceptFamilyInvite,
  createFamilyInvite,
  familyError,
  familyInviteInfo,
  familyInviteLink,
  leaveChild,
  myFamily,
  myFamilyInvites,
  permsSummary,
  removeFamilyMember,
  revokeFamilyInvite,
  updateFamilyMember,
  type FamilyInvite,
  type FamilyInviteInfo,
  type FamilyMember,
  type FamilyPerms,
} from '../lib/familyApi';
import { AppLinkShare, TeamLinkShare } from './TeamLinkShare';
import '../theme/coach.css';
import { intlLocale } from '../i18n/format';
import { tx } from '../i18n';

const errText = (e: unknown) => familyError(e) ?? friendlyError(e);
const NO_PERMS: FamilyPerms = { report: false, rides: false, pay: false };

function PermChecks({ value, onChange }: { value: FamilyPerms; onChange: (p: FamilyPerms) => void }) {
  return (
    <div className="ip-form">
      <p className="ip-muted">{tx('screens.FamilySection.0')}</p>
      {PERM_LABELS.map((p) => (
        <label key={p.key} className="ip-check">
          <input type="checkbox" checked={value[p.key]} onChange={(e) => onChange({ ...value, [p.key]: e.target.checked })} />
          <span>
            {p.label} <span className="ip-muted">· {p.hint}</span>
          </span>
        </label>
      ))}
    </div>
  );
}

function KinshipInput({ value, onChange, options }: { value: string; onChange: (v: string) => void; options: string[] }) {
  return (
    <Field label={tx('screens.FamilySection.1')}>
      <input className="ip-input" list="ip-kinships" value={value} maxLength={30} onChange={(e) => onChange(e.target.value)} placeholder={tx('screens.FamilySection.2')} />
      <datalist id="ip-kinships">
        {options.map((k) => (
          <option key={k} value={k} />
        ))}
      </datalist>
    </Field>
  );
}

/** Copy / WhatsApp / share for a family invite link. */
/** Israeli mobile (05X…) or +972… → digits for wa.me (972…); '' if it doesn't look like a phone. */
function waPhone(raw: string): string {
  const d = raw.replace(/[^\d+]/g, '');
  if (/^05\d{8}$/.test(d)) return `972${d.slice(1)}`;
  if (/^\+?9725\d{8}$/.test(d)) return d.replace('+', '');
  if (/^\+\d{8,15}$/.test(d)) return d.slice(1);
  return '';
}

function InviteLinkBox({ code, text, phone = '' }: { code: string; text: string; phone?: string }) {
  const link = familyInviteLink(code);
  const message = `${text} ${link}`;
  const wa = waPhone(phone);
  const canShare = typeof navigator !== 'undefined' && !!navigator.share;
  return (
    <div className="ip-invite">
      <input className="ip-input ip-invite-link" dir="ltr" readOnly value={link} onFocus={(e) => e.target.select()} aria-label={tx('screens.FamilySection.3')} />
      <div className="ip-btn-row">
        <a className="ip-btn ip-btn--lime ip-btn--md" href={`https://wa.me/${wa}?text=${encodeURIComponent(message)}`} target="_blank" rel="noopener noreferrer">
          <Icon name="chat" size={20} />
          <span>{tx('screens.FamilySection.4')}</span>
        </a>
        {wa && (
          <a className="ip-btn ip-btn--secondary ip-btn--md" href={`sms:+${wa}?&body=${encodeURIComponent(message)}`}>
            <span>SMS</span>
          </a>
        )}
        {canShare && (
          <Button variant="ghost" onClick={() => void navigator.share({ title: 'iPlays', text: message }).catch(() => undefined)}>
            {tx('screens.FamilySection.5')}
          </Button>
        )}
      </div>
      <p className="ip-footnote">{tx('screens.FamilySection.6')}</p>
    </div>
  );
}

function InviteSheet({
  open,
  onClose,
  kids,
  onCreated,
}: {
  open: boolean;
  onClose: () => void;
  kids: { id: string; name: string }[];
  onCreated: () => void;
}) {
  const [relation, setRelation] = useState<Relation>('family');
  const [picked, setPicked] = useState<string[]>([]);
  const [kinship, setKinship] = useState('');
  const [phone, setPhone] = useState('');
  const [perms, setPerms] = useState<FamilyPerms>(NO_PERMS);
  const [code, setCode] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setPicked(kids.map((k) => k.id));
      setCode(null);
      setError(null);
      setKinship('');
      setPhone('');
      setPerms(NO_PERMS);
    }
    // Only when the sheet opens: `kids` is a new array on every render (and the
    // list reloads after the invite is created), which used to wipe the new link.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      setCode(await createFamilyInvite(picked, relation, kinship.trim(), relation === 'parent' ? NO_PERMS : perms));
      onCreated();
    } catch (err) {
      setError(errText(err));
    } finally {
      setBusy(false);
    }
  }

  const names = kids.filter((k) => picked.includes(k.id)).map((k) => k.name.split(' ')[0]);
  return (
    <BottomSheet open={open} onClose={onClose} title={tx('screens.FamilySection.7')}>
      {code ? (
        <div className="ip-form ip-form--sheet">
          <p>
            {tx('screens.FamilySection.8')}{kinship.trim() || (relation === 'parent' ? tx('screens.FamilySection.9') : tx('screens.FamilySection.10'))}.
          </p>
          <InviteLinkBox code={code} phone={phone} text={tx('screens.FamilySection.11', { v0: names.length ? tx('screens.FamilySection.66', { v0: names.join(tx('screens.FamilySection.67')) }) : '' })} />
          <Button variant="secondary" onClick={onClose}>
            {tx('screens.FamilySection.12')}
          </Button>
        </div>
      ) : (
        <form className="ip-form ip-form--sheet" onSubmit={submit}>
          <Segmented
            label={tx('screens.FamilySection.13')}
            items={[
              { id: 'family', label: tx('screens.FamilySection.14') },
              { id: 'parent', label: tx('screens.FamilySection.15') },
            ]}
            value={relation}
            onChange={setRelation}
          />
          {kids.length > 1 && (
            <div className="ip-form">
              <p className="ip-muted">{tx('screens.FamilySection.16')}</p>
              {kids.map((k) => (
                <label key={k.id} className="ip-check">
                  <input
                    type="checkbox"
                    checked={picked.includes(k.id)}
                    onChange={(e) => setPicked(e.target.checked ? [...picked, k.id] : picked.filter((x) => x !== k.id))}
                  />
                  <span>{k.name}</span>
                </label>
              ))}
            </div>
          )}
          <KinshipInput value={kinship} onChange={setKinship} options={relation === 'parent' ? PARENT_KINSHIPS : KINSHIPS} />
          <Field label={tx('screens.FamilySection.17')}>
            <input className="ip-input" type="tel" inputMode="tel" dir="ltr" value={phone} maxLength={20} onChange={(e) => setPhone(e.target.value)} placeholder="050-1234567" />
          </Field>
          {relation === 'family' ? (
            <PermChecks value={perms} onChange={setPerms} />
          ) : (
            <p className="ip-muted">{tx('screens.FamilySection.18')}</p>
          )}
          {error && <p className="ip-error" role="alert">{error}</p>}
          <Button type="submit" variant="primary" disabled={busy || picked.length === 0}>
            {busy ? tx('screens.FamilySection.19') : tx('screens.FamilySection.20')}
          </Button>
        </form>
      )}
    </BottomSheet>
  );
}

function MemberSheet({
  member,
  iAmParent,
  onClose,
  onChanged,
}: {
  member: FamilyMember | null;
  iAmParent: boolean;
  onClose: () => void;
  onChanged: () => void;
}) {
  const [kinship, setKinship] = useState('');
  const [perms, setPerms] = useState<FamilyPerms>(NO_PERMS);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirm, setConfirm] = useState(false);
  useEffect(() => {
    if (member) {
      setKinship(member.kinship);
      setPerms({ report: member.can_report, rides: member.can_rides, pay: member.can_pay });
      setError(null);
      setConfirm(false);
    }
  }, [member]);
  if (!member) return <BottomSheet open={false} onClose={onClose} title="" children={null} />;

  const canEditPerms = iAmParent && member.relation === 'family';
  const canRemove = iAmParent && member.relation !== 'parent' && !member.is_me;
  const child = member.child_name.split(' ')[0];

  async function run(fn: () => Promise<void>) {
    setBusy(true);
    setError(null);
    try {
      await fn();
      onChanged();
      onClose();
    } catch (e) {
      setError(errText(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <BottomSheet open={!!member} onClose={onClose} title={member.is_me ? tx('screens.FamilySection.21', { v0: child }) : `${member.member_name || tx('screens.FamilySection.14')} · ${child}`}>
      <form
        className="ip-form ip-form--sheet"
        onSubmit={(e) => {
          e.preventDefault();
          void run(() => updateFamilyMember(member.player_id, member.user_id, kinship.trim(), canEditPerms ? perms : undefined));
        }}
      >
        <KinshipInput value={kinship} onChange={setKinship} options={member.relation === 'parent' ? PARENT_KINSHIPS : KINSHIPS} />
        {canEditPerms ? (
          <PermChecks value={perms} onChange={setPerms} />
        ) : (
          <p className="ip-muted">{permsSummary(member)}</p>
        )}
        {error && <p className="ip-error" role="alert">{error}</p>}
        <Button type="submit" variant="primary" disabled={busy}>
          {tx('screens.FamilySection.22')}
        </Button>
        {canRemove &&
          (confirm ? (
            <Button variant="secondary" disabled={busy} onClick={() => void run(() => removeFamilyMember(member.player_id, member.user_id))}>
              {tx('screens.FamilySection.23')}{child}
            </Button>
          ) : (
            <Button variant="ghost" onClick={() => setConfirm(true)}>
              {tx('screens.FamilySection.24')}{' '}{child}
            </Button>
          ))}
        {member.is_me &&
          (confirm ? (
            <Button variant="secondary" disabled={busy} onClick={() => void run(() => leaveChild(member.player_id, member.user_id))}>
              {tx('screens.FamilySection.25')}{child}
            </Button>
          ) : (
            <Button variant="ghost" onClick={() => setConfirm(true)}>
              {member.relation === 'parent' ? tx('screens.FamilySection.26', { v0: child }) : member.relation === 'self' ? tx('screens.FamilySection.27') : tx('screens.FamilySection.28', { v0: child })}
            </Button>
          ))}
        {member.relation === 'parent' && !member.is_me && (
          <p className="ip-footnote">{tx('screens.FamilySection.29')}</p>
        )}
      </form>
    </BottomSheet>
  );
}

/** "Family members and permissions", grouped by child. */
export function FamilyMembersSection() {
  const [rows, setRows] = useState<FamilyMember[] | null>(null);
  const [invites, setInvites] = useState<FamilyInvite[]>([]);
  const [inviteOpen, setInviteOpen] = useState(false);
  const [editing, setEditing] = useState<FamilyMember | null>(null);
  const [sending, setSending] = useState<FamilyInvite | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    // Before the migration runs these fail; the section then stays hidden.
    myFamily().then(setRows, () => setRows([]));
    myFamilyInvites().then(setInvites, () => setInvites([]));
  }, []);
  useEffect(load, [load]);

  const children = useMemo(() => {
    const map = new Map<string, { id: string; name: string; iAmParent: boolean; members: FamilyMember[] }>();
    for (const r of rows ?? []) {
      const c = map.get(r.player_id) ?? { id: r.player_id, name: r.child_name, iAmParent: false, members: [] };
      c.members.push(r);
      if (r.is_me && r.relation === 'parent') c.iAmParent = true;
      map.set(r.player_id, c);
    }
    return [...map.values()];
  }, [rows]);
  const myKids = children.filter((c) => c.iAmParent).map((c) => ({ id: c.id, name: c.name }));
  const kidName = (id: string) => children.find((c) => c.id === id)?.name.split(' ')[0] ?? '';

  if (!rows || children.length === 0) return null;
  return (
    <section>
      <SectionHeader title={tx('screens.FamilySection.30')} icon="shield" action={myKids.length ? tx('screens.FamilySection.31') : undefined} onAction={() => setInviteOpen(true)} />
      <div className="ip-stack">
        {children.map((c) => (
          <Card key={c.id} padded={false}>
            <div className="ip-member ip-family-head">
              <span className="ip-list-row-title">{c.name}</span>
              {c.members.some((m) => m.is_me) && (
                <Button variant="ghost" size="sm" onClick={() => setEditing(c.members.find((m) => m.is_me) ?? null)}>
                  {c.members.find((m) => m.is_me)?.relation === 'parent' ? tx('screens.FamilySection.32') : c.members.find((m) => m.is_me)?.relation === 'self' ? tx('screens.FamilySection.33') : tx('screens.FamilySection.34')}
                </Button>
              )}
            </div>
            {c.members.map((m) => (
              <button
                key={m.user_id}
                type="button"
                className="ip-member ip-member--button"
                onClick={() => (c.iAmParent || m.is_me ? setEditing(m) : undefined)}
                disabled={!c.iAmParent && !m.is_me}
              >
                <InitialsAvatar name={m.member_name || m.kinship || '?'} size={36} tone={m.relation === 'parent' ? 'navy' : 'blue'} />
                <span className="ip-list-row-text">
                  <span className="ip-list-row-title">
                    {m.member_name || tx('screens.FamilySection.35')}
                    {m.is_me ? tx('screens.FamilySection.36') : ''}
                  </span>
                  <span className="ip-list-row-sub">{[m.kinship, permsSummary(m)].filter(Boolean).join(' · ')}</span>
                </span>
                {m.relation === 'parent' ? <Tag tone="navy">{tx('screens.FamilySection.37')}</Tag> : m.relation === 'self' ? <Tag tone="lime">{tx('screens.FamilySection.38')}</Tag> : <Tag>{m.can_report || m.can_rides || m.can_pay ? tx('screens.FamilySection.39') : tx('screens.FamilySection.40')}</Tag>}
              </button>
            ))}
          </Card>
        ))}
        {invites.length > 0 && (
          <Card padded={false}>
            <div className="ip-member ip-family-head">
              <span className="ip-list-row-title">{tx('screens.FamilySection.41')}</span>
            </div>
            {invites.map((i) => (
              <div key={i.id} className="ip-member ip-request">
                <InitialsAvatar name={i.kinship || '?'} size={36} tone="blue" />
                <span className="ip-list-row-text">
                  <span className="ip-list-row-title">
                    {i.kinship || (i.relation === 'parent' ? tx('screens.FamilySection.15') : tx('screens.FamilySection.14'))} · {i.player_ids.map(kidName).filter(Boolean).join(', ')}
                  </span>
                  <span className="ip-list-row-sub">{tx('screens.FamilySection.42')}{' '}{new Date(i.expires_at).toLocaleDateString(intlLocale())}</span>
                </span>
                <span className="ip-find-actions">
                  <Button variant="primary" size="sm" onClick={() => setSending(i)}>
                    {tx('screens.FamilySection.43')}
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() =>
                      revokeFamilyInvite(i.id)
                        .then(load)
                        .catch((e) => setError(errText(e)))
                    }
                  >
                    {tx('screens.FamilySection.44')}
                  </Button>
                </span>
              </div>
            ))}
          </Card>
        )}
        {myKids.length > 0 && (
          <Button variant="secondary" icon="plus" onClick={() => setInviteOpen(true)}>
            {tx('screens.FamilySection.45')}
          </Button>
        )}
        {error && <p className="ip-error" role="alert">{error}</p>}
      </div>
      <InviteSheet open={inviteOpen} onClose={() => setInviteOpen(false)} kids={myKids} onCreated={load} />
      <BottomSheet open={!!sending} onClose={() => setSending(null)} title={tx('screens.FamilySection.46')}>
        {sending && (
          <div className="ip-form ip-form--sheet">
            <p>
              {tx('screens.FamilySection.47')}{sending.kinship || (sending.relation === 'parent' ? tx('screens.FamilySection.9') : tx('screens.FamilySection.10'))} · {sending.player_ids.map(kidName).filter(Boolean).join(', ')}
            </p>
            <InviteLinkBox
              code={sending.code}
              text={tx('screens.FamilySection.48', { v0: sending.player_ids.map(kidName).filter(Boolean).join(tx('screens.FamilySection.67')) })}
            />
          </div>
        )}
      </BottomSheet>
      <MemberSheet
        member={editing}
        iAmParent={!!children.find((c) => c.id === editing?.player_id)?.iAmParent}
        onClose={() => setEditing(null)}
        onChanged={load}
      />
    </section>
  );
}

/** Shown on the Family tab while an invite link (#fam/CODE) waits to be accepted. */
export function FamilyInviteCard() {
  const auth = useAuth();
  const [code, setCode] = useState(readFamilyInvite);
  const [info, setInfo] = useState<FamilyInviteInfo | null | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!code) return;
    familyInviteInfo(code).then(setInfo, () => setInfo(null));
  }, [code]);

  const dismiss = () => {
    clearFamilyInvite();
    setCode(null);
  };

  async function accept() {
    if (!code) return;
    setBusy(true);
    setError(null);
    try {
      await acceptFamilyInvite(code);
      clearFamilyInvite();
      await auth.refresh();
      window.location.reload();
    } catch (e) {
      setError(errText(e));
    } finally {
      setBusy(false);
    }
  }

  if (!code || info === undefined) return null;
  const kids = info?.children.join(tx('screens.FamilySection.49')) ?? '';
  const as = info?.kinship || (info?.relation === 'parent' ? tx('screens.FamilySection.37') : tx('screens.FamilySection.50'));
  return (
    <section>
      <Card className="ip-family-invite">
        <div className="ip-form">
          <SectionHeader title={tx('screens.FamilySection.51')} icon="family" />
          {!info || info.status === 'expired' || info.status === 'revoked' || info.status === 'used' ? (
            <p>{info?.status === 'used' ? tx('screens.FamilySection.52') : tx('screens.FamilySection.53')}{' '}{tx('screens.FamilySection.54')}</p>
          ) : info.status === 'accepted' ? (
            <p>{tx('screens.FamilySection.55')}</p>
          ) : (
            <>
              <p>
                <strong>{info.inviter || tx('screens.FamilySection.37')}</strong>{' '}{tx('screens.FamilySection.56')}{as}{' '}{tx('screens.FamilySection.57')}{' '}<strong>{kids}</strong>.
              </p>
              <p className="ip-muted">{permsSummary(info)}</p>
              {error && <p className="ip-error" role="alert">{error}</p>}
              <div className="ip-btn-row">
                <Button variant="primary" disabled={busy} onClick={() => void accept()}>
                  {busy ? tx('screens.FamilySection.58') : tx('screens.FamilySection.59')}
                </Button>
                <Button variant="ghost" onClick={dismiss}>
                  {tx('screens.FamilySection.60')}
                </Button>
              </div>
            </>
          )}
          {info && info.status !== 'valid' && (
            <Button variant="ghost" size="sm" onClick={dismiss}>
              {tx('screens.FamilySection.61')}
            </Button>
          )}
        </div>
      </Card>
    </section>
  );
}

/** Share a link with no child data: the team page, or just the app. */
export function InviteFriendsSection() {
  const { teams } = useAuth();
  const [teamId, setTeamId] = useState<string | null>(null);
  const [kind, setKind] = useState<'team' | 'app'>(teams.length ? 'team' : 'app');
  const team = teams.find((t) => t.id === teamId) ?? teams[0];
  return (
    <section>
      <SectionHeader title={tx('screens.FamilySection.62')} icon="chat" />
      <Card>
        <div className="ip-form">
          {team && (
            <Segmented
              label={tx('screens.FamilySection.63')}
              items={[
                { id: 'team', label: tx('screens.FamilySection.64') },
                { id: 'app', label: tx('screens.FamilySection.65') },
              ]}
              value={kind}
              onChange={setKind}
            />
          )}
          {team && kind === 'team' ? (
            <>
              {teams.length > 1 && (
                <div className="ip-player-chips">
                  {teams.map((t) => (
                    <button key={t.id} type="button" className={t.id === team.id ? 'is-on' : ''} aria-pressed={t.id === team.id} onClick={() => setTeamId(t.id)}>
                      {t.name}
                    </button>
                  ))}
                </div>
              )}
              <TeamLinkShare teamId={team.id} teamName={team.name} />
            </>
          ) : (
            <AppLinkShare />
          )}
        </div>
      </Card>
    </section>
  );
}
