import { useCallback, useEffect, useState } from 'react';
import { Loading, ErrorLine, Empty } from '../ui';
import { supabase } from '../../lib/supabase';
import { emailRedirectUrl } from '../../auth/remember';
import { intlLocale } from '../../i18n/format';
import { tx } from '../../i18n';

/**
 * Platform admin: find any user and fix common account problems (#studio/admin/users,
 * #studio/admin/user/<id>). Data and actions: supabase/migrations/20261203210000_studio_admin_users.sql.
 * Nothing here deletes an account, a player or a business. Unlinking a family member or ending a
 * staff place asks for a reason, is written to the log and can be undone from the log.
 */

type Found = { id: string; name: string; email: string | null; created_at: string; last_seen: string | null; is_coach: boolean; is_staff: boolean; kids: number; is_player: boolean; is_admin: boolean };
type FamilyLink = { player_id: string; name: string; birth_year: number | null; relation: 'parent' | 'family' | 'self'; kinship: string; since: string; other_parents: number; other_family: number; coaches: string[] };
type LogRow = { id: number; at: string; action: string; by: string; details: Record<string, unknown>; undone: boolean };
type UserCardData = {
  id: string; email: string | null; name: string; phone: string; created_at: string; confirmed: boolean; last_sign_in: string | null; last_seen: string | null; has_password: boolean; is_admin: boolean;
  businesses: { id: string; name: string; created_at: string; trainees: number; staff: number }[];
  staff: { business_id: string; business: string; status: 'active' | 'removed'; joined_at: string; removed_at: string | null }[];
  clubs: { club_id: string; club: string; role: string }[];
  family: FamilyLink[];
  log: LogRow[];
};

const notReady = (e: { code?: string } | null) => e && (e.code === 'PGRST202' || e.code === '42883');
const dateText = (s: string) => new Date(s).toLocaleDateString(intlLocale(), { day: 'numeric', month: 'numeric', year: '2-digit' });
const ago = (s: string | null) => {
  if (!s) return tx('studio.admin.AdminUsers.0');
  const min = Math.round((Date.now() - new Date(s).getTime()) / 60000);
  if (min < 5) return tx('studio.admin.AdminUsers.1');
  if (min < 60) return tx('studio.admin.AdminUsers.2', { v0: min });
  const h = Math.round(min / 60);
  if (h < 24) return tx('studio.admin.AdminUsers.3', { v0: h });
  const d = Math.round(h / 24);
  return d === 1 ? tx('studio.admin.AdminUsers.4') : tx('studio.admin.AdminUsers.5', { v0: d });
};
const relationText = (l: FamilyLink) => (l.relation === 'self' ? tx('studio.admin.AdminUsers.6') : l.relation === 'parent' ? tx('studio.admin.AdminUsers.7', { v0: l.kinship ? ` (${l.kinship})` : '' }) : tx('studio.admin.AdminUsers.8', { v0: l.kinship ? ` (${l.kinship})` : '' }));

