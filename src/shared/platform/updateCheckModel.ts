import { releaseMatchesTarget, resolveRuntimeUpdateTarget } from './updateTarget';

const CHECK_INTERVAL_MINUTES = 60;
const STABLE_CHECK_INTERVAL_MINUTES = 24 * 60;
const FAILURE_RETRY_MINUTES = 15;
const MIN_INTERVAL_MINUTES = 30;
const MAX_INTERVAL_MINUTES = 24 * 60;
const MIN_FAILURE_RETRY_MINUTES = 5;
const MAX_FAILURE_RETRY_MINUTES = 24 * 60;
const TRUSTED_RELEASE_URL_HOST = 'github.com';
const TRUSTED_RELEASE_URL_PATH_PREFIX = '/campfirium/foliole/releases';

type CheckStatus = 'available' | 'current' | 'failed' | 'idle';
type UpdateNotesLocale = 'en' | 'zh-Hans';

interface UpdateCheckPolicy {
  failureRetryMinutes?: number;
  intervalMinutes?: number;
}

export const SYNC_GATE_PLATFORMS = ['ios', 'googlePlay', 'apk'] as const;
export type SyncGatePlatform = (typeof SYNC_GATE_PLATFORMS)[number];

/** What a mobile channel currently serves, as published in the website `downloads.json`. */
export interface MobileChannelStatus {
  status: string;
  version: string;
}
export type MobileChannels = Partial<Record<SyncGatePlatform, MobileChannelStatus>>;

function normalizeChannel(value: unknown): MobileChannelStatus | null {
  if (!value || typeof value !== 'object') return null;
  const raw = value as Record<string, unknown>;
  return typeof raw.version === 'string' && typeof raw.status === 'string'
    ? { status: raw.status, version: raw.version }
    : null;
}

/** Reads iOS and Google Play from `storeChannels` and the Android APK from `platforms.android`. */
export function normalizeMobileChannels(value: unknown): MobileChannels | null {
  if (!value || typeof value !== 'object') return null;
  const raw = value as { platforms?: Record<string, unknown>; storeChannels?: Record<string, unknown> };
  const entries = ([
    ['ios', raw.storeChannels?.ios],
    ['googlePlay', raw.storeChannels?.['android-play']],
    ['apk', raw.platforms?.android]
  ] as const).flatMap(([platform, channel]) => {
    const normalized = normalizeChannel(channel);
    return normalized ? [[platform, normalized] as const] : [];
  });
  return entries.length ? Object.fromEntries(entries) as MobileChannels : null;
}

export interface UpdateRelease {
  architectures?: string[];
  date?: string;
  platforms: string[];
  severity?: 'critical' | 'normal' | 'security';
  summary?: string;
  /** Set when installing this release stops sync with the previous mobile versions. */
  syncBreaking?: boolean;
  url: string;
  version: string;
  /** Set when the release brings features worth pointing out inside the app after updating. */
  whatsNew?: boolean;
}

export interface UpdateManifest {
  channel?: string;
  checkPolicy?: UpdateCheckPolicy;
  latest?: string;
  releases: UpdateRelease[];
  schemaVersion: number;
}

export interface UpdateReleaseNotes {
  notes: string[];
  platformNotes?: Record<string, string[]>;
  summary?: string;
}

export type UpdateReleaseNotesCatalog = Record<string, UpdateReleaseNotes>;
export type UpdateReleaseNotesByLocale = Partial<Record<UpdateNotesLocale, UpdateReleaseNotesCatalog>>;

export interface UpdateCheckState {
  cachedManifest: UpdateManifest | null;
  cachedMobileChannels?: MobileChannels | null;
  cachedReleaseNotes: UpdateReleaseNotesByLocale | null;
  dismissedVersion: string | null;
  lastCheckedAt: string | null;
  lastCheckStatus: CheckStatus;
  lastSeenVersion: string | null;
  latestReleaseUrl: string | null;
  latestVersion: string | null;
}

export const DEFAULT_UPDATE_STATE: UpdateCheckState = {
  cachedManifest: null,
  cachedMobileChannels: null,
  cachedReleaseNotes: null,
  dismissedVersion: null,
  lastCheckedAt: null,
  lastCheckStatus: 'idle',
  lastSeenVersion: null,
  latestReleaseUrl: null,
  latestVersion: null
};

