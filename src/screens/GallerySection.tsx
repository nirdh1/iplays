/**
 * "גלריה" tab of the team page: albums parents share from their own cloud
 * (Google Photos / Drive, iCloud, OneDrive, Dropbox). iplays keeps only the
 * link: no upload, no thumbnails, no media through our servers. Cards show the
 * cloud service's icon instead of a preview image.
 * Server: supabase/migrations/20261103400000_team_gallery.sql
 */
import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { Icon } from '../components/Icon';
import { BottomSheet } from '../components/shell';
import { Button, Card, EmptyState, SectionHeader, Tag } from '../components/ui';
import { Err, Field } from '../components/form';
import { friendlyError } from '../lib/api';
import { supabase } from '../lib/supabase';
import {
  CONSENT_CHECKBOX,
  CONSENT_PARAGRAPHS,
  CONSENT_TITLE,
  PROVIDERS,
  PUBLIC_LINK_WARNING,
  albumReports,
  categoryLabel,
  detectProvider,
  dismissAlbumReports,
  galleryError,
  isSafeLink,
  linkProblem,
  linkableEvents,
  providerLabel,
  providerOf,
  publishAlbum,
  removeAlbum,
  reportAlbum,
  reportReasonLabel,
  restoreAlbum,
  shortDate,
  teamGallery,
  updateAlbum,
  type Album,
  type AlbumCategory,
  type AlbumInput,
  type AlbumReport,
  type GalleryEvent,
  type ProviderId,
  type ReportReason,
} from '../lib/galleryApi';
import '../theme/career.css';
import '../theme/gallery.css';
import { tx } from '../i18n';

type Filter = 'all' | AlbumCategory;
const filters: Filter[] = ['all', 'match', 'training', 'event', 'general'];

const errText = (e: unknown) => galleryError(e) ?? friendlyError(e);

async function can(fn: 'gallery_can_post' | 'gallery_can_moderate', teamId: string): Promise<boolean> {
  if (!supabase) return false;
  const { data, error } = await supabase.rpc(fn, { p_team: teamId });
  return !error && data === true;
}

