import {
  assertFeedBufferUrl,
  emptyFeedBufferState,
  FEED_BUFFER_SETTINGS_KEY,
  FEED_BUFFER_STATE_KEY,
  type FeedBufferSettings,
  isFeedBufferStalled,
  normalizeFeedBufferSettings,
  normalizeFeedBufferState
} from '../../lib/core/feed/feedBufferRules.js';
import type { FeedBufferSaveResult, FeedBufferSettingsInput, FeedBufferSettingsView } from '../../lib/platform/nativeFeedContract.js';
import { openDatabaseConnection, runWithDatabaseConnectionOwner } from '../database/connection.js';
import { loadJsonSetting, saveJsonSetting, writeJsonSetting } from '../database/settingsStore.js';
import { deletePublishDeviceSecret, hasPublishDeviceSecret, readPublishDeviceSecret, writePublishDeviceSecret } from '../security/publishDeviceSecretStore.js';

import { type FeedBufferDeps, FeedBufferError, readFeedBufferStatus } from './feedBufferSync.js';
import type { FeedFetcherDeps } from './feedFetcher.js';
import type { FeedFetch } from './feedHttp.js';

const TOKEN_FILE = 'feed-buffer-token.bin';
const TOKEN_LABEL = 'the Cloud Fetching access token';
const MIN_TOKEN_LENGTH = 16;

function loadSettings(): FeedBufferSettings {
  return normalizeFeedBufferSettings(loadJsonSetting(FEED_BUFFER_SETTINGS_KEY));
}

/** What the management page shows; the token itself never leaves the main process. */
export function loadFeedBufferSettingsView(now = Date.now()): FeedBufferSettingsView {
  const settings = loadSettings();
  const state = normalizeFeedBufferState(loadJsonSetting(FEED_BUFFER_STATE_KEY), settings.url);
  return {
    backlog: state.backlog,
    cloudFailingSourceIds: state.cloudFailingSourceIds,
    enabled: settings.enabled,
    hasToken: hasPublishDeviceSecret(TOKEN_FILE),
    lastError: state.lastError,
    lastErrorKind: state.lastErrorKind,
    lastReceived: state.lastReceived,
    lastRunAt: state.lastRunAt,
    lastSyncAt: state.lastSyncAt,
    ...(settings.managed ? { managed: true } : {}),
    stalled: settings.enabled && isFeedBufferStalled(state.lastRunAt, now),
    storageFull: state.storageFull,
    url: settings.url
  };
}

/**
 * Saves the address, switch and (when given) a new token. Turning it on needs
 * a valid address and a token, and the buffer must answer with them first:
 * when it does not, nothing is saved and the failure says why.
 */
export async function saveFeedBufferSettings(input: FeedBufferSettingsInput, fetch: FeedFetch): Promise<FeedBufferSaveResult> {
  const settings = normalizeFeedBufferSettings(input);
  const token = input.token?.trim() || null;
  const previous = loadSettings();
  if (previous.managed && settings.url === previous.url && !token) settings.managed = true;
  if (token !== null && token.length < MIN_TOKEN_LENGTH) throw new Error(`The token must be at least ${MIN_TOKEN_LENGTH} characters.`);
  if (settings.enabled) {
    assertFeedBufferUrl(settings.url);
    const checkToken = token ?? readPublishDeviceSecret(TOKEN_FILE, TOKEN_LABEL);
    if (!checkToken) throw new Error('Enter the access token you set on the Cloud Fetching Worker.');
    try {
      const status = await readFeedBufferStatus({ fetch }, { token: checkToken, url: settings.url });
      const state = normalizeFeedBufferState(loadJsonSetting(FEED_BUFFER_STATE_KEY), settings.url);
      saveJsonSetting(FEED_BUFFER_STATE_KEY, { ...state, ...status, lastError: null, lastErrorKind: null });
    } catch (error) {
      if (!(error instanceof FeedBufferError)) throw error;
      return { failure: { kind: error.kind, message: error.message }, view: loadFeedBufferSettingsView() };
    }
  }
  if (token !== null) writePublishDeviceSecret(TOKEN_FILE, TOKEN_LABEL, token);
  saveJsonSetting(FEED_BUFFER_SETTINGS_KEY, settings);
  return { failure: null, view: loadFeedBufferSettingsView() };
}

export function readFeedBufferCloudSetup() {
  return { settings: loadSettings(), token: readPublishDeviceSecret(TOKEN_FILE, TOKEN_LABEL) };
}

/** Keeps the prior connection usable if saving the new SQLite settings fails. */
export function saveFeedBufferCloudSetup(connection: { url: string; token: string } | null) {
  const previous = readFeedBufferCloudSetup();
  const settings: FeedBufferSettings = connection
    ? { enabled: true, managed: true, url: connection.url }
    : { enabled: false, url: '' };
  const rawState = loadJsonSetting(FEED_BUFFER_STATE_KEY);
  const sameService = connection && previous.settings.url === connection.url && previous.token === connection.token;
  const state = sameService ? normalizeFeedBufferState(rawState, settings.url) : emptyFeedBufferState(settings.url);
  const tokenChanged = previous.token !== (connection?.token ?? '');
  let secretChanged = false;
  try {
    openDatabaseConnection().driver.transaction((driver) => {
      writeJsonSetting(driver, FEED_BUFFER_SETTINGS_KEY, settings);
      writeJsonSetting(driver, FEED_BUFFER_STATE_KEY, state);
      if (tokenChanged && connection) writePublishDeviceSecret(TOKEN_FILE, TOKEN_LABEL, connection.token);
      if (tokenChanged && !connection) deletePublishDeviceSecret(TOKEN_FILE);
      secretChanged = tokenChanged;
    });
  } catch (error) {
    if (secretChanged) {
      if (previous.token) writePublishDeviceSecret(TOKEN_FILE, TOKEN_LABEL, previous.token);
      else deletePublishDeviceSecret(TOKEN_FILE);
    }
    throw error;
  }
}

/** Buffer collection reuses the fetcher's session, parse worker and storage path. */
export function createFeedBufferDeps(
  base: FeedFetcherDeps,
  hooks: Pick<FeedBufferDeps, 'onCollected' | 'onUnreadableEntry'> = {},
  signal?: AbortSignal
): FeedBufferDeps {
  const withOwner = <T>(run: () => T) => runWithDatabaseConnectionOwner(() => {
    signal?.throwIfAborted();
    return run();
  });
  return {
    connection: () => withOwner(() => {
      const settings = loadSettings();
      if (!settings.enabled || !settings.url) return null;
      const token = readPublishDeviceSecret(TOKEN_FILE, TOKEN_LABEL);
      return token ? { token, url: settings.url } : null;
    }),
    fetch: signal ? (url, init) => base.fetch(url, {
      ...init, signal: init.signal ? AbortSignal.any([signal, init.signal]) : signal
    }) : base.fetch,
    loadState: (url) => withOwner(() => normalizeFeedBufferState(loadJsonSetting(FEED_BUFFER_STATE_KEY), url)),
    ...(base.now ? { now: base.now } : {}),
    ...hooks,
    process: base.process,
    saveState: (state) => withOwner(() => saveJsonSetting(FEED_BUFFER_STATE_KEY, state)),
    sidecarPath: base.sidecarPath,
    withDatabase: (run) => base.withDatabase((sqlite) => {
      signal?.throwIfAborted();
      return run(sqlite);
    })
  };
}
