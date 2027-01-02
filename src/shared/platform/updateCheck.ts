import { APP_SETTINGS_STORAGE_KEYS } from '../config/appSettings';
import { showAppRuntimeNotice } from '../ui/AppRuntimeNotice';

import { loadAppVersion } from './appVersion';
import { checkDesktopUpdate, readDesktopUpdateState } from './desktopUpdate';
import { openFolioleReleaseLink } from './releaseLinks';
import { selectInstalledReleaseNoteSections, selectPlatformReleaseNoteSections } from './runtime/updateReleaseNotes';
import { selectUnseenWhatsNewReleases } from './runtime/whatsNew';
import { openExternalUrl } from './runtimeExternalNavigation';
import { getWhitelistedLocalStorageItem, setWhitelistedLocalStorageItem } from './storage';
import {
  compareVersionStrings as compareVersions,
  DEFAULT_UPDATE_STATE,
  getUpdateCheckDelayMs,
  normalizeMobileChannels,
  normalizeReleaseNotesCatalog,
  normalizeUpdateManifest,
  normalizeUpdateState,
  selectLatestPlatformRelease,
  shouldRunUpdateCheck,
  type UpdateCheckState,
  type UpdateManifest,
  type UpdateReleaseNotesByLocale,
  type UpdateRelease
} from './updateCheckModel';

export {
  compareVersionStrings,
  normalizeReleaseNotesCatalog,
  normalizeUpdateManifest,
  selectLatestPlatformRelease
} from './updateCheckModel';
export { groupReleaseNotes, selectInstalledReleaseNoteSections, selectPlatformReleaseNoteSections, selectSkippedPlatformReleases } from './runtime/updateReleaseNotes';
export type { UpdateCheckState, UpdateRelease, UpdateReleaseNotes } from './updateCheckModel';

const DEFAULT_MANIFEST_URL = 'https://campfirium.github.io/foliole/releases/update-manifest.json';
const UPDATE_NOTES_LOCALES = ['en', 'zh-Hans'] as const;

export interface UpdateCheckResult {
  latestRelease: UpdateRelease | null;
  state: UpdateCheckState;
  status: 'available' | 'current' | 'failed' | 'skipped';
}

const updateCheckStateSubscribers = new Set<() => void>();

function getManifestUrl() {
  const configured = import.meta.env.VITE_FOLIOLE_UPDATE_MANIFEST_URL as string | undefined;
  return configured?.trim() || DEFAULT_MANIFEST_URL;
}

/** `downloads.json` sits next to the manifest and carries the 30-minute store channel status. */
async function fetchMobileChannels(manifestUrl: string) {
  try {
    const response = await fetch(new URL('downloads.json', manifestUrl).toString(), { cache: 'no-store' });
    return response.ok ? normalizeMobileChannels(await response.json()) : null;
  } catch {
    return null;
  }
}

function getNotesUrl(manifestUrl: string, locale: (typeof UPDATE_NOTES_LOCALES)[number]) {
  return new URL(`notes/${locale}.json`, manifestUrl).toString();
}

async function fetchReleaseNotes(manifestUrl: string): Promise<UpdateReleaseNotesByLocale | null> {
  const entries = await Promise.all(UPDATE_NOTES_LOCALES.map(async (locale) => {
    try {
      const response = await fetch(getNotesUrl(manifestUrl, locale), { cache: 'no-store' });
      if (!response.ok) return null;
      const catalog = normalizeReleaseNotesCatalog(await response.json());
      return catalog ? [locale, catalog] as const : null;
    } catch {
      return null;
    }
  }));
  const releaseNotes = Object.fromEntries(entries.filter((entry): entry is NonNullable<typeof entry> => Boolean(entry)));
  return Object.keys(releaseNotes).length ? releaseNotes : null;
}


export function readUpdateCheckState(): UpdateCheckState {
  try {
    return normalizeUpdateState(JSON.parse(getWhitelistedLocalStorageItem(APP_SETTINGS_STORAGE_KEYS.updateCheckState) ?? 'null'));
  } catch {
    return DEFAULT_UPDATE_STATE;
  }
}

function writeUpdateCheckState(state: UpdateCheckState) {
  setWhitelistedLocalStorageItem(APP_SETTINGS_STORAGE_KEYS.updateCheckState, JSON.stringify(state));
  updateCheckStateSubscribers.forEach((subscriber) => subscriber());
}

export function subscribeUpdateCheckState(subscriber: () => void) {
  updateCheckStateSubscribers.add(subscriber);
  return () => {
    updateCheckStateSubscribers.delete(subscriber);
  };
}

export function getNextUpdateCheckDelayMs(now = Date.now()) {
  return getUpdateCheckDelayMs(readUpdateCheckState(), now);
}

function showUpdateCheckNotice(result: UpdateCheckResult, manual: boolean) {
  if (result.status === 'available' && result.latestRelease) {
    showAppRuntimeNotice(`Foliole ${result.latestRelease.version} is available.`, 'success');
    return;
  }
  if (!manual) return;
  if (result.status === 'current') {
    showAppRuntimeNotice('Foliole is up to date.', 'success');
    return;
  }
}

async function reconcileCachedInstalledRelease(state: UpdateCheckState): Promise<UpdateCheckResult | null> {
  if (state.lastCheckStatus !== 'available' || !state.latestVersion) return null;
  const currentVersion = await loadAppVersion();
  if (compareVersions(currentVersion, state.latestVersion) < 0) {
    if (readDesktopUpdateState().phase === 'idle') await checkDesktopUpdate(state.latestVersion);
    return null;
  }
  const nextState = {
    ...state,
    lastCheckStatus: 'current' as const,
    latestReleaseUrl: null,
    latestVersion: null
  };
  writeUpdateCheckState(nextState);
  await checkDesktopUpdate(currentVersion);
  return { latestRelease: null, state: nextState, status: 'current' };
}

