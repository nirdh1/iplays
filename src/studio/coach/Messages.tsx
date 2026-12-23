import { useEffect, useState } from 'react';
import { Icon } from '../../components/Icon';
import { Loading, ErrorLine, Empty } from '../ui';
import {
  ago, coachMessages, deleteMessage, fmtDay, fmtTime, friendly, groups as loadGroups, roster, sendMessage,
  type Audience, type Business, type Group, type SentMessage, type Session, type Trainee,
} from '../data';
import { tx } from '../../i18n';

const templates = [tx('studio.coach.Messages.0'), tx('studio.coach.Messages.1'), tx('studio.coach.Messages.2'), tx('studio.coach.Messages.3')];
const audienceLabel: Record<Audience, string> = { all: tx('studio.coach.Messages.4'), group: tx('studio.coach.Messages.5'), player: tx('studio.coach.Messages.6'), session: tx('studio.coach.Messages.7') };

/** Write to all trainees, a group or one trainee; the families get it in the app and the bell. */
export function CoachMessages({ business, playerId }: { business: Business; playerId?: string }) {
  const [audience, setAudience] = useState<Audience>(playerId ? 'player' : 'all');
  const [target, setTarget] = useState(playerId ?? '');
  const [body, setBody] = useState('');
  const [players, setPlayers] = useState<Trainee[]>([]);
  const [groups, setGroups] = useState<Group[]>([]);
  const [sent, setSent] = useState<SentMessage[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState<{ text: string; families: number } | null>(null);

  useEffect(() => {
    roster(business.id).then(setPlayers).catch(() => undefined);
    loadGroups(business.id).then(setGroups).catch(() => undefined);
    coachMessages(business.id).then(setSent).catch(() => setSent([]));
  }, [business.id]);

  const pickAudience = (a: Audience) => {
    setAudience(a);
    setTarget(a === 'player' ? (playerId ?? '') : '');
  };
  const ready = body.trim().length > 0 && (audience === 'all' || target);

  const send = async () => {
    if (!ready || busy) return;
    setBusy(true);
    setError('');
    try {
      const r = await sendMessage(business.id, audience, audience === 'all' ? null : target, body.trim());
      setDone({ text: body.trim(), families: r.families });
      setBody('');
      setSent(await coachMessages(business.id));
    } catch (e) {
      setError(friendly(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="st-cols">
      <div>
        <section className="st-card st-form">
          <h2 style={{ margin: 0 }}>{tx('studio.coach.Messages.8')}</h2>
          <div className="st-seg" role="radiogroup" aria-label={tx('studio.coach.Messages.9')}>
            {(['all', 'group', 'player'] as Audience[]).map((a) => (
              <button key={a} type="button" role="radio" aria-checked={audience === a} className={audience === a ? 'on' : ''} disabled={a === 'group' && groups.length === 0}
                onClick={() => pickAudience(a)}>{a === 'all' ? tx('studio.coach.Messages.10') : a === 'group' ? tx('studio.coach.Messages.5') : tx('studio.coach.Messages.11')}</button>
            ))}
          </div>
          {audience === 'group' && (
            <label>{tx('studio.coach.Messages.5')}
              <select value={target} onChange={(e) => setTarget(e.target.value)}>
                <option value="">{tx('studio.coach.Messages.12')}</option>
                {groups.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
              </select>
            </label>
          )}
          {audience === 'player' && (
            <label>{tx('studio.coach.Messages.6')}
              <select value={target} onChange={(e) => setTarget(e.target.value)}>
                <option value="">{tx('studio.coach.Messages.12')}</option>
                {players.map((p) => <option key={p.player_id} value={p.player_id}>{p.first_name} {p.last_name}</option>)}
              </select>
            </label>
          )}
          <label>{tx('studio.coach.Messages.13')}
            <textarea rows={4} maxLength={1000} value={body} onChange={(e) => setBody(e.target.value)} placeholder={tx('studio.coach.Messages.14')} />
          </label>
          <div className="st-chips" style={{ flexWrap: 'wrap' }}>
            {templates.map((t) => (
              <button key={t} type="button" className="st-chip" onClick={() => setBody((b) => (b.trim() ? `${b.trim()}\n${t}` : t))}>{t}</button>
            ))}
          </div>
          <ErrorLine text={error} />
          <button type="button" className="st-btn big" disabled={!ready || busy} onClick={send}>
            <Icon name="chat" size={20} /> {busy ? tx('studio.coach.Messages.15') : tx('studio.coach.Messages.16')}
          </button>
          {done && (
            <div className="st-todo" role="status" style={{ background: 'var(--st-sky-soft)' }}>
              <span className="ic sky"><Icon name="check" size={20} /></span>
              <span className="grow">
                <b>{done.families ? tx('studio.coach.Messages.17', { v0: done.families, v1: done.families === 1 ? tx('studio.coach.Messages.40') : tx('studio.coach.Messages.41') }) : tx('studio.coach.Messages.18')}</b>
                <span className="sub">{tx('studio.coach.Messages.19')}</span>
              </span>
              <a className="st-btn line" style={{ minHeight: 40, whiteSpace: 'nowrap' }} href={`https://wa.me/?text=${encodeURIComponent(done.text)}`} target="_blank" rel="noopener noreferrer">
                <Icon name="whatsapp" size={16} />{' '}{tx('studio.coach.Messages.20')}
              </a>
            </div>
          )}
        </section>
      </div>
      <div>
        <section className="st-card" style={{ display: 'grid', gap: 6 }}>
          <h2 style={{ margin: 0 }}>{tx('studio.coach.Messages.21')}</h2>
          <a className="st-row" href="#studio/coach/trainees/requests" style={{ color: 'inherit', textDecoration: 'none' }}><span className="grow">{tx('studio.coach.Messages.22')}</span><Icon name="chevron" size={16} /></a>
          <a className="st-row" href="#studio/coach/payments/debts" style={{ color: 'inherit', textDecoration: 'none' }}><span className="grow">{tx('studio.coach.Messages.23')}</span><Icon name="chevron" size={16} /></a>
          <small className="st-mut">{tx('studio.coach.Messages.24')}</small>
        </section>
        <section className="st-card">
          <h2>{tx('studio.coach.Messages.25')}</h2>
          {!sent ? <Loading /> : sent.length === 0 ? <Empty>{tx('studio.coach.Messages.26')}</Empty> : sent.map((m) => (
            <div key={m.id} className="st-row" style={{ alignItems: 'flex-start' }}>
              <span className="grow" style={{ display: 'grid', gap: 4 }}>
                <span style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                  <span className={m.kind === 'reminder' ? 'st-tag gold' : 'st-tag'}>{m.kind === 'reminder' ? tx('studio.coach.Messages.27') : audienceLabel[m.audience]}</span>
                  <span className="st-tag muted" title={tx('studio.coach.Messages.28')}>{tx('studio.coach.Messages.29')}</span>
                  <span className="st-mut" style={{ fontSize: 13 }}>{m.target_label || tx('studio.coach.Messages.10')} · {m.players} {m.players === 1 ? tx('studio.coach.Messages.6') : tx('studio.coach.Messages.30')} · {ago(m.created_at)}</span>
                </span>
                <span style={{ whiteSpace: 'pre-line', overflowWrap: 'anywhere' }}>{m.body}</span>
              </span>
              <button type="button" className="st-btn plain" style={{ minHeight: 34, padding: '0 8px' }} aria-label={tx('studio.coach.Messages.31')} onClick={async () => {
                try {
                  await deleteMessage(m.id);
                  setSent((s) => s && s.filter((x) => x.id !== m.id));
                } catch (e) {
                  setError(friendly(e));
                }
              }}><Icon name="close" size={16} /></button>
            </div>
          ))}
        </section>
      </div>
    </div>
  );
}

/** Remind the families booked to one session: in the app, or as a WhatsApp text. */
export function SessionRemind({ businessId, session, booked }: { businessId: string; session: Session; booked: number }) {
  const when = tx('studio.coach.Messages.32', { v0: new Date(session.starts_at).toDateString() === new Date().toDateString() ? tx('studio.coach.Messages.42') : fmtDay(session.starts_at), v1: fmtTime(session.starts_at) });
  const [text, setText] = useState(tx('studio.coach.Messages.33', { v0: session.title, v1: when, v2: session.venue }));
  const [open, setOpen] = useState(false);
  const [state, setState] = useState<'' | 'busy' | 'sent'>('');
  const [error, setError] = useState('');
  if (booked === 0) return null;
  if (!open)
    return (
      <button type="button" className="st-btn line" onClick={() => setOpen(true)}><Icon name="bell" size={16} />{' '}{tx('studio.coach.Messages.34')}</button>
    );
  return (
    <div className="st-form" style={{ background: 'rgba(255,255,255,.03)', borderRadius: 14, padding: 10 }}>
      <label>{tx('studio.coach.Messages.35')}{booked} {booked === 1 ? tx('studio.coach.Messages.36') : tx('studio.coach.Messages.37')}
        <textarea rows={2} maxLength={1000} value={text} onChange={(e) => setText(e.target.value)} />
      </label>
      <ErrorLine text={error} />
      {state === 'sent' ? (
        <span className="st-tag green" role="status" style={{ justifySelf: 'start' }}>{tx('studio.coach.Messages.38')}</span>
      ) : null}
      <div className="st-actions">
        <button type="button" className="st-btn" disabled={state !== '' || !text.trim()} onClick={async () => {
          setState('busy');
          setError('');
          try {
            await sendMessage(businessId, 'session', session.id, text.trim(), 'reminder');
            setState('sent');
          } catch (e) {
            setError(friendly(e));
            setState('');
          }
        }}><Icon name="chat" size={16} />{' '}{tx('studio.coach.Messages.29')}</button>
        <a className="st-btn line" href={`https://wa.me/?text=${encodeURIComponent(text.trim())}`} target="_blank" rel="noopener noreferrer"><Icon name="whatsapp" size={16} />{' '}{tx('studio.coach.Messages.20')}</a>
        <button type="button" className="st-btn plain" onClick={() => setOpen(false)}>{tx('studio.coach.Messages.39')}</button>
      </div>
    </div>
  );
}
