import { useEffect, useRef, useState } from 'react';
import { Icon } from '../../components/Icon';
import { supabase } from '../../lib/supabase';
import { ErrorLine } from '../ui';
import { Sheet, dateInput, timeInput } from '../TimeGrid';
import {
  addDays, cancelSession, coachBook, createSeries, createSession, fmtDay, fmtTime, friendly, groups as loadGroups, roster as loadRoster,
  sendMessage, sessionsBetween, updateSession, type Audience, type Business, type Group, type Session, type Trainee,
} from '../data';
import { joinVenue, linkError, splitVenue, venueText } from '../venue';
import { intlLocale } from '../../i18n/format';
import { tx } from '../../i18n';

/*
 * The coach's assistant: the coach writes (or dictates) a free-text command, e.g.
 * "קבע לי אימון ליום שני בשעה 15:30 במיכה ושלח על זה התראה לכל המתאמנים שלי".
 * The Edge Function coach-assistant turns it into PROPOSED actions with every field filled in.
 * The coach sees them as editable cards and nothing happens until "אישור וביצוע": then the app runs
 * the same calls as the regular screens (same permissions, same automatic notifications).
 * Shown only when VITE_COACH_ASSISTANT=1 (the function and its secret must exist first).
 */
export const assistantEnabled = import.meta.env.VITE_COACH_ASSISTANT === '1';

type Kind = 'create_session' | 'update_session' | 'cancel_session' | 'send_message';
type Proposal = {
  kind: Kind; session_id: string | null;
  title: string | null; date: string | null; time: string | null; minutes: number | null;
  venue: string | null; capacity: number | null; price: number | null; weeks: number | null;
  group_id: string | null; player_ids: string[]; note: string | null;
  audience: Audience | null; target_id: string | null; target_new: boolean; body: string | null; reason: string | null;
};
type Answer = { reply: string; question: string | null; proposals: Proposal[]; left?: number };

/** One editable card. Strings, as the inputs hold them; checked again before running. */
type Draft = {
  key: number; kind: Kind; on: boolean; session: Session | null;
  title: string; date: string; time: string; minutes: number; venue: string; venueLink: string;
  capacity: number; price: string; weeks: number; group: string; players: string[]; note: string;
  audience: Audience; target: string; targetNew: boolean; body: string; reason: string;
};

const errors: Record<string, string> = {
  not_configured: tx('studio.coach.Assistant.0'),
  daily_limit: tx('studio.coach.Assistant.1'),
  forbidden: tx('studio.coach.Assistant.2'),
  auth: tx('studio.coach.Assistant.3'),
  busy: tx('studio.coach.Assistant.4'),
  no_answer: tx('studio.coach.Assistant.5'),
};

async function ask(business: string, text: string, history: { text: string; reply: string }[]): Promise<Answer> {
  if (!supabase) throw new Error('no backend');
  const { data, error } = await supabase.functions.invoke('coach-assistant', { body: { business_id: business, text, history } });
  if (error) {
    // the function answers { error: code }; read it from the response when there is one
    const res = (error as { context?: Response }).context;
    let code = '';
    try { code = res ? ((await res.json()) as { error?: string }).error ?? '' : ''; } catch { /* not json */ }
    // the code in brackets helps support find the cause in the function's logs
    const tag = code || (res?.status ? String(res.status) : 'network');
    throw new Error(errors[code] ?? (res?.status === 404 ? errors.not_configured : tx('studio.coach.Assistant.6', { v0: tag })));
  }
  return data as Answer;
}

const minutesOf = (s: Session) => Math.round((Date.parse(s.ends_at) - Date.parse(s.starts_at)) / 60000);

