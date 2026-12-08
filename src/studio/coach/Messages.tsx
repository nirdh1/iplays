import { useEffect, useState } from 'react';
import { Icon } from '../../components/Icon';
import { Loading, ErrorLine, Empty } from '../ui';
import {
  ago, coachMessages, deleteMessage, fmtDay, fmtTime, friendly, groups as loadGroups, roster, sendMessage,
  type Audience, type Business, type Group, type SentMessage, type Session, type Trainee,
} from '../data';

const templates = ['האימון היום מבוטל', 'שינוי מקום לאימון הקרוב', 'להביא מים, נעליים ובגדים להחלפה', 'תזכורת: התשלום לחודש הבא'];
const audienceLabel: Record<Audience, string> = { all: 'כולם', group: 'קבוצה', player: 'מתאמן', session: 'אימון' };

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
          <h2 style={{ margin: 0 }}>הודעה חדשה</h2>
          <div className="st-seg" role="radiogroup" aria-label="למי">
            {(['all', 'group', 'player'] as Audience[]).map((a) => (
              <button key={a} type="button" role="radio" aria-checked={audience === a} className={audience === a ? 'on' : ''} disabled={a === 'group' && groups.length === 0}
                onClick={() => pickAudience(a)}>{a === 'all' ? 'כל המתאמנים' : a === 'group' ? 'קבוצה' : 'מתאמן אחד'}</button>
            ))}
          </div>
          {audience === 'group' && (
            <label>קבוצה
              <select value={target} onChange={(e) => setTarget(e.target.value)}>
                <option value="">בחירה…</option>
                {groups.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
              </select>
            </label>
          )}
          {audience === 'player' && (
            <label>מתאמן
              <select value={target} onChange={(e) => setTarget(e.target.value)}>
                <option value="">בחירה…</option>
                {players.map((p) => <option key={p.player_id} value={p.player_id}>{p.first_name} {p.last_name}</option>)}
              </select>
            </label>
          )}
          <label>ההודעה
            <textarea rows={4} maxLength={1000} value={body} onChange={(e) => setBody(e.target.value)} placeholder="מה רוצים להגיד להורים ולמתאמנים?" />
          </label>
          <div className="st-chips" style={{ flexWrap: 'wrap' }}>
            {templates.map((t) => (
              <button key={t} type="button" className="st-chip" onClick={() => setBody((b) => (b.trim() ? `${b.trim()}\n${t}` : t))}>{t}</button>
            ))}
          </div>
          <ErrorLine text={error} />
          <button type="button" className="st-btn big" disabled={!ready || busy} onClick={send}>
            <Icon name="chat" size={20} /> {busy ? 'שולח…' : 'שליחה באפליקציה'}
          </button>
          {done && (
            <div className="st-todo" role="status" style={{ background: 'var(--st-sky-soft)' }}>
              <span className="ic sky"><Icon name="check" size={20} /></span>
              <span className="grow">
                <b>{done.families ? `נשלח ל-${done.families} ${done.families === 1 ? 'משפחה' : 'משפחות'}` : 'נשמר. עוד אין משפחה מחוברת למתאמנים האלה'}</b>
                <span className="sub">רוצים גם בקבוצת הוואטסאפ?</span>
              </span>
              <a className="st-btn line" style={{ minHeight: 40, whiteSpace: 'nowrap' }} href={`https://wa.me/?text=${encodeURIComponent(done.text)}`} target="_blank" rel="noopener noreferrer">
                <Icon name="whatsapp" size={16} /> וואטסאפ
              </a>
            </div>
          )}
        </section>
      </div>
      <div>
        <section className="st-card" style={{ display: 'grid', gap: 6 }}>
          <h2 style={{ margin: 0 }}>מחכים לתשובה שלך</h2>
          <a className="st-row" href="#studio/coach/trainees/requests" style={{ color: 'inherit', textDecoration: 'none' }}><span className="grow">בקשות הצטרפות ואימוני ניסיון</span><Icon name="chevron" size={16} /></a>
          <a className="st-row" href="#studio/coach/payments/debts" style={{ color: 'inherit', textDecoration: 'none' }}><span className="grow">דיווחי תשלום מהורים</span><Icon name="chevron" size={16} /></a>
          <small className="st-mut">הודעות נמסרות באפליקציה (פעמון והתראות). וואטסאפ נפתח אצלך לשליחה ידנית, ולכן לא מסומן כנשלח.</small>
        </section>
        <section className="st-card">
          <h2>נשלחו</h2>
          {!sent ? <Loading /> : sent.length === 0 ? <Empty>עוד לא נשלחו הודעות.</Empty> : sent.map((m) => (
            <div key={m.id} className="st-row" style={{ alignItems: 'flex-start' }}>
              <span className="grow" style={{ display: 'grid', gap: 4 }}>
                <span style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                  <span className={m.kind === 'reminder' ? 'st-tag gold' : 'st-tag'}>{m.kind === 'reminder' ? 'תזכורת' : audienceLabel[m.audience]}</span>
                  <span className="st-tag muted" title="נמסר בפעמון ובהתראות האפליקציה. וואטסאפ נשלח ידנית ולא נרשם כאן.">באפליקציה</span>
                  <span className="st-mut" style={{ fontSize: 13 }}>{m.target_label || 'כל המתאמנים'} · {m.players} {m.players === 1 ? 'מתאמן' : 'מתאמנים'} · {ago(m.created_at)}</span>
                </span>
                <span style={{ whiteSpace: 'pre-line', overflowWrap: 'anywhere' }}>{m.body}</span>
              </span>
              <button type="button" className="st-btn plain" style={{ minHeight: 34, padding: '0 8px' }} aria-label="מחיקת ההודעה" onClick={async () => {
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
  const when = `${new Date(session.starts_at).toDateString() === new Date().toDateString() ? 'היום' : fmtDay(session.starts_at)} ב-${fmtTime(session.starts_at)}`;
  const [text, setText] = useState(`תזכורת: ${session.title} ${when} · ${session.venue}`);
  const [open, setOpen] = useState(false);
  const [state, setState] = useState<'' | 'busy' | 'sent'>('');
  const [error, setError] = useState('');
  if (booked === 0) return null;
  if (!open)
    return (
      <button type="button" className="st-btn line" onClick={() => setOpen(true)}><Icon name="bell" size={16} /> תזכורת לנרשמים</button>
    );
  return (
    <div className="st-form" style={{ background: 'rgba(255,255,255,.03)', borderRadius: 14, padding: 10 }}>
      <label>תזכורת ל-{booked} {booked === 1 ? 'נרשם' : 'נרשמים'}
        <textarea rows={2} maxLength={1000} value={text} onChange={(e) => setText(e.target.value)} />
      </label>
      <ErrorLine text={error} />
      {state === 'sent' ? (
        <span className="st-tag green" role="status" style={{ justifySelf: 'start' }}>נשלח באפליקציה</span>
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
        }}><Icon name="chat" size={16} /> באפליקציה</button>
        <a className="st-btn line" href={`https://wa.me/?text=${encodeURIComponent(text.trim())}`} target="_blank" rel="noopener noreferrer"><Icon name="whatsapp" size={16} /> וואטסאפ</a>
        <button type="button" className="st-btn plain" onClick={() => setOpen(false)}>סגירה</button>
      </div>
    </div>
  );
}
