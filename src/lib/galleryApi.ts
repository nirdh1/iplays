/**
 * Team gallery: link-only albums. iplays never stores or downloads photos or
 * videos: a parent shares an album from their own cloud and we keep the link.
 * Server side: supabase/migrations/20261103400000_team_gallery.sql
 *
 * Built so a future "connect your Google Drive" step can create the album
 * folder for the parent (CloudProvider.autoCreate); today every provider is
 * manual (create the album yourself, paste the link) and no cloud account
 * permission is ever requested.
 */
import { supabase } from './supabase';
import { isMissing } from './coachApi';
import { intlLocale } from '../i18n/format';
import { tx } from '../i18n';

function db() {
  if (!supabase) throw new Error('backend not configured');
  return supabase;
}

export type ProviderId = 'google_photos' | 'google_drive' | 'icloud' | 'onedrive' | 'dropbox';
export type AlbumCategory = 'match' | 'training' | 'event' | 'general';

export interface CloudProvider {
  id: ProviderId;
  label: string;
  /** host names a share link may use (exact, or a suffix starting with '.') */
  hosts: string[];
  /** where the parent creates the album */
  createUrl: string;
  /** step-by-step: create, share with view + download, copy the link */
  steps: string[];
  example: string;
  /** Future: albums created automatically after connecting the account. Not built. */
  autoCreate: false;
}

export const PROVIDERS: CloudProvider[] = [
  {
    id: 'google_photos',
    label: 'Google Photos',
    hosts: ['photos.google.com', 'photos.app.goo.gl'],
    createUrl: 'https://photos.google.com/albums',
    steps: [
      tx('lib.galleryApi.0'),
      tx('lib.galleryApi.1'),
      tx('lib.galleryApi.2'),
      tx('lib.galleryApi.3'),
      tx('lib.galleryApi.4'),
    ],
    example: 'https://photos.app.goo.gl/…',
    autoCreate: false,
  },
  {
    id: 'google_drive',
    label: 'Google Drive',
    hosts: ['drive.google.com'],
    createUrl: 'https://drive.google.com/drive/my-drive',
    steps: [
      tx('lib.galleryApi.5'),
      tx('lib.galleryApi.6'),
      tx('lib.galleryApi.7'),
      tx('lib.galleryApi.8'),
      tx('lib.galleryApi.9'),
    ],
    example: 'https://drive.google.com/drive/folders/…',
    autoCreate: false,
  },
  {
    id: 'icloud',
    label: 'iCloud Photos',
    hosts: ['www.icloud.com', 'icloud.com', 'share.icloud.com'],
    createUrl: 'https://www.icloud.com/photos/',
    steps: [
      tx('lib.galleryApi.10'),
      tx('lib.galleryApi.11'),
      tx('lib.galleryApi.12'),
      tx('lib.galleryApi.13'),
      tx('lib.galleryApi.14'),
    ],
    example: 'https://www.icloud.com/sharedalbum/#…',
    autoCreate: false,
  },
  {
    id: 'onedrive',
    label: 'OneDrive',
    hosts: ['1drv.ms', 'onedrive.live.com', '.sharepoint.com'],
    createUrl: 'https://onedrive.live.com/',
    steps: [
      tx('lib.galleryApi.15'),
      tx('lib.galleryApi.16'),
      tx('lib.galleryApi.4'),
    ],
    example: 'https://1drv.ms/f/…',
    autoCreate: false,
  },
  {
    id: 'dropbox',
    label: 'Dropbox',
    hosts: ['www.dropbox.com', 'dropbox.com'],
    createUrl: 'https://www.dropbox.com/home',
    steps: [
      tx('lib.galleryApi.17'),
      tx('lib.galleryApi.18'),
      tx('lib.galleryApi.4'),
    ],
    example: 'https://www.dropbox.com/scl/fo/…',
    autoCreate: false,
  },
];

export const providerOf = (id: string) => PROVIDERS.find((p) => p.id === id);
export const providerLabel = (id: string) => providerOf(id)?.label ?? tx('lib.galleryApi.19');

export const categoryLabel: Record<AlbumCategory, string> = {
  match: tx('lib.galleryApi.20'),
  training: tx('lib.galleryApi.21'),
  event: tx('lib.galleryApi.22'),
  general: tx('lib.galleryApi.23'),
};

/* ------------------------------------------------------------- links */