function toDraft(p: Proposal, key: number, business: Business, sessions: Session[]): Draft {
  const session = p.session_id ? sessions.find((s) => s.id === p.session_id) ?? null : null;
  const base = session && p.kind === 'update_session' ? {
    title: session.title, date: dateInput(new Date(session.starts_at)), time: timeInput(new Date(session.starts_at)),
    minutes: minutesOf(session), venue: session.venue, capacity: session.capacity, price: session.price,
  } : null;
  const venue = splitVenue(p.venue ?? base?.venue ?? (p.kind === 'create_session' ? business.default_venue : '') ?? '');
  const price = p.price ?? base?.price ?? (p.kind === 'create_session' ? business.default_price : null) ?? null;
  return {
    key, kind: p.kind, on: true, session,
    title: p.title ?? base?.title ?? '',
    date: p.date ?? base?.date ?? '',
    time: p.time ?? base?.time ?? '',
    minutes: p.minutes ?? base?.minutes ?? business.default_minutes ?? 60,
    venue: venue.text, venueLink: venue.link,
    capacity: p.capacity ?? base?.capacity ?? (p.player_ids.length === 1 ? 1 : 8),
    price: price != null ? String(price) : '',
    weeks: p.weeks ?? 1,
    group: p.group_id ?? '',
    players: p.player_ids,
    note: p.note ?? '',
    audience: p.audience ?? 'all',
    target: p.target_id ?? '',
    targetNew: p.target_new,
    body: p.body ?? '',
    reason: p.reason ?? '',
  };
}

function startOf(d: Draft): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d.date) || !/^\d{2}:\d{2}$/.test(d.time)) return null;
  const s = new Date(`${d.date}T${d.time}`);
  return Number.isFinite(s.getTime()) ? s : null;
}
function parsePrice(v: string): number | null | undefined {
  if (v.trim() === '') return null;
  const n = Number(v.replace(',', '.'));
  return Number.isFinite(n) && n >= 0 && n <= 10000 ? Math.round(n * 100) / 100 : undefined;
}
/** What is still missing in a card, in words; '' when it can run. */
function problem(d: Draft, hasNew: boolean): string {
  if (!d.on) return '';
  if (d.kind === 'create_session' || d.kind === 'update_session') {
    if (!d.title.trim()) return tx('studio.coach.Assistant.7');
    const s = startOf(d);
    if (!s) return tx('studio.coach.Assistant.8');
    if (s.getTime() < Date.now()) return tx('studio.coach.Assistant.9');
    if (!joinVenue(d.venue, d.venueLink)) return tx('studio.coach.Assistant.10');
    const bad = linkError(d.venueLink, d.venue);
    if (bad) return bad;
    if (parsePrice(d.price) === undefined) return tx('studio.coach.Assistant.11');
    if (d.capacity < 1 || d.capacity > 200) return tx('studio.coach.Assistant.12');
    if (d.players.length > d.capacity) return tx('studio.coach.Assistant.13');
  }
  if (d.kind === 'send_message') {
    if (!d.body.trim()) return tx('studio.coach.Assistant.14');
    if (d.audience !== 'all' && !d.target && !(d.audience === 'session' && d.targetNew && hasNew)) return tx('studio.coach.Assistant.15');
  }
  return '';
}

export function CoachAssistant({ business }: { business: Business }) {
  const [open, setOpen] = useState(false);
  if (!assistantEnabled) return null;
  return (
    <>
      <button type="button" className="st-assist-fab" aria-label={tx('studio.coach.Assistant.16')} onClick={() => setOpen(true)}>
        <Icon name="bolt" size={22} /><span>{tx('studio.coach.Assistant.17')}</span>
      </button>
      {open && <AssistantSheet business={business} onClose={() => setOpen(false)} />}
    </>
  );
}

type Spoken = { start: () => void; stop: () => void; onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null; onend: (() => void) | null; lang: string; interimResults: boolean; continuous: boolean };
const SpeechApi = (typeof window !== 'undefined'
  ? (window as unknown as { SpeechRecognition?: new () => Spoken; webkitSpeechRecognition?: new () => Spoken }).SpeechRecognition
    ?? (window as unknown as { webkitSpeechRecognition?: new () => Spoken }).webkitSpeechRecognition
  : undefined);

const examples = [
  tx('studio.coach.Assistant.18'),
  tx('studio.coach.Assistant.19'),
  tx('studio.coach.Assistant.20'),
  tx('studio.coach.Assistant.21'),
];

