import { useEffect, useState } from 'react';
import { Icon } from '../../components/Icon';
import { clearPendingCoachInvite } from '../../lib/coachInvite';
import { rememberWorkspace } from '../access';
import { Flow, Loading, ErrorLine, Empty } from '../ui';
import { myBusinesses, acceptInvite, addChild, book, claimTrainee, familySessions, fmtDay, fmtTime, friendly, inviteName, inviteTrainee, myChildren, type Child, type InviteTrainee, type OpenSession } from '../data';
import { initials } from '../StudioApp';
import { useAuth } from '../../auth/AuthContext';
import { venueText } from '../venue';
import { tx } from '../../i18n';
import { textDir } from '../../i18n/format';

/** A parent opens the coach's link: pick the child, join, book a first session. Three taps. */
export function FamilyJoin({ token }: { token: string }) {
  const { session } = useAuth();
  const userId = session?.user.id;
  // the coach opened his own link (to check it): not a family join; say so and offer the way back
  const [own, setOwn] = useState(false);
  const [biz, setBiz] = useState<string | null | undefined>(undefined);
  const [kids, setKids] = useState<Child[] | null>(null);
  const [kid, setKid] = useState('');
  const [adding, setAdding] = useState(false);
  const [joined, setJoined] = useState(false);
  const [sessions, setSessions] = useState<OpenSession[] | null>(null);
  const [pick, setPick] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  // A personal link: the coach already added this child; the family takes over that record.
  const [claim, setClaim] = useState<InviteTrainee | null>(null);
  const [claimName, setClaimName] = useState('');

  useEffect(() => {
    // the link has done its job by opening this screen (the token stays in the address): the app no
    // longer jumps back here on every launch, so leaving without joining is never a trap
    clearPendingCoachInvite();
    inviteTrainee(token).then((c) => setClaim(c ?? null)).catch(() => setClaim(null));
    inviteName(token)
      .then((n) => {
        setBiz(n);
        if (!n) clearPendingCoachInvite();
      })
      .catch(() => setBiz(null));
    myChildren()
      .then((k) => {
        setKids(k);
        if (k.length === 1) setKid(k[0].player_id);
        if (!k.length) setAdding(true);
      })
      .catch(() => setKids([]));
  }, [token]);

  const home = () => {
    rememberWorkspace('family');
    window.location.hash = 'studio/family/home';
  };
  const child = kids?.find((k) => k.player_id === kid);
  const name = claimName || (child ? (child.is_self ? tx('studio.family.FamilyJoin.0') : tx('studio.family.FamilyJoin.1', { v0: child.first_name })) : '');

  const afterJoin = async (player: string) => {
    clearPendingCoachInvite();
    setJoined(true);
    const all = await familySessions();
    const mine = all.filter((s) => s.player_id === player && s.business_name === biz && !s.is_booked);
    setSessions(mine);
    setPick(mine.find((s) => s.booked < s.capacity)?.session_id ?? '');
  };
  const takeOver = async (self: boolean) => {
    if (!claim || busy) return;
    setBusy(true);
    setError('');
    try {
      const id = await claimTrainee(token, self);
      setKid(id);
      setClaimName(self ? tx('studio.family.FamilyJoin.0') : tx('studio.family.FamilyJoin.1', { v0: claim.first_name }));
      await afterJoin(id);
    } catch (e) {
      setError(friendly(e) === tx('studio.data.109') ? tx('studio.family.FamilyJoin.2') : friendly(e));
    } finally {
      setBusy(false);
    }
  };
  const join = async () => {
    if (!kid || busy) return;
    setBusy(true);
    setError('');
    try {
      await acceptInvite(token, kid);
      await afterJoin(kid);
    } catch (e) {
      setError(friendly(e) === tx('studio.data.109') ? tx('studio.family.FamilyJoin.3') : friendly(e));
    } finally {
      setBusy(false);
    }
  };
  const confirm = async () => {
    if (!pick || busy) return;
    setBusy(true);
    setError('');
    try {
      await book(pick, kid, true);
      home();
    } catch (e) {
      setError(friendly(e));
      setBusy(false);
    }
  };

  useEffect(() => {
    if (!userId || !biz) return;
    let live = true;
    myBusinesses(userId).then((b) => live && setOwn(b.some((x) => x.name === biz))).catch(() => undefined);
    return () => { live = false; };
  }, [userId, biz]);
  // leave without joining: the account's own landing (coach area for a coach), nothing remembered
  const leave = () => { window.location.hash = 'studio'; };

  if (biz === undefined || !kids) return <Flow><Loading /></Flow>;
  if (own && !joined)
    return (
      <Flow back="#studio/coach" label={tx('studio.family.FamilyJoin.39')}>
        <h1>{tx('studio.family.FamilyJoin.40')}</h1>
        <p className="st-mut" style={{ fontSize: 16 }}>
          {tx('studio.family.FamilyJoin.41')}{biz}{tx('studio.family.FamilyJoin.42')}
        </p>
        <span className="fill" />
        <a className="st-btn big" href="#studio/coach">{tx('studio.family.FamilyJoin.43')}</a>
        <a className="st-btn line" href="#studio/coach/share">{tx('studio.family.FamilyJoin.44')}</a>
      </Flow>
    );
  if (biz === null)
    return (
      <Flow label={tx('studio.family.FamilyJoin.4')}>
        <h1>{tx('studio.family.FamilyJoin.5')}</h1>
        <p className="st-mut" style={{ fontSize: 16 }}>{tx('studio.family.FamilyJoin.6')}</p>
        <span className="fill" />
        <button type="button" className="st-btn big" onClick={home}>{tx('studio.family.FamilyJoin.7')}</button>
      </Flow>
    );

  return (
    <div className="st" dir={textDir()} role="main">
      <div style={{ padding: 'calc(env(safe-area-inset-top, 0px) + 18px) 18px 0', maxWidth: 520, margin: '0 auto', width: '100%' }}>
        <div className="st-hero vio" style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
          <span className="st-jersey lg" style={{ borderRadius: 18, background: 'linear-gradient(135deg, var(--st-vio), var(--st-sky))', border: 0, width: 58, height: 58, fontFamily: 'Rubik', fontSize: 20, fontWeight: 800 }}>{initials(biz)}</span>
          <div style={{ display: 'grid', gap: 2 }}>
            <small>{tx('studio.family.FamilyJoin.8')}</small>
            <b style={{ fontSize: 20 }}>{biz}</b>
          </div>
        </div>
      </div>
      <div className="st-flow" style={{ minHeight: 0, paddingTop: 18 }}>
        {!joined && claim ? (
          <>
            <span className="st-k">{tx('studio.family.FamilyJoin.9')}</span>
            <div className="st-card" style={{ display: 'grid', gap: 6 }}>
              <b style={{ fontSize: 20 }}>{claim.first_name}{claim.birth_year ? ` · ${claim.birth_year}` : ''}</b>
              <span className="st-mut">{claim.relation === 'self'
                ? tx('studio.family.FamilyJoin.10')
                : tx('studio.family.FamilyJoin.11', { v0: claim.first_name })}</span>
            </div>
            <div className="st-card" style={{ display: 'grid', gap: 8, padding: '12px 14px' }}>
              <span style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 14 }}><span style={{ color: 'var(--st-sky)' }}><Icon name="check" size={16} /></span>{tx('studio.family.FamilyJoin.12')}</span>
              <span style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 14 }}><span style={{ color: 'var(--st-sky)' }}><Icon name="check" size={16} /></span>{tx('studio.family.FamilyJoin.13')}</span>
            </div>
            <ErrorLine text={error} />
            <span className="fill" />
            {claim.relation === 'self' ? (
              <button type="button" className="st-btn big" disabled={busy} onClick={() => void takeOver(true)}>{busy ? tx('studio.family.FamilyJoin.14') : tx('studio.family.FamilyJoin.15', { v0: claim.first_name })}</button>
            ) : (
              <button type="button" className="st-btn big" disabled={busy} onClick={() => void takeOver(false)}>{busy ? tx('studio.family.FamilyJoin.14') : tx('studio.family.FamilyJoin.16', { v0: claim.first_name })}</button>
            )}
            <button type="button" className="st-btn plain" disabled={busy} onClick={leave}>{tx('studio.family.FamilyJoin.45')}</button>
            {!claim.relation && <button type="button" className="st-btn plain" disabled={busy} onClick={() => void takeOver(true)}>{tx('studio.family.FamilyJoin.17')}</button>}
          </>
        ) : !joined ? (
          <>
            <span className="st-k">{tx('studio.family.FamilyJoin.18')}</span>
            {kids.length > 0 && (
              <div className="st-chips" style={{ flexWrap: 'wrap' }}>
                {kids.map((k) => (
                  <button key={k.player_id} type="button" className={kid === k.player_id ? 'st-chip on' : 'st-chip'} aria-pressed={kid === k.player_id} onClick={() => { setKid(k.player_id); setAdding(false); }}>
                    {k.is_self ? tx('studio.family.FamilyJoin.19') : `${k.first_name}${k.birth_year ? ` · ${k.birth_year}` : ''}`}
                  </button>
                ))}
                <button type="button" className="st-chip add" onClick={() => { setAdding(true); setKid(''); }}>{tx('studio.family.FamilyJoin.20')}</button>
              </div>
            )}
            {adding && (
              <QuickChild onAdded={(c) => { setKids((o) => [...(o ?? []), c]); setKid(c.player_id); setAdding(false); }} />
            )}
            <div className="st-card" style={{ display: 'grid', gap: 8, padding: '12px 14px' }}>
              <span style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 14 }}><span style={{ color: 'var(--st-sky)' }}><Icon name="check" size={16} /></span>{tx('studio.family.FamilyJoin.12')}</span>
              <span style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 14 }}><span style={{ color: 'var(--st-sky)' }}><Icon name="check" size={16} /></span>{tx('studio.family.FamilyJoin.13')}</span>
            </div>
            <ErrorLine text={error} />
            <span className="fill" />
            <button type="button" className="st-btn big" disabled={!kid || busy} onClick={() => void join()}>{busy ? tx('studio.family.FamilyJoin.21') : kid ? tx('studio.family.FamilyJoin.22', { v0: child?.is_self ? tx('studio.family.FamilyJoin.38') : child?.first_name }) : tx('studio.family.FamilyJoin.23')}</button>
            <button type="button" className="st-btn plain" disabled={busy} onClick={leave}>{tx('studio.family.FamilyJoin.45')}</button>
          </>
        ) : (
          <>
            <span className="st-k">{tx('studio.family.FamilyJoin.24')}</span>
            {!sessions ? <Loading /> : sessions.length === 0 ? <Empty>{tx('studio.family.FamilyJoin.25')}</Empty> : sessions.map((s) => {
              const left = s.capacity - s.booked;
              const full = left <= 0;
              const on = pick === s.session_id;
              return (
                <button key={s.session_id} type="button" disabled={full} aria-pressed={on} onClick={() => setPick(s.session_id)}
                  className="st-card" style={{ display: 'flex', alignItems: 'center', gap: 12, borderColor: on ? 'var(--st-vio)' : undefined, background: on ? 'var(--st-vio-soft)' : undefined, cursor: full ? 'default' : 'pointer', textAlign: 'start', boxShadow: on ? '0 0 0 1px var(--st-vio), 0 10px 24px rgba(138,92,255,.25)' : 'none', color: 'inherit', opacity: full ? 0.5 : 1 }}>
                  <span style={{ display: 'grid', flex: 1 }}>
                    <span className="st-k">{fmtDay(s.starts_at)}</span>
                    <b className="st-num" style={{ fontSize: 28 }}>{fmtTime(s.starts_at)}</b>
                    <span className="st-mut">{s.title} · {venueText(s.venue)}</span>
                  </span>
                  <span className={full ? 'st-tag muted' : left <= 2 ? 'st-tag amber' : 'st-tag sky'}>{full ? tx('studio.family.FamilyJoin.26') : tx('studio.family.FamilyJoin.27', { v0: left })}</span>
                </button>
              );
            })}
            <ErrorLine text={error} />
            <span className="fill" />
            {sessions && sessions.length > 0 && (
              <button type="button" className="st-btn big" disabled={!pick || busy} onClick={() => void confirm()}>{busy ? tx('studio.family.FamilyJoin.28') : tx('studio.family.FamilyJoin.29', { v0: name, v1: pick ? ` · ${(() => { const x = sessions.find((q) => q.session_id === pick); return x ? `${fmtDay(x.starts_at)} ${fmtTime(x.starts_at)}` : ''; })()}` : '' })}</button>
            )}
            <button type="button" className="st-btn plain" onClick={home}>{sessions?.length ? tx('studio.family.FamilyJoin.30') : tx('studio.family.FamilyJoin.7')}</button>
          </>
        )}
      </div>
    </div>
  );
}