export async function checkForFolioleUpdates(options: { force?: boolean; notify?: boolean } = {}): Promise<UpdateCheckResult> {
  const state = readUpdateCheckState();
  const now = Date.now();
  if (!shouldRunUpdateCheck(state, now, Boolean(options.force))) {
    const reconciled = await reconcileCachedInstalledRelease(state);
    if (reconciled) return reconciled;
    return { latestRelease: null, state, status: 'skipped' };
  }

  try {
    const manifestUrl = getManifestUrl();
    const [currentVersion, response] = await Promise.all([
      loadAppVersion(),
      fetch(manifestUrl, { cache: 'no-store' })
    ]);
    if (!response.ok) throw new Error(`update manifest request failed: ${response.status}`);
    const manifest = normalizeUpdateManifest(await response.json());
    if (!manifest) throw new Error('update manifest payload invalid');
    const latestRelease = selectLatestPlatformRelease(manifest, currentVersion);
    const cachedReleaseNotes = latestRelease ? await fetchReleaseNotes(manifestUrl) : state.cachedReleaseNotes;
    const nextState: UpdateCheckState = {
      cachedMobileChannels: (await fetchMobileChannels(manifestUrl)) ?? state.cachedMobileChannels ?? null,
      cachedReleaseNotes,
      cachedManifest: manifest,
      dismissedVersion: state.dismissedVersion,
      lastCheckedAt: new Date(now).toISOString(),
      lastCheckStatus: latestRelease ? 'available' : 'current',
      lastSeenVersion: latestRelease ? latestRelease.version : state.lastSeenVersion,
      latestReleaseUrl: latestRelease?.url ?? null,
      latestVersion: latestRelease?.version ?? null
    };
    writeUpdateCheckState(nextState);
    if (latestRelease) {
      await checkDesktopUpdate(latestRelease.version);
    } else {
      await checkDesktopUpdate(currentVersion);
    }
    const result: UpdateCheckResult = {
      latestRelease,
      state: nextState,
      status: latestRelease ? 'available' : 'current'
    };
    if (options.notify && (options.force || latestRelease?.version !== state.lastSeenVersion)) {
      showUpdateCheckNotice(result, Boolean(options.force));
    }
    return result;
  } catch {
    const nextState = {
      ...state,
      lastCheckedAt: new Date(now).toISOString(),
      lastCheckStatus: 'failed' as const
    };
    writeUpdateCheckState(nextState);
    const result: UpdateCheckResult = { latestRelease: null, state: nextState, status: 'failed' };
    if (options.notify) showUpdateCheckNotice(result, Boolean(options.force));
    return result;
  }
}

/** Release notes are fetched only with an available update, so a fresh install has none for its own version yet. */
export async function loadInstalledReleaseNotes(currentVersion: string) {
  const hasNotes = ({ cachedManifest, cachedReleaseNotes }: UpdateCheckState) =>
    selectInstalledReleaseNoteSections(cachedManifest, cachedReleaseNotes?.en, currentVersion).length > 0;
  if (hasNotes(readUpdateCheckState())) return true;
  await refreshCachedReleaseNotes();
  return hasNotes(readUpdateCheckState());
}

/** Everything between the last reviewed version and the running one, fetched when a marked release is missing. */
export async function loadReleaseNotesSince(reviewedVersion: string, currentVersion: string) {
  const { cachedManifest, cachedReleaseNotes } = readUpdateCheckState();
  const complete = selectUnseenWhatsNewReleases(cachedManifest, reviewedVersion, currentVersion)
    .every(({ version }) => cachedReleaseNotes?.en?.[version]);
  if (!complete) await refreshCachedReleaseNotes();
  const state = readUpdateCheckState();
  return selectPlatformReleaseNoteSections(
    state.cachedManifest, state.cachedReleaseNotes?.en, reviewedVersion, currentVersion
  ).length > 0;
}

async function refreshCachedReleaseNotes() {
  const [, releaseNotes] = await Promise.all([refreshCachedUpdateManifest(), fetchReleaseNotes(getManifestUrl())]);
  if (releaseNotes) writeUpdateCheckState({ ...readUpdateCheckState(), cachedReleaseNotes: releaseNotes });
}

/** Re-reads the manifest and mobile channel status only for the sync gate; never touches the download state. */
export async function refreshCachedUpdateManifest() {
  const manifestUrl = getManifestUrl();
  let manifest: UpdateManifest | null = null;
  try {
    const response = await fetch(manifestUrl, { cache: 'no-store' });
    if (response.ok) manifest = normalizeUpdateManifest(await response.json());
  } catch {
    // Keep the previous manifest; the next scheduled check retries.
  }
  const channels = await fetchMobileChannels(manifestUrl);
  const state = readUpdateCheckState();
  writeUpdateCheckState({
    ...state,
    cachedManifest: manifest ?? state.cachedManifest,
    cachedMobileChannels: channels ?? state.cachedMobileChannels ?? null
  });
}

export function openFolioleLatestRelease() {
  const state = readUpdateCheckState();
  return state.latestReleaseUrl ? openExternalUrl(state.latestReleaseUrl) : openFolioleReleaseLink('releases');
}
