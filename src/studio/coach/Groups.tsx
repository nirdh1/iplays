import { useEffect, useState } from 'react';
import { ErrorLine, Empty, Loading } from '../ui';
import { createGroup, friendly, groupMembers, groups as loadGroups, renameGroup, setGroupMember, type Business, type Group, type GroupMember, type Trainee } from '../data';
import { tx } from '../../i18n';

/** Training groups: create, rename, and pick which trainees belong to each group. Removing keeps history. */
export function TrainingGroups({ business, list }: { business: Business; list: Trainee[] }) {
  const [gs, setGs] = useState<Group[] | null>(null);
  const [mem, setMem] = useState<GroupMember[]>([]);
  const [open, setOpen] = useState('');
  const [name, setName] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [rev, setRev] = useState(0);
  useEffect(() => {
    let live = true;
    Promise.all([loadGroups(business.id), groupMembers(business.id)])
      .then(([g, m]) => { if (live) { setGs(g); setMem(m); } })
      .catch(() => live && setError(tx('studio.coach.Groups.0')));
    return () => { live = false; };
  }, [business.id, rev]);
  if (!gs) return error ? <ErrorLine text={error} /> : <Loading />;
  const inGroup = (g: string, p: string) => mem.some((m) => m.group_id === g && m.player_id === p && !m.left_at);
  const known = (g: string, p: string) => mem.some((m) => m.group_id === g && m.player_id === p);
  async function add() {
    if (!name.trim() || busy) return;
    setBusy(true); setError('');
    try { const g = await createGroup(business.id, name); setName(''); setOpen(g.id); setRev((r) => r + 1); }
    catch (e) { setError(friendly(e)); }
    finally { setBusy(false); }
  }
  async function toggle(g: string, p: string) {
    setError('');
    const on = !inGroup(g, p);
    try { await setGroupMember(business.id, g, p, on, known(g, p)); setRev((r) => r + 1); }
    catch (e) { setError(friendly(e)); }
  }
  async function rename(g: Group) {
    const n = window.prompt(tx('studio.coach.Groups.1'), g.name);
    if (!n || !n.trim() || n.trim() === g.name) return;
    try { await renameGroup(g.id, n); setRev((r) => r + 1); } catch (e) { setError(friendly(e)); }
  }
  return (
    <section className="st-card" style={{ display: 'grid', gap: 10 }}>
      <h2 style={{ margin: 0 }}>{tx('studio.coach.Groups.2')}</h2>
      <span className="st-mut">{tx('studio.coach.Groups.3')}</span>
      <form className="st-form" style={{ display: 'flex', gap: 8 }} onSubmit={(e) => { e.preventDefault(); add(); }}>
        <input aria-label={tx('studio.coach.Groups.4')} placeholder={tx('studio.coach.Groups.5')} value={name} maxLength={120} onChange={(e) => setName(e.target.value)} style={{ flex: 1 }} />
        <button className="st-btn" type="submit" disabled={busy || !name.trim()}>{tx('studio.coach.Groups.6')}</button>
      </form>
      {error && <ErrorLine text={error} />}
      {gs.length === 0 ? <Empty>{tx('studio.coach.Groups.7')}</Empty> : gs.map((g) => {
        const n = list.filter((t) => inGroup(g.id, t.player_id)).length;
        const expanded = open === g.id;
        return (
          <div key={g.id} style={{ borderTop: '1px solid var(--st-line)', paddingTop: 8, display: 'grid', gap: 6 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <button type="button" className="st-btn plain" style={{ flex: 1, justifyContent: 'flex-start' }} aria-expanded={expanded} onClick={() => setOpen(expanded ? '' : g.id)}>
                <b>{g.name}</b>&nbsp;<span className="st-mut">· {n}{' '}{tx('studio.coach.Groups.8')}</span>
              </button>
              <button type="button" className="st-btn plain" onClick={() => rename(g)}>{tx('studio.coach.Groups.9')}</button>
            </div>
            {expanded && (list.length === 0 ? <span className="st-mut">{tx('studio.coach.Groups.10')}</span> : (
              <div className="st-chips" role="group" aria-label={tx('studio.coach.Groups.11', { v0: g.name })}>
                {list.map((t) => {
                  const on = inGroup(g.id, t.player_id);
                  return <button key={t.player_id} type="button" className={on ? 'st-chip on' : 'st-chip'} aria-pressed={on} onClick={() => toggle(g.id, t.player_id)}>{t.first_name} {t.last_name}</button>;
                })}
              </div>
            ))}
          </div>
        );
      })}
    </section>
  );
}