function readNumber(value: unknown) {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function clampMinutes(value: number | null, fallback: number, min: number, max: number) {
  if (value === null) return fallback;
  return Math.min(max, Math.max(min, Math.round(value)));
}

function normalizePolicy(policy: Record<string, unknown>): UpdateCheckPolicy {
  const failureRetryMinutes = readNumber(policy.failureRetryMinutes);
  const intervalMinutes = readNumber(policy.intervalMinutes);
  return {
    ...(failureRetryMinutes === null ? {} : { failureRetryMinutes }),
    ...(intervalMinutes === null ? {} : { intervalMinutes })
  };
}

function normalizeTrustedReleaseUrl(value: string) {
  try {
    const url = new URL(value);
    const isTrustedPath = url.pathname === TRUSTED_RELEASE_URL_PATH_PREFIX
      || url.pathname.startsWith(`${TRUSTED_RELEASE_URL_PATH_PREFIX}/`);
    return url.protocol === 'https:' && url.hostname === TRUSTED_RELEASE_URL_HOST && isTrustedPath ? url.toString() : null;
  } catch {
    return null;
  }
}

function normalizeRelease(value: unknown): UpdateRelease | null {
  if (!value || typeof value !== 'object') return null;
  const raw = value as Record<string, unknown>;
  if (typeof raw.version !== 'string' || typeof raw.url !== 'string' || !Array.isArray(raw.platforms)) return null;
  const releaseUrl = normalizeTrustedReleaseUrl(raw.url);
  if (!releaseUrl) return null;
  const platforms = raw.platforms.filter((platform): platform is string => typeof platform === 'string');
  const architectures = Array.isArray(raw.architectures)
    ? raw.architectures.filter((architecture): architecture is string => typeof architecture === 'string')
    : [];
  if (!platforms.length) return null;
  return {
    ...(architectures.length ? { architectures } : {}),
    ...(typeof raw.date === 'string' ? { date: raw.date } : {}),
    platforms,
    ...(raw.severity === 'critical' || raw.severity === 'normal' || raw.severity === 'security' ? { severity: raw.severity } : {}),
    ...(typeof raw.summary === 'string' ? { summary: raw.summary } : {}),
    ...(raw.syncBreaking === true ? { syncBreaking: true } : {}),
    url: releaseUrl,
    version: raw.version,
    ...(raw.whatsNew === true ? { whatsNew: true } : {})
  };
}

function normalizeReleaseNotes(value: unknown): UpdateReleaseNotes | null {
  if (!value || typeof value !== 'object') return null;
  const raw = value as Record<string, unknown>;
  const notes = Array.isArray(raw.notes) ? raw.notes.filter((item): item is string => typeof item === 'string') : [];
  const platformNotes = raw.platformNotes && typeof raw.platformNotes === 'object' && !Array.isArray(raw.platformNotes)
    ? Object.fromEntries(Object.entries(raw.platformNotes as Record<string, unknown>)
      .map(([platform, entries]): [string, string[]] => [platform, Array.isArray(entries)
        ? entries.filter((item): item is string => typeof item === 'string') : []])
      .filter((entry) => entry[1].length > 0))
    : {};
  if (!notes.length && !Object.keys(platformNotes).length && typeof raw.summary !== 'string') return null;
  return {
    notes,
    ...(Object.keys(platformNotes).length ? { platformNotes } : {}),
    ...(typeof raw.summary === 'string' ? { summary: raw.summary } : {})
  };
}

export function normalizeReleaseNotesCatalog(value: unknown): UpdateReleaseNotesCatalog | null {
  if (!value || typeof value !== 'object') return null;
  const entries = Object.entries(value as Record<string, unknown>)
    .map(([version, notes]) => [version, normalizeReleaseNotes(notes)] as const)
    .filter((entry): entry is readonly [string, UpdateReleaseNotes] => Boolean(entry[1]));
  if (!entries.length) return null;
  return Object.fromEntries(entries);
}

function normalizeReleaseNotesByLocale(value: unknown): UpdateReleaseNotesByLocale | null {
  if (!value || typeof value !== 'object') return null;
  const raw = value as Record<string, unknown>;
  const en = normalizeReleaseNotesCatalog(raw.en);
  const zhHans = normalizeReleaseNotesCatalog(raw['zh-Hans']);
  if (!en && !zhHans) return null;
  return {
    ...(en ? { en } : {}),
    ...(zhHans ? { 'zh-Hans': zhHans } : {})
  };
}

export function normalizeUpdateManifest(value: unknown): UpdateManifest | null {
  if (!value || typeof value !== 'object') return null;
  const raw = value as Record<string, unknown>;
  const releases = Array.isArray(raw.releases) ? raw.releases.map(normalizeRelease).filter((item): item is UpdateRelease => Boolean(item)) : [];
  if (raw.schemaVersion !== 1 || !releases.length) return null;
  const policy = raw.checkPolicy && typeof raw.checkPolicy === 'object' ? raw.checkPolicy as Record<string, unknown> : null;
  return {
    ...(typeof raw.channel === 'string' ? { channel: raw.channel } : {}),
    ...(policy ? { checkPolicy: normalizePolicy(policy) } : {}),
    ...(typeof raw.latest === 'string' ? { latest: raw.latest } : {}),
    releases,
    schemaVersion: 1
  };
}

function normalizeStoredMobileChannels(value: unknown): MobileChannels | null {
  if (!value || typeof value !== 'object') return null;
  const raw = value as Record<string, unknown>;
  const entries = SYNC_GATE_PLATFORMS.flatMap((platform) => {
    const channel = normalizeChannel(raw[platform]);
    return channel ? [[platform, channel] as const] : [];
  });
  return entries.length ? Object.fromEntries(entries) as MobileChannels : null;
}

export function normalizeUpdateState(value: unknown): UpdateCheckState {
  if (!value || typeof value !== 'object') return DEFAULT_UPDATE_STATE;
  const raw = value as Record<string, unknown>;
  return {
    cachedManifest: normalizeUpdateManifest(raw.cachedManifest),
    cachedMobileChannels: normalizeStoredMobileChannels(raw.cachedMobileChannels),
    cachedReleaseNotes: normalizeReleaseNotesByLocale(raw.cachedReleaseNotes),
    dismissedVersion: typeof raw.dismissedVersion === 'string' ? raw.dismissedVersion : null,
    lastCheckedAt: typeof raw.lastCheckedAt === 'string' ? raw.lastCheckedAt : null,
    lastCheckStatus:
      raw.lastCheckStatus === 'available' || raw.lastCheckStatus === 'current' || raw.lastCheckStatus === 'failed'
        ? raw.lastCheckStatus
        : 'idle',
    lastSeenVersion: typeof raw.lastSeenVersion === 'string' ? raw.lastSeenVersion : null,
    latestReleaseUrl: typeof raw.latestReleaseUrl === 'string' ? normalizeTrustedReleaseUrl(raw.latestReleaseUrl) : null,
    latestVersion: typeof raw.latestVersion === 'string' ? raw.latestVersion : null
  };
}

function parseVersion(value: string) {
  return value.replace(/^v/u, '').split(/[.-]/u).map((part) => Number.parseInt(part, 10) || 0);
}

export function compareVersionStrings(left: string, right: string) {
  const leftParts = parseVersion(left);
  const rightParts = parseVersion(right);
  const count = Math.max(leftParts.length, rightParts.length, 3);
  for (let index = 0; index < count; index += 1) {
    const diff = (leftParts[index] ?? 0) - (rightParts[index] ?? 0);
    if (diff !== 0) return diff;
  }
  return 0;
}

export function selectLatestPlatformRelease(manifest: UpdateManifest, currentVersion: string,
  target = resolveRuntimeUpdateTarget()) {
  return manifest.releases
    .filter((release) => releaseMatchesTarget(release, target) && compareVersionStrings(release.version, currentVersion) > 0)
    .sort((left, right) => compareVersionStrings(right.version, left.version))[0] ?? null;
}

function resolvePolicy(manifest: UpdateManifest | null, failed: boolean) {
  const defaultInterval = manifest?.channel === 'stable' ? STABLE_CHECK_INTERVAL_MINUTES : CHECK_INTERVAL_MINUTES;
  const intervalMinutes = clampMinutes(readNumber(manifest?.checkPolicy?.intervalMinutes), defaultInterval, MIN_INTERVAL_MINUTES, MAX_INTERVAL_MINUTES);
  const failureRetryMinutes = clampMinutes(readNumber(manifest?.checkPolicy?.failureRetryMinutes), FAILURE_RETRY_MINUTES, MIN_FAILURE_RETRY_MINUTES, MAX_FAILURE_RETRY_MINUTES);
  return failed ? failureRetryMinutes : intervalMinutes;
}

export function shouldRunUpdateCheck(state: UpdateCheckState, now: number, force: boolean) {
  if (force || !state.lastCheckedAt) return true;
  const lastCheckedAt = Date.parse(state.lastCheckedAt);
  if (!Number.isFinite(lastCheckedAt)) return true;
  const intervalMinutes = resolvePolicy(state.cachedManifest, state.lastCheckStatus === 'failed');
  return now - lastCheckedAt >= intervalMinutes * 60 * 1000;
}

export function getUpdateCheckDelayMs(state: UpdateCheckState, now: number) {
  if (!state.lastCheckedAt) return 0;
  const lastCheckedAt = Date.parse(state.lastCheckedAt);
  if (!Number.isFinite(lastCheckedAt)) return 0;
  const intervalMinutes = resolvePolicy(state.cachedManifest, state.lastCheckStatus === 'failed');
  return Math.max(0, lastCheckedAt + intervalMinutes * 60 * 1000 - now);
}