function AssistantSheet({ business, onClose }: { business: Business; onClose: () => void }) {
  const [text, setText] = useState('');
  const [history, setHistory] = useState<{ text: string; reply: string }[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [answer, setAnswer] = useState<Answer | null>(null);
  const [drafts, setDrafts] = useState<Draft[]>([]);
  const [results, setResults] = useState<{ key: number; ok: boolean; text: string }[] | null>(null);
  const [groups, setGroups] = useState<Group[]>([]);
  const [players, setPlayers] = useState<Trainee[]>([]);
  const [listening, setListening] = useState(false);
  const rec = useRef<Spoken | null>(null);

  useEffect(() => {
    loadGroups(business.id).then(setGroups).catch(() => undefined);
    loadRoster(business.id).then(setPlayers).catch(() => undefined);
    return () => rec.current?.stop();
  }, [business.id]);

  const listen = () => {
    if (!SpeechApi) return;
    if (listening) { rec.current?.stop(); return; }
    const r = new SpeechApi();
    r.lang = intlLocale();
    r.interimResults = true;
    r.continuous = false;
    const before = text ? text.trim() + ' ' : '';
    r.onresult = (e) => setText(before + Array.from(e.results).map((x) => x[0].transcript).join(''));
    r.onend = () => setListening(false);
    rec.current = r;
    setListening(true);
    r.start();
  };

  const send = async () => {
    const t = text.trim();
    if (!t || busy) return;
    setBusy(true);
    setError('');
    try {
      const a = await ask(business.id, t, history);
      // sessions the answer points at (to show "before" and keep unchanged fields)
      const needs = a.proposals.some((p) => p.session_id);
      const sessions = needs ? await sessionsBetween(business.id, new Date(), addDays(new Date(), 61)).catch(() => [] as Session[]) : [];
      setAnswer(a);
      setDrafts(a.proposals.map((p, i) => toDraft(p, i + 1, business, sessions)));
      setHistory((h) => [...h, { text: t, reply: [a.reply, a.question].filter(Boolean).join(' ') }].slice(-3));
      setText('');
    } catch (e) {
      setError(e instanceof Error ? e.message : tx('studio.coach.Assistant.22'));
    } finally {
      setBusy(false);
    }
  };

  const hasNew = drafts.some((d) => d.on && d.kind === 'create_session' && d.weeks === 1);
  const issues = drafts.map((d) => problem(d, hasNew));
  const ready = drafts.some((d) => d.on) && issues.every((x) => !x);

  const run = async () => {
    if (!ready || busy) return;
    setBusy(true);
    const out: { key: number; ok: boolean; text: string }[] = [];
    let newSession: string | null = null;
    for (const d of drafts.filter((x) => x.on)) {
      try {
        const start = startOf(d);
        const venue = joinVenue(d.venue, d.venueLink);
        const price = parsePrice(d.price) ?? null;
        if (d.kind === 'create_session' && start) {
          if (d.weeks > 1) {
            await createSeries({ business: business.id, title: d.title.trim(), first: start.toISOString(), minutes: d.minutes, venue,
              capacity: d.capacity, price, weeks: d.weeks, group: d.group || null, players: d.players });
            out.push({ key: d.key, ok: true, text: tx('studio.coach.Assistant.23', { v0: d.weeks, v1: d.title }) });
          } else {
            const s = await createSession({
              business_id: business.id, group_id: d.group || null, title: d.title.trim(), venue, capacity: d.capacity, price,
              starts_at: start.toISOString(), ends_at: new Date(start.getTime() + d.minutes * 60000).toISOString(),
              ...(d.note.trim() ? { note: d.note.trim().slice(0, 300) } : {}),
            });
            newSession = s.id;
            for (const p of d.players) await coachBook(s.id, p, true);
            out.push({ key: d.key, ok: true, text: tx('studio.coach.Assistant.24', { v0: d.title, v1: fmtDay(s.starts_at), v2: fmtTime(s.starts_at) }) });
          }
        } else if (d.kind === 'update_session' && d.session && start) {
          await updateSession(d.session.id, {
            title: d.title.trim(), starts_at: start.toISOString(), ends_at: new Date(start.getTime() + d.minutes * 60000).toISOString(),
            venue, capacity: d.capacity, price,
          });
          out.push({ key: d.key, ok: true, text: tx('studio.coach.Assistant.25', { v0: d.title, v1: fmtDay(start.toISOString()), v2: d.time }) });
        } else if (d.kind === 'cancel_session' && d.session) {
          await cancelSession(d.session.id, d.reason.trim());
          out.push({ key: d.key, ok: true, text: tx('studio.coach.Assistant.26', { v0: d.session.title, v1: fmtDay(d.session.starts_at) }) });
        } else if (d.kind === 'send_message') {
          const target = d.audience === 'all' ? null : d.audience === 'session' && d.targetNew ? newSession : d.target;
          if (d.audience !== 'all' && !target) throw new Error(tx('studio.coach.Assistant.27'));
          const r = await sendMessage(business.id, d.audience, target, d.body.trim());
          out.push({ key: d.key, ok: true, text: tx('studio.coach.Assistant.28', { v0: r.families }) });
        }
      } catch (e) {
        out.push({ key: d.key, ok: false, text: e instanceof Error && e.message === tx('studio.coach.Assistant.27') ? e.message : friendly(e) });
      }
    }
    setResults(out);
    setBusy(false);
  };

  const reset = () => { setAnswer(null); setDrafts([]); setResults(null); setError(''); setHistory([]); };
  const set = (key: number, patch: Partial<Draft>) => setDrafts((o) => o.map((d) => (d.key === key ? { ...d, ...patch } : d)));
  const openCalendar = () => {
    onClose();
    if (window.location.hash.startsWith('#studio/coach/calendar')) window.location.reload();
    else window.location.hash = 'studio/coach/calendar';
  };

  return (
    <Sheet title={tx('studio.coach.Assistant.17')} onClose={onClose}>
      <div className="st-assist" style={{ display: 'grid', gap: 12, maxHeight: '75vh', overflow: 'auto' }}>
        {results ? (
          <>
            {results.map((r) => (
              <div key={r.key} className="st-card" style={{ display: 'flex', gap: 8, alignItems: 'center', padding: 12 }}>
                <Icon name={r.ok ? 'check' : 'close'} size={18} />
                <span>{r.text}</span>
              </div>
            ))}
            <div className="st-actions">
              <button type="button" className="st-btn" onClick={openCalendar}>{tx('studio.coach.Assistant.29')}</button>
              <button type="button" className="st-btn line" onClick={reset}>{tx('studio.coach.Assistant.30')}</button>
            </div>
          </>
        ) : (
          <>
            {answer && (
              <div style={{ display: 'grid', gap: 10 }}>
                {answer.reply && <p style={{ margin: 0 }}>{answer.reply}</p>}
                {answer.question && <p style={{ margin: 0, fontWeight: 700 }}>{answer.question}</p>}
                {drafts.map((d, i) => (
                  <DraftCard key={d.key} d={d} issue={issues[i]} groups={groups} players={players} hasNew={hasNew}
                    onChange={(p) => set(d.key, p)} />
                ))}
                {drafts.length > 0 && (
                  <div className="st-actions">
                    <button type="button" className="st-btn" disabled={!ready || busy} onClick={() => void run()}>
                      {busy ? tx('studio.coach.Assistant.31') : tx('studio.coach.Assistant.32')}
                    </button>
                    <button type="button" className="st-btn plain" onClick={reset}>{tx('studio.coach.Assistant.33')}</button>
                  </div>
                )}
                {drafts.length > 0 && <small className="st-mut">{tx('studio.coach.Assistant.34')}</small>}
              </div>
            )}
            {!answer && (
              <>
                <span className="st-mut">{tx('studio.coach.Assistant.35')}</span>
                <div className="st-chips" style={{ flexWrap: 'wrap' }}>
                  {examples.map((x) => <button key={x} type="button" className="st-chip" style={{ whiteSpace: 'normal', textAlign: 'start' }} onClick={() => setText(x)}>{x}</button>)}
                </div>
              </>
            )}
            {(!answer || answer.question || drafts.length === 0) && (
              <form className="st-form" onSubmit={(e) => { e.preventDefault(); void send(); }}>
                <label>{answer?.question ? tx('studio.coach.Assistant.36') : answer ? tx('studio.coach.Assistant.37') : tx('studio.coach.Assistant.38')}
                  <textarea rows={3} maxLength={800} autoFocus value={text} onChange={(e) => setText(e.target.value)}
                    placeholder={tx('studio.coach.Assistant.39')}
                    onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); void send(); } }} />
                </label>
                <div className="st-actions">
                  <button className="st-btn" disabled={!text.trim() || busy}>{busy ? tx('studio.coach.Assistant.40') : tx('studio.coach.Assistant.41')}</button>
                  {SpeechApi && (
                    <button type="button" className={listening ? 'st-btn' : 'st-btn line'} style={{ flex: 'none' }} onClick={listen}
                      aria-pressed={listening}>{listening ? tx('studio.coach.Assistant.42') : tx('studio.coach.Assistant.43')}</button>
                  )}
                </div>
              </form>
            )}
            <ErrorLine text={error} />
          </>
        )}
      </div>
    </Sheet>
  );
}

