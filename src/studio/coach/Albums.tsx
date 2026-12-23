import { useEffect, useState } from 'react';
import { Icon } from '../../components/Icon';
import { ErrorLine } from '../ui';
import { addSessionAlbum, friendly, removeSessionAlbum, sessionAlbums, type SessionAlbum } from '../data';
import { detectProvider, linkProblem, providerLabel, PROVIDERS, PUBLIC_LINK_WARNING } from '../../lib/galleryApi';
import { tx } from '../../i18n';

const CONSENT_VERSION = 'studio-v1-2026-12';
const CONSENT =
  tx('studio.coach.Albums.0');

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
        <b style={{ flex: 1 }}>{tx('studio.coach.Albums.1')}</b>
        {!adding && <button type="button" className="st-btn plain" style={{ minHeight: 36 }} onClick={() => setAdding(true)}><Icon name="plus" size={16} />{' '}{tx('studio.coach.Albums.2')}</button>}
      </div>
      {list && list.length === 0 && !adding && <span className="st-mut">{tx('studio.coach.Albums.3')}</span>}
      {list?.map((a) => (
        <div key={a.id} className="st-row">
          <a className="grow" href={a.url} target="_blank" rel="noopener noreferrer" style={{ display: 'grid', color: 'inherit', textDecoration: 'none' }}>
            <b>{a.title || tx('studio.coach.Albums.4')} <Icon name="external" size={14} /></b>
            <span className="st-mut">{providerLabel(a.provider)}</span>
          </a>
          <button type="button" className="st-btn plain" style={{ minHeight: 36 }} aria-label={tx('studio.coach.Albums.5')} disabled={busy}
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
            }}>{tx('studio.coach.Albums.6')}</button>
        </div>
      ))}
      {adding && (
        <form className="st-form" style={{ display: 'grid', gap: 8 }} onSubmit={async (e) => {
          e.preventDefault();
          const problem = linkProblem(null, url);
          if (problem) return setError(problem);
          if (!ok) return setError(tx('studio.coach.Albums.7'));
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
          <span className="st-mut">{tx('studio.coach.Albums.8')}{PROVIDERS.map((p) => p.label).slice(0, 3).join(', ')}{' '}{tx('studio.coach.Albums.9')}</span>
          <label>{tx('studio.coach.Albums.10')}<input dir="ltr" inputMode="url" placeholder="https://photos.app.goo.gl/…" value={url} onChange={(e) => setUrl(e.target.value)} /></label>
          {provider && <span className="st-tag sky" style={{ justifySelf: 'start' }}>{providerLabel(provider)}</span>}
          <label>{tx('studio.coach.Albums.11')}<input maxLength={60} value={title} placeholder={tx('studio.coach.Albums.4')} onChange={(e) => setTitle(e.target.value)} /></label>
          <label style={{ display: 'flex', gap: 8, alignItems: 'flex-start', fontWeight: 400 }}>
            <input type="checkbox" checked={ok} onChange={(e) => setOk(e.target.checked)} style={{ width: 20, height: 20, marginTop: 2, flex: 'none' }} />
            <span>{CONSENT}</span>
          </label>
          <small className="st-mut">{PUBLIC_LINK_WARNING}</small>
          <div className="st-actions">
            <button className="st-btn" disabled={busy}>{busy ? tx('studio.coach.Albums.12') : tx('studio.coach.Albums.13')}</button>
            <button type="button" className="st-btn plain" onClick={() => { setAdding(false); setError(''); }}>{tx('studio.coach.Albums.14')}</button>
          </div>
        </form>
      )}
      <ErrorLine text={error} />
    </div>
  );
}