export function GallerySection({ teamId }: { teamId: string }) {
  const [albums, setAlbums] = useState<Album[] | null | undefined>(undefined);
  const [canPost, setCanPost] = useState(false);
  const [canModerate, setCanModerate] = useState(false);
  const [filter, setFilter] = useState<Filter>('all');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [editing, setEditing] = useState<Album | 'new' | null>(null);
  const [reporting, setReporting] = useState<{ album: Album; reason?: ReportReason } | null>(null);
  const [moderating, setModerating] = useState<Album | null>(null);
  const [events, setEvents] = useState<GalleryEvent[]>([]);

  const load = useCallback(async () => {
    try {
      setError(null);
      setAlbums(await teamGallery(teamId));
    } catch (e) {
      setError(errText(e));
      setAlbums([]);
    }
  }, [teamId]);

  useEffect(() => {
    void load();
    void can('gallery_can_post', teamId).then(setCanPost);
    void can('gallery_can_moderate', teamId).then(setCanModerate);
  }, [load, teamId]);

  const openEditor = (a: Album | 'new') => {
    setEditing(a);
    if (!events.length) void linkableEvents(teamId).then(setEvents).catch(() => setEvents([]));
  };

  const counts = useMemo(() => {
    const live = (albums ?? []).filter((a) => !a.removed_at);
    const c: Record<Filter, number> = { all: live.length, match: 0, training: 0, event: 0, general: 0 };
    live.forEach((a) => (c[a.category] += 1));
    return c;
  }, [albums]);

  if (albums === undefined) return <p className="ip-muted ip-pad">{tx('screens.GallerySection.0')}</p>;
  if (albums === null) {
    return <EmptyState icon="photo" title={tx('screens.GallerySection.1')} text={tx('screens.GallerySection.2')} />;
  }

  const shown = albums.filter((a) => filter === 'all' || a.category === filter);
  const live = shown.filter((a) => !a.removed_at);
  const removed = shown.filter((a) => a.removed_at);

  async function ownerRemove(a: Album) {
    if (!window.confirm(tx('screens.GallerySection.3', { v0: a.title }))) return;
    try {
      await removeAlbum(a.id);
      setNotice(tx('screens.GallerySection.4'));
      await load();
    } catch (e) {
      setError(errText(e));
    }
  }

  return (
    <div className="ip-stack">
      <section>
        <SectionHeader title={tx('screens.GallerySection.5')} icon="photo" />
        <Card className="ip-gal-intro">
          <p>
            {tx('screens.GallerySection.6')}
          </p>
          {canPost && (
            <Button variant="primary" icon="plus" onClick={() => openEditor('new')}>
              {tx('screens.GallerySection.7')}
            </Button>
          )}
        </Card>
      </section>

      {error && <p className="ip-error" role="alert">{error}</p>}
      {notice && (
        <Card className="ip-gal-notice">
          <Tag tone="lime" icon="check">{tx('screens.GallerySection.8')}</Tag>
          <p>{notice}</p>
        </Card>
      )}

      <div className="ip-chip-row ip-gal-filters" role="tablist" aria-label={tx('screens.GallerySection.9')}>
        {filters.map((f) => (
          <button key={f} type="button" role="tab" aria-selected={filter === f} className={`ip-chip ${filter === f ? 'is-on' : ''}`} onClick={() => setFilter(f)}>
            {f === 'all' ? tx('screens.GallerySection.10') : categoryLabel[f]}
            {counts[f] > 0 && <span className="ip-gal-count"> {counts[f]}</span>}
          </button>
        ))}
      </div>

      {live.length === 0 ? (
        <EmptyState
          icon="photo"
          title={filter === 'all' ? tx('screens.GallerySection.11') : tx('screens.GallerySection.12', { v0: categoryLabel[filter as AlbumCategory] })}
          text={canPost ? tx('screens.GallerySection.13') : tx('screens.GallerySection.14')}
        />
      ) : (
        <ul className="ip-gal-list">
          {live.map((a) => (
            <AlbumCard
              key={a.id}
              album={a}
              canModerate={canModerate}
              onEdit={() => openEditor(a)}
              onRemove={() => void ownerRemove(a)}
              onReport={(reason) => setReporting({ album: a, reason })}
              onModerate={() => setModerating(a)}
            />
          ))}
        </ul>
      )}

      {live.length > 0 && (
        <p className="ip-footnote">
          {tx('screens.GallerySection.15')}
        </p>
      )}

      {removed.length > 0 && (
        <section>
          <SectionHeader title={tx('screens.GallerySection.16')} icon="close" />
          <ul className="ip-gal-list">
            {removed.map((a) => (
              <li key={a.id} className="ip-card ip-card--padded ip-gal-card is-removed">
                <div className="ip-gal-card-head">
                  <ProviderTile provider={a.provider} />
                  <span className="ip-list-row-text">
                    <span className="ip-list-row-title">{a.title}</span>
                    <span className="ip-list-row-sub">
                      {a.is_mine ? tx('screens.GallerySection.17') : tx('screens.GallerySection.18', { v0: a.publisher })}
                      {a.removed_reason ? ` · ${a.removed_reason}` : ''}
                    </span>
                  </span>
                </div>
                <div className="ip-btn-row">
                  {canModerate && (
                    <Button
                      variant="secondary"
                      size="sm"
                      icon="undo"
                      onClick={async () => {
                        try {
                          await restoreAlbum(a.id);
                          await load();
                        } catch (e) {
                          setError(errText(e));
                        }
                      }}
                    >
                      {tx('screens.GallerySection.19')}
                    </Button>
                  )}
                  {a.is_mine && (
                    <Button variant="ghost" size="sm" onClick={() => void ownerRemove(a)}>
                      {tx('screens.GallerySection.20')}
                    </Button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      <AlbumSheet
        teamId={teamId}
        album={editing}
        events={events}
        onClose={() => setEditing(null)}
        onSaved={async (msg) => {
          setEditing(null);
          setNotice(msg);
          await load();
        }}
      />
      <ReportSheet
        target={reporting}
        onClose={() => setReporting(null)}
        onSent={async (msg) => {
          setReporting(null);
          setNotice(msg);
          await load();
        }}
      />
      <ModerateSheet
        album={moderating}
        onClose={() => setModerating(null)}
        onDone={async (msg) => {
          setModerating(null);
          setNotice(msg);
          await load();
        }}
      />
    </div>
  );
}

function ProviderTile({ provider }: { provider: ProviderId }) {
  return (
    <span className={`ip-gal-tile ip-gal-tile--${provider}`} aria-hidden>
      <Icon name={provider === 'google_photos' || provider === 'icloud' ? 'photo' : 'cloud'} size={24} />
    </span>
  );
}

function AlbumCard({
  album: a,
  canModerate,
  onEdit,
  onRemove,
  onReport,
  onModerate,
}: {
  album: Album;
  canModerate: boolean;
  onEdit: () => void;
  onRemove: () => void;
  onReport: (reason?: ReportReason) => void;
  onModerate: () => void;
}) {
  const safe = isSafeLink(a.provider, a.url);
  const when = a.event_at ? shortDate(a.event_at) : a.event_date ? shortDate(a.event_date) : shortDate(a.created_at);
  return (
    <li className="ip-card ip-card--padded ip-gal-card">
      <div className="ip-gal-card-head">
        <ProviderTile provider={a.provider} />
        <span className="ip-list-row-text">
          <span className="ip-list-row-title">{a.title}</span>
          <span className="ip-list-row-sub">
            {a.publisher}
            {a.is_mine && tx('screens.GallerySection.21')} · {when}
          </span>
        </span>
        {canModerate && a.open_reports > 0 && (
          <button type="button" className="ip-gal-flag" onClick={onModerate}>
            <Tag tone="warning" icon="flag">{a.open_reports === 1 ? tx('screens.GallerySection.22') : tx('screens.GallerySection.23', { v0: a.open_reports })}</Tag>
          </button>
        )}
      </div>
      <div className="ip-gal-meta">
        <Tag tone="blue">{categoryLabel[a.category]}</Tag>
        {a.event_label && <Tag tone="neutral" icon={a.match_id ? 'ball' : 'calendar'}>{a.event_label}</Tag>}
        <Tag tone="neutral" icon="cloud">{providerLabel(a.provider)}</Tag>
      </div>
      {safe ? (
        <a className="ip-btn ip-btn--primary ip-btn--block ip-gal-open" href={a.url} target="_blank" rel="noopener noreferrer nofollow" referrerPolicy="no-referrer">
          <Icon name="external" size={18} />
          {tx('screens.GallerySection.24')}
        </a>
      ) : (
        <p className="ip-error">{tx('screens.GallerySection.25')}</p>
      )}
      <div className="ip-gal-actions">
        {a.is_mine ? (
          <>
            <Button variant="ghost" size="sm" icon="edit" onClick={onEdit}>
              {tx('screens.GallerySection.26')}
            </Button>
            <Button variant="ghost" size="sm" icon="close" onClick={onRemove}>
              {tx('screens.GallerySection.27')}
            </Button>
          </>
        ) : a.my_report ? (
          <span className="ip-muted ip-gal-reported">{tx('screens.GallerySection.28')}</span>
        ) : (
          <>
            <Button variant="ghost" size="sm" onClick={() => onReport('broken_link')}>
              {tx('screens.GallerySection.29')}
            </Button>
            <Button variant="ghost" size="sm" icon="flag" onClick={() => onReport()}>
              {tx('screens.GallerySection.22')}
            </Button>
          </>
        )}
        {canModerate && !a.is_mine && (
          <Button variant="ghost" size="sm" icon="shield" onClick={onModerate}>
            {tx('screens.GallerySection.30')}
          </Button>
        )}
      </div>
    </li>
  );
}

/* ------------------------------------------------------------ add / edit */

type Step = 1 | 2 | 3;
const emptyInput = (): AlbumInput => ({ title: '', provider: 'google_photos', url: '', category: 'general', trainingId: null, matchId: null, eventDate: null, consent: false });

function AlbumSheet({
  teamId,
  album,
  events,
  onClose,
  onSaved,
}: {
  teamId: string;
  album: Album | 'new' | null;
  events: GalleryEvent[];
  onClose: () => void;
  onSaved: (message: string) => Promise<void>;
}) {
  const isNew = album === 'new';
  const existing = album && album !== 'new' ? album : null;
  const [step, setStep] = useState<Step>(1);
  const [f, setF] = useState<AlbumInput>(emptyInput);
  const [providerNote, setProviderNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!album) return;
    setError(null);
    setProviderNote(null);
    if (album === 'new') {
      setF(emptyInput());
      setStep(1);
    } else {
      setF({
        title: album.title,
        provider: album.provider,
        url: album.url,
        category: album.category,
        trainingId: album.training_id,
        matchId: album.match_id,
        eventDate: album.event_date,
        consent: false,
      });
      setStep(2);
    }
  }, [album]);

  const linkChanged = !existing || existing.url !== f.url.trim() || existing.provider !== f.provider;
  const problem = linkProblem(f.provider, f.url);
  const provider = providerOf(f.provider)!;
  const eventKind = f.category === 'match' ? 'match' : f.category === 'training' ? 'training' : null;
  const eventOptions = events.filter((e) => e.kind === eventKind);
  const eventValue = f.category === 'match' ? f.matchId ?? '' : f.category === 'training' ? f.trainingId ?? '' : '';
  const detailsOk = !problem && f.title.trim().length > 0 && f.title.trim().length <= 80;

  function onLink(value: string) {
    const detected = detectProvider(value);
    if (detected && detected !== f.provider) {
      setProviderNote(tx('screens.GallerySection.31', { v0: providerLabel(detected) }));
      setF({ ...f, url: value, provider: detected });
    } else setF({ ...f, url: value });
  }

  function onCategory(c: AlbumCategory) {
    setF({ ...f, category: c, trainingId: null, matchId: null, eventDate: c === 'event' ? f.eventDate : null });
  }

  function onEvent(id: string) {
    const ev = events.find((e) => e.id === id);
    const title = !f.title.trim() && ev ? `${ev.label} · ${shortDate(ev.starts_at)}` : f.title;
    setF({ ...f, title, trainingId: f.category === 'training' ? id || null : null, matchId: f.category === 'match' ? id || null : null });
  }

  async function save(e?: FormEvent) {
    e?.preventDefault();
    if (problem || !detailsOk) return;
    if (linkChanged && !f.consent) {
      setStep(3);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      if (existing) {
        await updateAlbum(existing.id, f);
        await onSaved(tx('screens.GallerySection.32'));
      } else {
        await publishAlbum(teamId, f);
        await onSaved(tx('screens.GallerySection.33'));
      }
    } catch (err) {
      setError(errText(err));
    } finally {
      setBusy(false);
    }
  }

  const title = isNew ? tx('screens.GallerySection.34') : tx('screens.GallerySection.35');
  return (
    <BottomSheet open={album !== null} onClose={onClose} title={title}>
      <form className="ip-form ip-form--sheet ip-gal-form" onSubmit={save}>
        {isNew && (
          <ol className="ip-gal-steps" aria-label={tx('screens.GallerySection.36')}>
            {[tx('screens.GallerySection.37'), tx('screens.GallerySection.38'), tx('screens.GallerySection.39')].map((s, i) => (
              <li key={s} className={step === i + 1 ? 'is-on' : step > i + 1 ? 'is-done' : ''}>
                <span>{i + 1}</span>
                {s}
              </li>
            ))}
          </ol>
        )}

        {step === 1 && (
          <>
            <p>{tx('screens.GallerySection.40')}</p>
            <div className="ip-gal-providers" role="radiogroup" aria-label={tx('screens.GallerySection.37')}>
              {PROVIDERS.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  role="radio"
                  aria-checked={f.provider === p.id}
                  className={`ip-gal-provider ${f.provider === p.id ? 'is-on' : ''}`}
                  onClick={() => setF({ ...f, provider: p.id })}
                >
                  <ProviderTile provider={p.id} />
                  {p.label}
                </button>
              ))}
            </div>
            <Card className="ip-gal-howto">
              <strong>{tx('screens.GallerySection.41')}{provider.label}</strong>
              <ol>
                {provider.steps.map((s) => (
                  <li key={s}>{s}</li>
                ))}
              </ol>
              <a className="ip-btn ip-btn--secondary ip-btn--sm" href={provider.createUrl} target="_blank" rel="noopener noreferrer">
                <Icon name="external" size={16} />
                {tx('screens.GallerySection.42')}{' '}{provider.label}
              </a>
            </Card>
            <p className="ip-footnote">{tx('screens.GallerySection.43')}</p>
            <Button type="button" variant="primary" block onClick={() => setStep(2)}>
              {tx('screens.GallerySection.44')}
            </Button>
          </>
        )}

        {step === 2 && (
          <>
            <Field label={tx('screens.GallerySection.45', { v0: provider.label })}>
              <input
                id="gal-url"
                className="ip-input"
                dir="ltr"
                inputMode="url"
                autoComplete="off"
                value={f.url}
                placeholder={provider.example}
                onChange={(e) => onLink(e.target.value)}
              />
            </Field>
            {providerNote && <p className="ip-footnote">{providerNote}</p>}
            {f.url.trim() && problem && <p className="ip-error">{problem}</p>}

            <Field label={tx('screens.GallerySection.46')}>
              <input id="gal-title" className="ip-input" value={f.title} maxLength={80} onChange={(e) => setF({ ...f, title: e.target.value })} placeholder={tx('screens.GallerySection.47')} />
            </Field>

            <div className="ip-field">
              <span>{tx('screens.GallerySection.9')}</span>
              <div className="ip-chip-row">
                {(['match', 'training', 'event', 'general'] as AlbumCategory[]).map((c) => (
                  <button key={c} type="button" className={`ip-chip ${f.category === c ? 'is-on' : ''}`} onClick={() => onCategory(c)}>
                    {c === 'match' ? tx('screens.GallerySection.48') : c === 'training' ? tx('screens.GallerySection.49') : c === 'event' ? tx('screens.GallerySection.50') : tx('screens.GallerySection.51')}
                  </button>
                ))}
              </div>
            </div>

            {eventKind && (
              <Field label={eventKind === 'match' ? tx('screens.GallerySection.52') : tx('screens.GallerySection.53')}>
                <select id="gal-event" className="ip-input" value={eventValue} onChange={(e) => onEvent(e.target.value)}>
                  <option value="">{tx('screens.GallerySection.54')}</option>
                  {eventOptions.map((ev) => (
                    <option key={ev.id} value={ev.id}>
                      {ev.label} · {shortDate(ev.starts_at)}
                    </option>
                  ))}
                </select>
              </Field>
            )}
            {f.category === 'event' && (
              <Field label={tx('screens.GallerySection.55')}>
                <input id="gal-date" className="ip-input" type="date" value={f.eventDate ?? ''} onChange={(e) => setF({ ...f, eventDate: e.target.value || null })} />
              </Field>
            )}

            {existing && linkChanged && <p className="ip-footnote">{tx('screens.GallerySection.56')}</p>}
            <Err error={error} />
            <div className="ip-btn-row">
              {isNew && (
                <Button type="button" variant="ghost" onClick={() => setStep(1)}>
                  {tx('screens.GallerySection.57')}
                </Button>
              )}
              <Button type="button" variant="primary" disabled={!detailsOk || busy} onClick={() => (linkChanged ? setStep(3) : void save())}>
                {linkChanged ? tx('screens.GallerySection.58') : busy ? tx('screens.GallerySection.59') : tx('screens.GallerySection.60')}
              </Button>
            </div>
          </>
        )}

        {step === 3 && (
          <>
            <Card className="ip-gal-consent">
              <strong>{CONSENT_TITLE}</strong>
              {CONSENT_PARAGRAPHS.map((p) => (
                <p key={p}>{p}</p>
              ))}
            </Card>
            <Card className="ip-gal-warning">
              <Tag tone="warning" icon="shield">{tx('screens.GallerySection.61')}</Tag>
              <p>{PUBLIC_LINK_WARNING}</p>
            </Card>
            <label className="ip-gal-check">
              <input type="checkbox" checked={f.consent} onChange={(e) => setF({ ...f, consent: e.target.checked })} />
              <span>{CONSENT_CHECKBOX}</span>
            </label>
            <Err error={error} />
            <div className="ip-btn-row">
              <Button type="button" variant="ghost" onClick={() => setStep(2)}>
                {tx('screens.GallerySection.57')}
              </Button>
              <Button type="submit" variant="primary" disabled={!f.consent || busy || !detailsOk}>
                {busy ? tx('screens.GallerySection.62') : existing ? tx('screens.GallerySection.60') : tx('screens.GallerySection.63')}
              </Button>
            </div>
          </>
        )}
      </form>
    </BottomSheet>
  );
}

/* ------------------------------------------------------------ report */

function ReportSheet({
  target,
  onClose,
  onSent,
}: {
  target: { album: Album; reason?: ReportReason } | null;
  onClose: () => void;
  onSent: (message: string) => Promise<void>;
}) {
  const [reason, setReason] = useState<ReportReason>('minor');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (target) {
      setReason(target.reason ?? 'minor');
      setNote('');
      setError(null);
    }
  }, [target]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!target) return;
    setBusy(true);
    setError(null);
    try {
      await reportAlbum(target.album.id, reason, note);
      await onSent(
        reason === 'broken_link'
          ? tx('screens.GallerySection.64')
          : tx('screens.GallerySection.65'),
      );
    } catch (err) {
      setError(errText(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <BottomSheet open={target !== null} onClose={onClose} title={tx('screens.GallerySection.66')}>
      <form className="ip-form ip-form--sheet ip-gal-form" onSubmit={submit}>
        {target && <p className="ip-muted">{target.album.title}</p>}
        <div className="ip-gal-reasons" role="radiogroup" aria-label={tx('screens.GallerySection.67')}>
          {(Object.keys(reportReasonLabel) as ReportReason[]).map((r) => (
            <label key={r} className={`ip-gal-reason ${reason === r ? 'is-on' : ''}`}>
              <input type="radio" name="gal-reason" checked={reason === r} onChange={() => setReason(r)} />
              <span>{reportReasonLabel[r]}</span>
            </label>
          ))}
        </div>
        <Field label={tx('screens.GallerySection.68')}>
          <input id="gal-note" className="ip-input" value={note} maxLength={300} onChange={(e) => setNote(e.target.value)} placeholder={reason === 'broken_link' ? tx('screens.GallerySection.69') : ''} />
        </Field>
        <p className="ip-footnote">
          {reason === 'broken_link'
            ? tx('screens.GallerySection.70')
            : tx('screens.GallerySection.71')}
        </p>
        <Err error={error} />
        <Button type="submit" variant="primary" block disabled={busy}>
          {busy ? tx('screens.GallerySection.72') : tx('screens.GallerySection.73')}
        </Button>
      </form>
    </BottomSheet>
  );
}

/* ------------------------------------------------------------ moderation (team staff) */

function ModerateSheet({ album, onClose, onDone }: { album: Album | null; onClose: () => void; onDone: (message: string) => Promise<void> }) {
  const [reports, setReports] = useState<AlbumReport[]>([]);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!album) return;
    setReason('');
    setError(null);
    setReports([]);
    void albumReports(album.id).then(setReports).catch(() => setReports([]));
  }, [album]);

  async function run(fn: () => Promise<void>, message: string) {
    setBusy(true);
    setError(null);
    try {
      await fn();
      await onDone(message);
    } catch (err) {
      setError(errText(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <BottomSheet open={album !== null} onClose={onClose} title={tx('screens.GallerySection.74')}>
      <div className="ip-form ip-form--sheet ip-gal-form">
        {album && (
          <p className="ip-muted">
            {album.title}{' '}{tx('screens.GallerySection.75')}{' '}{album.publisher}
          </p>
        )}
        {reports.length > 0 ? (
          <Card padded={false}>
            {reports.map((r) => (
              <div key={r.id} className="ip-member">
                <span className="ip-list-row-text">
                  <span className="ip-list-row-title">{reportReasonLabel[r.reason]}</span>
                  <span className="ip-list-row-sub">
                    {r.reporter} · {shortDate(r.created_at)}
                    {r.note ? ` · ${r.note}` : ''}
                  </span>
                </span>
              </div>
            ))}
          </Card>
        ) : (
          <p className="ip-muted">{tx('screens.GallerySection.76')}</p>
        )}
        <Field label={tx('screens.GallerySection.77')}>
          <input id="gal-remove-reason" className="ip-input" value={reason} maxLength={300} onChange={(e) => setReason(e.target.value)} placeholder={tx('screens.GallerySection.78')} />
        </Field>
        <p className="ip-footnote">{tx('screens.GallerySection.79')}</p>
        <Err error={error} />
        <div className="ip-btn-row">
          <Button variant="primary" icon="close" disabled={busy || !album} onClick={() => void run(() => removeAlbum(album!.id, reason), tx('screens.GallerySection.80'))}>
            {tx('screens.GallerySection.81')}
          </Button>
          {reports.length > 0 && (
            <Button variant="ghost" disabled={busy || !album} onClick={() => void run(() => dismissAlbumReports(album!.id), tx('screens.GallerySection.82'))}>
              {tx('screens.GallerySection.83')}
            </Button>
          )}
        </div>
      </div>
    </BottomSheet>
  );
}