const kindLabel: Record<Kind, string> = {
  create_session: tx('studio.coach.Assistant.44'), update_session: tx('studio.coach.Assistant.45'), cancel_session: tx('studio.coach.Assistant.46'), send_message: tx('studio.coach.Assistant.47'),
};
const minuteChoices = (cur: number) => [...new Set([30, 45, 60, 75, 90, 120, cur])].sort((a, b) => a - b);

function DraftCard({ d, issue, groups, players, hasNew, onChange }: {
  d: Draft; issue: string; groups: Group[]; players: Trainee[]; hasNew: boolean; onChange: (p: Partial<Draft>) => void;
}) {
  const name = (id: string) => { const p = players.find((x) => x.player_id === id); return p ? `${p.first_name} ${p.last_name}`.trim() : tx('studio.coach.Assistant.48'); };
  const start = startOf(d);
  const autoNotice = d.kind === 'create_session' && start && start.getTime() > Date.now()
    ? d.weeks > 1 || d.capacity > 1
      ? (d.group ? tx('studio.coach.Assistant.49', { v0: groups.find((g) => g.id === d.group)?.name ?? '' }) : tx('studio.coach.Assistant.50'))
      : d.players.length ? tx('studio.coach.Assistant.51') : ''
    : d.kind === 'update_session' ? tx('studio.coach.Assistant.52')
    : d.kind === 'cancel_session' ? tx('studio.coach.Assistant.53') : '';
  const txt = (k: keyof Draft) => (e: { target: { value: string } }) => onChange({ [k]: e.target.value } as Partial<Draft>);
  const num = (k: keyof Draft) => (e: { target: { value: string } }) => onChange({ [k]: Number(e.target.value) } as Partial<Draft>);

  return (
    <section className="st-card" style={{ display: 'grid', gap: 10, opacity: d.on ? 1 : 0.55 }}>
      <label style={{ display: 'flex', gap: 8, alignItems: 'center', fontWeight: 700 }}>
        <input type="checkbox" checked={d.on} onChange={(e) => onChange({ on: e.target.checked })} />
        {kindLabel[d.kind]}
        {d.session && <span className="st-tag navy">{d.session.title} · {fmtDay(d.session.starts_at)} {fmtTime(d.session.starts_at)} · {venueText(d.session.venue)}</span>}
      </label>
      {d.on && (d.kind === 'create_session' || d.kind === 'update_session') && (
        <div className="st-form">
          <label>{tx('studio.coach.Assistant.54')}<input maxLength={120} value={d.title} onChange={txt('title')} /></label>
          <div className="st-grid2">
            <label>{tx('studio.coach.Assistant.55')}<input type="date" value={d.date} onChange={txt('date')} /></label>
            <label>{tx('studio.coach.Assistant.56')}<input type="time" value={d.time} onChange={txt('time')} /></label>
          </div>
          <div className="st-grid2">
            <label>{tx('studio.coach.Assistant.57')}<input maxLength={200} value={d.venue} onChange={txt('venue')} /></label>
            <label>{tx('studio.coach.Assistant.58')}<select value={d.minutes} onChange={num('minutes')}>{minuteChoices(d.minutes).map((m) => <option key={m} value={m}>{m}{' '}{tx('studio.coach.Assistant.59')}</option>)}</select></label>
          </div>
          {d.venueLink && <small className="st-mut">{tx('studio.coach.Assistant.60')}</small>}
          <div className="st-grid2">
            <label>{tx('studio.coach.Assistant.61')}<input type="number" inputMode="numeric" min={1} max={200} value={d.capacity} onChange={num('capacity')} /></label>
            <label>{tx('studio.coach.Assistant.62')}<input inputMode="decimal" value={d.price} onChange={txt('price')} placeholder={tx('studio.coach.Assistant.63')} /></label>
          </div>
          {d.kind === 'create_session' && (
            <>
              <div className="st-grid2">
                <label>{tx('studio.coach.Assistant.64')}<select value={d.weeks} onChange={num('weeks')}>{[...new Set([1, 4, 8, 12, 26, d.weeks])].sort((a, b) => a - b).map((n) => <option key={n} value={n}>{n === 1 ? tx('studio.coach.Assistant.65') : tx('studio.coach.Assistant.66', { v0: n })}</option>)}</select></label>
                {groups.length > 0 && <label>{tx('studio.coach.Assistant.67')}<select value={d.group} onChange={txt('group')}><option value="">{tx('studio.coach.Assistant.68')}</option>{groups.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}</select></label>}
              </div>
              {d.weeks === 1 && <label>{tx('studio.coach.Assistant.69')}<input maxLength={300} value={d.note} onChange={txt('note')} placeholder={tx('studio.coach.Assistant.63')} /></label>}
              {d.players.length > 0 && (
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
                  <span className="st-mut">{tx('studio.coach.Assistant.70')}</span>
                  {d.players.map((p) => (
                    <button key={p} type="button" className="st-toggle on" aria-label={tx('studio.coach.Assistant.71', { v0: name(p) })}
                      onClick={() => onChange({ players: d.players.filter((x) => x !== p) })}>{name(p)} ✕</button>
                  ))}
                </div>
              )}
            </>
          )}
        </div>
      )}
      {d.on && d.kind === 'cancel_session' && (
        <div className="st-form"><label>{tx('studio.coach.Assistant.72')}<input maxLength={120} value={d.reason} onChange={txt('reason')} /></label></div>
      )}
      {d.on && d.kind === 'send_message' && (
        <div className="st-form">
          <label>{tx('studio.coach.Assistant.67')}<select value={d.audience === 'session' && d.targetNew ? 'new' : d.audience === 'all' ? 'all' : `${d.audience}:${d.target}`}
            onChange={(e) => {
              const v = e.target.value;
              if (v === 'all') onChange({ audience: 'all', target: '', targetNew: false });
              else if (v === 'new') onChange({ audience: 'session', target: '', targetNew: true });
              else { const [a, t] = v.split(':'); onChange({ audience: a as Audience, target: t, targetNew: false }); }
            }}>
            <option value="all">{tx('studio.coach.Assistant.73')}</option>
            {hasNew && <option value="new">{tx('studio.coach.Assistant.74')}</option>}
            {groups.map((g) => <option key={g.id} value={`group:${g.id}`}>{tx('studio.coach.Assistant.75')}{' '}{g.name}</option>)}
            {players.map((p) => <option key={p.player_id} value={`player:${p.player_id}`}>{p.first_name} {p.last_name}</option>)}
            {d.audience === 'session' && d.target && <option value={`session:${d.target}`}>{tx('studio.coach.Assistant.76')}</option>}
          </select></label>
          <label>{tx('studio.coach.Assistant.77')}<textarea rows={3} maxLength={1000} value={d.body} onChange={txt('body')} /></label>
        </div>
      )}
      {d.on && autoNotice && <small className="st-mut"><Icon name="bell" size={14} /> {autoNotice}</small>}
      {issue && <ErrorLine text={issue} />}
    </section>
  );
}