export function QuickChild({ onAdded }: { onAdded: (c: Child) => void }) {
  const [f, setF] = useState({ first: '', last: '', year: '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  return (
    <form className="st-card st-form" onSubmit={async (e) => {
      e.preventDefault();
      const y = f.year ? Number(f.year) : null;
      if (!f.first.trim() || (y !== null && (!Number.isInteger(y) || y < 2000 || y > new Date().getFullYear()))) {
        setError(tx('studio.family.FamilyJoin.31'));
        return;
      }
      setBusy(true);
      setError('');
      try {
        const id = await addChild(f.first.trim(), f.last.trim(), y);
        onAdded({ player_id: id, first_name: f.first.trim(), last_name: f.last.trim(), birth_year: y, team_names: [], is_self: false, shirt_number: null, position: '' });
      } catch {
        setError(tx('studio.family.FamilyJoin.32'));
        setBusy(false);
      }
    }}>
      <div className="st-grid2">
        <label>{tx('studio.family.FamilyJoin.33')}<input maxLength={40} value={f.first} onChange={(e) => setF({ ...f, first: e.target.value })} /></label>
        <label>{tx('studio.family.FamilyJoin.34')}<input inputMode="numeric" maxLength={4} placeholder="2014" value={f.year} onChange={(e) => setF({ ...f, year: e.target.value })} /></label>
      </div>
      <label>{tx('studio.family.FamilyJoin.35')}<input maxLength={40} value={f.last} onChange={(e) => setF({ ...f, last: e.target.value })} /></label>
      <button className="st-btn" disabled={busy}>{busy ? tx('studio.family.FamilyJoin.36') : tx('studio.family.FamilyJoin.37')}</button>
      <ErrorLine text={error} />
    </form>
  );
}