function Tags({ u }: { u: Found }) {
  return (
    <span style={{ display: 'flex', gap: 4, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
      {u.is_admin && <span className="st-tag red">{tx('studio.admin.AdminUsers.9')}</span>}
      {u.is_coach && <span className="st-tag">{tx('studio.admin.AdminUsers.10')}</span>}
      {u.is_staff && <span className="st-tag">{tx('studio.admin.AdminUsers.11')}</span>}
      {u.kids > 0 && <span className="st-tag sky">{tx('studio.admin.AdminUsers.12')}{' '}{u.kids}</span>}
      {u.is_player && <span className="st-tag gold">{tx('studio.admin.AdminUsers.13')}</span>}
      {!u.is_coach && !u.is_staff && !u.kids && !u.is_player && <span className="st-tag muted">{tx('studio.admin.AdminUsers.14')}</span>}
    </span>
  );
}

/** Search box + results; the empty query lists the newest sign-ups. */
export function UserSearch() {
  const [q, setQ] = useState('');
  const [rows, setRows] = useState<Found[] | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    if (!supabase) return;
    let live = true;
    const t = setTimeout(() => {
      void supabase!.rpc('studio_admin_find_users', { p_query: q.trim() }).then(({ data, error: e }) => {
        if (!live) return;
        if (e) setError(notReady(e) ? tx('studio.admin.AdminUsers.15') : tx('studio.admin.AdminUsers.16'));
        else { setError(''); setRows(data as Found[]); }
      });
    }, q ? 300 : 0);
    return () => { live = false; clearTimeout(t); };
  }, [q]);
  return (
    <>
      <div className="st-form">
        <input type="search" style={{ width: '100%' }} placeholder={tx('studio.admin.AdminUsers.17')} value={q} onChange={(e) => setQ(e.target.value)} aria-label={tx('studio.admin.AdminUsers.18')} />
      </div>
      <ErrorLine text={error} />
      <section className="st-card" aria-label={tx('studio.admin.AdminUsers.19')}>
        <h2 style={{ margin: '0 0 4px' }}>{q.trim() ? tx('studio.admin.AdminUsers.20') : tx('studio.admin.AdminUsers.21')}</h2>
        {!rows ? (!error && <Loading />) : rows.length === 0 ? <span className="st-mut">{tx('studio.admin.AdminUsers.22')}</span> : rows.map((u) => (
          <a key={u.id} href={`#studio/admin/user/${u.id}`} className="st-row">
            <span className="grow" style={{ display: 'grid', gap: 2, minWidth: 0 }}>
              <b>{u.name || tx('studio.admin.AdminUsers.23')}</b>
              <span className="st-mut" style={{ fontSize: 13, overflowWrap: 'anywhere' }}><bdi dir="ltr">{u.email ?? ''}</bdi></span>
              <span className="st-k">{tx('studio.admin.AdminUsers.24')}{' '}{dateText(u.created_at)}{' '}{tx('studio.admin.AdminUsers.25')}{' '}{ago(u.last_seen)}</span>
            </span>
            <Tags u={u} />
          </a>
        ))}
        {rows && rows.length >= 30 && <span className="st-k">{tx('studio.admin.AdminUsers.26')}</span>}
      </section>
    </>
  );
}

/** An action that needs a reason before it runs. */
export function WithReason({ label, warn, onConfirm }: { label: string; warn?: string; onConfirm: (reason: string) => Promise<void> }) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  if (!open) return <button type="button" className="st-btn plain" style={{ minHeight: 36 }} onClick={() => setOpen(true)}>{label}</button>;
  return (
    <form className="st-form" style={{ width: '100%' }} onSubmit={async (e) => {
      e.preventDefault();
      if (reason.trim().length < 3) return;
      setBusy(true);
      try { await onConfirm(reason.trim()); setOpen(false); setReason(''); } finally { setBusy(false); }
    }}>
      {warn && <span className="st-tag amber" style={{ whiteSpace: 'normal', justifySelf: 'start' }}>{warn}</span>}
      <label>{tx('studio.admin.AdminUsers.27')}<input value={reason} maxLength={300} autoFocus placeholder={tx('studio.admin.AdminUsers.28')} onChange={(e) => setReason(e.target.value)} /></label>
      <div className="st-actions">
        <button className="st-btn" disabled={busy || reason.trim().length < 3}>{busy ? tx('studio.admin.AdminUsers.29') : label}</button>
        <button type="button" className="st-btn plain" onClick={() => setOpen(false)}>{tx('studio.admin.AdminUsers.30')}</button>
      </div>
    </form>
  );
}

const actionText: Record<string, string> = {
  'studio.admin_unlink_family': tx('studio.admin.AdminUsers.31'),
  'studio.admin_restore_family': tx('studio.admin.AdminUsers.32'),
  'studio.admin_end_staff': tx('studio.admin.AdminUsers.33'),
  'studio.admin_restore_staff': tx('studio.admin.AdminUsers.34'),
  'studio.admin_edit_business': tx('studio.admin.AdminUsers.35'),
  'studio.admin_restore_business_edit': tx('studio.admin.AdminUsers.36'),
  'studio.admin_close_business': tx('studio.admin.AdminUsers.37'),
  'studio.admin_reopen_business': tx('studio.admin.AdminUsers.38'),
  'family.admin_remove': tx('studio.admin.AdminUsers.39'),
};