/** The same rule as gallery_link_ok() on the server. */
export function linkHost(raw: string): string | null {
  const url = raw.trim();
  if (url.length > 600) return null;
  if (!/^https:\/\/[a-z0-9.-]+(?:[/?#][^\s<>"'\\`{}|^\u0000-\u001f\u007f]*)?$/i.test(url)) return null;
  return url.slice(8).split(/[/?#]/)[0].toLowerCase();
}

const hostMatches = (host: string, hosts: string[]) =>
  hosts.some((h) => (h.startsWith('.') ? host.endsWith(h) && /^[a-z0-9-]+$/.test(host.slice(0, -h.length)) : host === h));

/** The cloud service a pasted link belongs to, or null. */
export function detectProvider(raw: string): ProviderId | null {
  const host = linkHost(raw);
  if (!host) return null;
  return PROVIDERS.find((p) => hostMatches(host, p.hosts))?.id ?? null;
}

export function isSafeLink(provider: string, raw: string): boolean {
  const host = linkHost(raw);
  const p = providerOf(provider);
  return !!host && !!p && hostMatches(host, p.hosts);
}

/** Hebrew error for a pasted link, or null when it is fine for the chosen provider. */
export function linkProblem(provider: ProviderId | null, raw: string): string | null {
  const url = raw.trim();
  if (!url) return tx('lib.galleryApi.24');
  if (!/^https:\/\//i.test(url)) return tx('lib.galleryApi.25');
  const detected = detectProvider(url);
  if (!detected) return tx('lib.galleryApi.26');
  if (provider && detected !== provider) return tx('lib.galleryApi.27', { v0: providerLabel(detected), v1: providerLabel(provider) });
  return null;
}

/* ------------------------------------------------------------- consent */

/** Bump when the consent text changes; saved with every album. */
export const CONSENT_VERSION = 'v1-2026-11';
export const CONSENT_TITLE = tx('lib.galleryApi.28');
export const CONSENT_PARAGRAPHS = [
  tx('lib.galleryApi.29'),
  tx('lib.galleryApi.30'),
  tx('lib.galleryApi.31'),
  tx('lib.galleryApi.32'),
  tx('lib.galleryApi.33'),
];
export const PUBLIC_LINK_WARNING =
  tx('lib.galleryApi.34');
export const CONSENT_CHECKBOX =
  tx('lib.galleryApi.35');

/* ------------------------------------------------------------- data */

export interface Album {
  id: string;
  team_id: string;
  title: string;
  category: AlbumCategory;
  provider: ProviderId;
  url: string;
  training_id: string | null;
  match_id: string | null;
  event_date: string | null;
  event_label: string | null;
  event_at: string | null;
  created_by: string;
  publisher: string;
  created_at: string;
  updated_at: string;
  removed_at: string | null;
  removed_reason: string | null;
  is_mine: boolean;
  open_reports: number;
  my_report: ReportReason | null;
}

export interface AlbumInput {
  title: string;
  provider: ProviderId;
  url: string;
  category: AlbumCategory;
  trainingId: string | null;
  matchId: string | null;
  eventDate: string | null;
  consent: boolean;
}

/** null = the gallery migration is not installed yet. */
export async function teamGallery(teamId: string): Promise<Album[] | null> {
  const { data, error } = await db().rpc('team_gallery', { p_team: teamId });
  if (error) {
    if (isMissing(error)) return null;
    throw error;
  }
  return (data ?? []) as Album[];
}

const params = (a: AlbumInput) => ({
  p_title: a.title.trim(),
  p_provider: a.provider,
  p_url: a.url.trim(),
  p_category: a.category,
  p_training: a.trainingId,
  p_match: a.matchId,
  p_event_date: a.category === 'event' ? a.eventDate || null : null,
  p_consent: a.consent,
  p_consent_version: CONSENT_VERSION,
});

export async function publishAlbum(teamId: string, a: AlbumInput): Promise<string> {
  const { data, error } = await db().rpc('publish_album', { p_team: teamId, ...params(a) });
  if (error) throw error;
  return data as string;
}

export async function updateAlbum(albumId: string, a: AlbumInput): Promise<void> {
  const { error } = await db().rpc('update_album', { p_album: albumId, ...params(a) });
  if (error) throw error;
}

/** Publisher: deletes the album from iplays. Staff: takes it off the gallery. Cloud files are never touched. */
export async function removeAlbum(albumId: string, reason?: string): Promise<void> {
  const { error } = await db().rpc('remove_album', { p_album: albumId, p_reason: reason?.trim() || null });
  if (error) throw error;
}

export async function restoreAlbum(albumId: string): Promise<void> {
  const { error } = await db().rpc('restore_album', { p_album: albumId });
  if (error) throw error;
}

export type ReportReason = 'privacy' | 'minor' | 'inappropriate' | 'broken_link' | 'other';
export const reportReasonLabel: Record<ReportReason, string> = {
  minor: tx('lib.galleryApi.36'),
  privacy: tx('lib.galleryApi.37'),
  inappropriate: tx('lib.galleryApi.38'),
  broken_link: tx('lib.galleryApi.39'),
  other: tx('lib.galleryApi.40'),
};

export async function reportAlbum(albumId: string, reason: ReportReason, note: string): Promise<void> {
  const { error } = await db().rpc('report_album', { p_album: albumId, p_reason: reason, p_note: note.trim() });
  if (error) throw error;
}

export interface AlbumReport {
  id: string;
  reason: ReportReason;
  note: string;
  reporter: string;
  created_at: string;
}

export async function albumReports(albumId: string): Promise<AlbumReport[]> {
  const { data, error } = await db().rpc('album_reports', { p_album: albumId });
  if (error) throw error;
  return (data ?? []) as AlbumReport[];
}

export async function dismissAlbumReports(albumId: string): Promise<void> {
  const { error } = await db().rpc('resolve_album_reports', { p_album: albumId });
  if (error) throw error;
}

/* ------------------------------------------------------------- events */

export interface GalleryEvent {
  kind: 'training' | 'match';
  id: string;
  starts_at: string;
  label: string;
}

/** Recent and near trainings / games of the team to link an album to (RLS decides what I see). */
export async function linkableEvents(teamId: string): Promise<GalleryEvent[]> {
  const from = new Date(Date.now() - 180 * 86400_000).toISOString();
  const to = new Date(Date.now() + 14 * 86400_000).toISOString();
  const trainingsQ = (cols: string) =>
    db().from('training_sessions').select(cols).eq('team_id', teamId).gte('starts_at', from).lte('starts_at', to).order('starts_at', { ascending: false }).limit(80);
  let tr = await trainingsQ('id, starts_at, title, canceled, audience');
  if (tr.error && isMissing(tr.error)) tr = await trainingsQ('id, starts_at, title, canceled');
  const ma = await db()
    .from('team_matches')
    .select('id, starts_at, opponent, status')
    .eq('team_id', teamId)
    .gte('starts_at', from)
    .lte('starts_at', to)
    .order('starts_at', { ascending: false })
    .limit(60);
  type T = { id: string; starts_at: string; title: string; canceled: boolean; audience?: string };
  type M = { id: string; starts_at: string; opponent: string; status: string };
  const trainings = ((tr.data ?? []) as unknown as T[])
    .filter((t) => !t.canceled && (t.audience ?? 'team') === 'team')
    .map((t): GalleryEvent => ({ kind: 'training', id: t.id, starts_at: t.starts_at, label: t.title || tx('lib.galleryApi.41') }));
  const matches = ((ma.data ?? []) as unknown as M[])
    .filter((m) => m.status !== 'canceled')
    .map((m): GalleryEvent => ({ kind: 'match', id: m.id, starts_at: m.starts_at, label: tx('lib.galleryApi.42', { v0: m.opponent }) }));
  return [...trainings, ...matches].sort((a, b) => b.starts_at.localeCompare(a.starts_at));
}

export const shortDate = (iso: string) => new Date(iso).toLocaleDateString(intlLocale(), { day: 'numeric', month: 'numeric', year: '2-digit' });

export function galleryError(e: unknown): string | null {
  const msg = (e as { message?: string })?.message ?? '';
  if (isMissing(e)) return tx('lib.galleryApi.43');
  if (msg.includes('consent required')) return tx('lib.galleryApi.44');
  if (msg.includes('bad link') || msg.includes('team_albums_link_ok')) return tx('lib.galleryApi.45');
  if (msg.includes('event not in this team')) return tx('lib.galleryApi.46');
  if (msg.includes('already reported')) return tx('lib.galleryApi.47');
  if (msg.includes('team_albums_title_check')) return tx('lib.galleryApi.48');
  if (msg.includes('not allowed')) return tx('lib.galleryApi.49');
  return null;
}
