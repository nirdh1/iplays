import { useEffect, useState } from 'react';
import { Icon } from '../../components/Icon';
import { ErrorLine } from '../ui';
import { addSessionAlbum, friendly, removeSessionAlbum, sessionAlbums, type SessionAlbum } from '../data';
import { detectProvider, linkProblem, providerLabel, PROVIDERS, PUBLIC_LINK_WARNING } from '../../lib/galleryApi';

const CONSENT_VERSION = 'studio-v1-2026-12';
const CONSENT =
  'התמונות נשמרות בחשבון הענן שלי ולא ב-iPlays. יש לי אישור מההורים לצלם ולשתף את הילדים שמופיעים בתמונות, והאלבום ייפתח רק להורים של מי שנרשם לאימון הזה.';

/** Photo album for one training: a share link to the coach's own cloud album. Seen by the families booked to it. */
export function SessionAlbums({ sessionId }: { sessionId: string }) {
  const [list, setList] = useState<SessionAlbum[] | null>(null);
  const [adding, setAdding] = useState(false);
  const [url, setUrl] = useState('');
  const [title, setTitle] = useState('');
  const [ok, setOk] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [rev, setRev] = useState(0);
  useEffect(() => {
    sessionAlbums(sessionId).then(setList).catch(() => setList([]));
  }, [sessionId, rev]);
  const provider = detectProvider(url);

  return (
    <div style={{ display: 'grid', gap: 8, borderTop: '1px solid var(--st-line)', paddingTop: 10 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <Icon name="photo" size={18} />
        <b style={{ flex: 1 }}>גלריית האימון</b>
        {!adding && <button type="button" className="st-btn plain" style={{ minHeight: 36 }} onClick={() => setAdding(true)}><Icon name="plus" size={16} /> אלבום</button>}
      </div>
      {list && list.length === 0 && !adding && <span className="st-mut">אין עדיין תמונות מהאימון הזה.</span>}
      {list?.map((a) => (
        <div key={a.id} className="st-row">
          <a className="grow" href={a.url} target="_blank" rel="noopener noreferrer" style={{ display: 'grid', color: 'inherit', textDecoration: 'none' }}>
            <b>{a.title || 'תמונות מהאימון'} <Icon name="external" size={14} /></b>
            <span className="st-mut">{providerLabel(a.provider)}</span>
          </a>
          <button type="button" className="st-btn plain" style={{ minHeight: 36 }} aria-label="הסרת האלבום מהאימון" disabled={busy}
            onClick={async () => {
              setBusy(true);
              try {
                await removeSessionAlbum(a.id);
                setRev((r) => r + 1);
              } catch (e) {
                setError(friendly(e));
              } finally {
                setBusy(false);
              }
            }}>הסרה</button>
        </div>
      ))}
      {adding && (
        <form className="st-form" style={{ display: 'grid', gap: 8 }} onSubmit={async (e) => {
          e.preventDefault();
          const problem = linkProblem(null, url);
          if (problem) return setError(problem);
          if (!ok) return setError('צריך לאשר את תנאי השיתוף');
          setBusy(true);
          setError('');
          try {
            await addSessionAlbum(sessionId, title.trim(), provider!, url.trim(), CONSENT_VERSION);
            setAdding(false);
            setUrl('');
            setTitle('');
            setOk(false);
            setRev((r) => r + 1);
          } catch (x) {
            setError(friendly(x));
          } finally {
            setBusy(false);
          }
        }}>
          <span className="st-mut">יוצרים אלבום משותף ב-{PROVIDERS.map((p) => p.label).slice(0, 3).join(', ')} או Dropbox, מעתיקים את קישור השיתוף ומדביקים כאן.</span>
          <label>קישור לאלבום<input dir="ltr" inputMode="url" placeholder="https://photos.app.goo.gl/…" value={url} onChange={(e) => setUrl(e.target.value)} /></label>
          {provider && <span className="st-tag sky" style={{ justifySelf: 'start' }}>{providerLabel(provider)}</span>}
          <label>כותרת (לא חובה)<input maxLength={60} value={title} placeholder="תמונות מהאימון" onChange={(e) => setTitle(e.target.value)} /></label>
          <label style={{ display: 'flex', gap: 8, alignItems: 'flex-start', fontWeight: 400 }}>
            <input type="checkbox" checked={ok} onChange={(e) => setOk(e.target.checked)} style={{ width: 20, height: 20, marginTop: 2, flex: 'none' }} />
            <span>{CONSENT}</span>
          </label>
          <small className="st-mut">{PUBLIC_LINK_WARNING}</small>
          <div className="st-actions">
            <button className="st-btn" disabled={busy}>{busy ? 'שומר…' : 'שמירה'}</button>
            <button type="button" className="st-btn plain" onClick={() => { setAdding(false); setError(''); }}>ביטול</button>
          </div>
        </form>
      )}
      <ErrorLine text={error} />
    </div>
  );
}