export function UserCard({ id }: { id: string }) {
  const [u, setU] = useState<UserCardData | null | undefined>(undefined);
  const [error, setError] = useState('');
  const [note, setNote] = useState('');
  const load = useCallback(() => {
    if (!supabase) return;
    void supabase.rpc('studio_admin_user', { p_user: id }).then(({ data, error: e }) => {
      if (e) { setError(notReady(e) ? tx('studio.admin.AdminUsers.15') : tx('studio.admin.AdminUsers.40')); setU(null); }
      else setU((data as UserCardData) ?? null);
    });
  }, [id]);
  useEffect(load, [load]);
  const run = async (fn: string, args: Record<string, unknown>, done: string) => {
    setError(''); setNote('');
    const { error: e } = await supabase!.rpc(fn, args);
    if (e) { setError(e.message.includes('already') ? tx('studio.admin.AdminUsers.41') : tx('studio.admin.AdminUsers.42')); return; }
    setNote(done);
    load();
  };

  if (u === undefined) return <Loading />;
  if (!u) return <><ErrorLine text={error} /><Empty>{tx('studio.admin.AdminUsers.43')}</Empty></>;
  return (
    <>
      <a href="#studio/admin/users" className="st-k">{tx('studio.admin.AdminUsers.44')}</a>
      <section className="st-hero vio" style={{ display: 'grid', gap: 6 }}>
        <h1 style={{ margin: 0, fontSize: 24 }}>{u.name || tx('studio.admin.AdminUsers.23')}</h1>
        <span style={{ overflowWrap: 'anywhere' }}><bdi dir="ltr">{u.email}</bdi>{u.phone && <> · <bdi dir="ltr">{u.phone}</bdi></>}</span>
        <small style={{ color: '#e6deff' }}>{tx('studio.admin.AdminUsers.24')}{' '}{dateText(u.created_at)}{' '}{tx('studio.admin.AdminUsers.45')}{' '}{ago(u.last_sign_in)}{' '}{tx('studio.admin.AdminUsers.46')}{' '}{ago(u.last_seen)}</small>
        <span style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          <span className={u.confirmed ? 'st-tag sky' : 'st-tag amber'}>{u.confirmed ? tx('studio.admin.AdminUsers.47') : tx('studio.admin.AdminUsers.48')}</span>
          <span className={u.has_password ? 'st-tag sky' : 'st-tag muted'}>{u.has_password ? tx('studio.admin.AdminUsers.49') : tx('studio.admin.AdminUsers.50')}</span>
          {u.is_admin && <span className="st-tag red">{tx('studio.admin.AdminUsers.51')}</span>}
        </span>
      </section>
      <ErrorLine text={error} />
      {note && <span className="st-tag sky" role="status" style={{ justifySelf: 'start' }}>{note}</span>}

      <section className="st-card" style={{ display: 'grid', gap: 8 }} aria-label={tx('studio.admin.AdminUsers.52')}>
        <h2 style={{ margin: 0 }}>{tx('studio.admin.AdminUsers.52')}</h2>
        <span className="st-mut">{tx('studio.admin.AdminUsers.53')}</span>
        {u.email && (
          <button type="button" className="st-btn line" style={{ justifySelf: 'start' }} onClick={async () => {
            setError(''); setNote('');
            const { error: e } = await supabase!.auth.signInWithOtp({ email: u.email!, options: { shouldCreateUser: false, emailRedirectTo: emailRedirectUrl() } });
            if (e) setError(e.status === 429 ? tx('studio.admin.AdminUsers.54') : tx('studio.admin.AdminUsers.55'));
            else setNote(tx('studio.admin.AdminUsers.56', { v0: u.email }));
          }}>{tx('studio.admin.AdminUsers.57')}</button>
        )}
      </section>

      <section className="st-card" style={{ display: 'grid', gap: 8 }} aria-label={tx('studio.admin.AdminUsers.58')}>
        <h2 style={{ margin: 0 }}>{tx('studio.admin.AdminUsers.58')}</h2>
        {u.family.length === 0 ? <span className="st-mut">{tx('studio.admin.AdminUsers.59')}</span> : u.family.map((l) => (
          <div key={l.player_id} className="st-row" style={{ flexWrap: 'wrap', alignItems: 'flex-start' }}>
            <span className="grow" style={{ display: 'grid', gap: 2, minWidth: 0 }}>
              <b>{l.name}{l.birth_year ? ` · ${l.birth_year}` : ''}</b>
              <span className="st-mut">{relationText(l)}{' '}{tx('studio.admin.AdminUsers.60')}{dateText(l.since)}</span>
              {l.coaches.length > 0 && <span className="st-k">{tx('studio.admin.AdminUsers.61')}{' '}{l.coaches.join(', ')}</span>}
            </span>
            <WithReason label={tx('studio.admin.AdminUsers.62')}
              warn={l.relation === 'parent' && l.other_parents === 0 ? tx('studio.admin.AdminUsers.63', { v0: l.name }) : undefined}
              onConfirm={(reason) => run('studio_admin_unlink_family', { p_player: l.player_id, p_user: u.id, p_reason: reason }, tx('studio.admin.AdminUsers.64', { v0: l.name }))} />
          </div>
        ))}
        <small className="st-mut">{tx('studio.admin.AdminUsers.65')}</small>
      </section>

      <section className="st-card" style={{ display: 'grid', gap: 8 }} aria-label={tx('studio.admin.AdminUsers.66')}>
        <h2 style={{ margin: 0 }}>{tx('studio.admin.AdminUsers.66')}</h2>
        {u.businesses.map((b) => (
          <a key={b.id} href={`#studio/admin/coach/${b.id}`} className="st-row">
            <span className="grow"><b>{b.name}</b> <span className="st-mut">{tx('studio.admin.AdminUsers.67')}{' '}{b.trainees}{' '}{tx('studio.admin.AdminUsers.68')}{b.staff ? tx('studio.admin.AdminUsers.69', { v0: b.staff }) : ''}</span></span>
          </a>
        ))}
        {u.staff.map((s) => (
          <div key={s.business_id} className="st-row" style={{ flexWrap: 'wrap' }}>
            <span className="grow"><b>{s.business}</b> <span className="st-mut">{tx('studio.admin.AdminUsers.70')}{s.status === 'removed' ? tx('studio.admin.AdminUsers.71', { v0: s.removed_at ? dateText(s.removed_at) : '' }) : tx('studio.admin.AdminUsers.72', { v0: dateText(s.joined_at) })}</span></span>
            {s.status === 'active' && (
              <WithReason label={tx('studio.admin.AdminUsers.73')} onConfirm={(reason) => run('studio_admin_end_staff', { p_business: s.business_id, p_user: u.id, p_reason: reason }, tx('studio.admin.AdminUsers.74', { v0: s.business }))} />
            )}
          </div>
        ))}
        {u.clubs.map((c) => <div key={c.club_id} className="st-row"><span className="grow"><b>{c.club}</b> <span className="st-mut">{tx('studio.admin.AdminUsers.75')}{' '}{c.role}</span></span></div>)}
        {!u.businesses.length && !u.staff.length && !u.clubs.length && <span className="st-mut">{tx('studio.admin.AdminUsers.76')}</span>}
        {u.businesses.length > 0 && (
          <small className="st-mut">{tx('studio.admin.AdminUsers.77')}</small>
        )}
      </section>

      <section className="st-card" style={{ display: 'grid', gap: 8 }} aria-label={tx('studio.admin.AdminUsers.78')}>
        <h2 style={{ margin: 0 }}>{tx('studio.admin.AdminUsers.79')}</h2>
        {u.log.length === 0 ? <span className="st-mut">{tx('studio.admin.AdminUsers.80')}</span> : u.log.map((a) => {
          const what = String(a.details.player ?? a.details.business ?? '');
          const canUndo = !a.undone && (a.action === 'studio.admin_unlink_family' || a.action === 'studio.admin_end_staff' || a.action === 'studio.admin_edit_business');
          return (
            <div key={a.id} className="st-row" style={{ flexWrap: 'wrap' }}>
              <span className="grow" style={{ display: 'grid', gap: 2, minWidth: 0 }}>
                <b>{actionText[a.action] ?? a.action}{what ? ` · ${what}` : ''}</b>
                <span className="st-k">{new Date(a.at).toLocaleString(intlLocale(), { day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' })} · <bdi dir="ltr">{a.by}</bdi>{a.details.reason ? ` · ${String(a.details.reason)}` : ''}{a.undone ? tx('studio.admin.AdminUsers.81') : ''}</span>
              </span>
              {canUndo && (
                <button type="button" className="st-btn line" style={{ minHeight: 36 }}
                  onClick={() => run(a.action === 'studio.admin_unlink_family' ? 'studio_admin_restore_family' : a.action === 'studio.admin_edit_business' ? 'studio_admin_restore_business_edit' : 'studio_admin_restore_staff', { p_audit: a.id }, tx('studio.admin.AdminUsers.82'))}>{tx('studio.admin.AdminUsers.30')}</button>
              )}
            </div>
          );
        })}
      </section>
    </>
  );
}
