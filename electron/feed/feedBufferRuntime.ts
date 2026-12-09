import {
  assertFeedBufferUrl,
  FEED_BUFFER_SETTINGS_KEY,
  FEED_BUFFER_STATE_KEY,
  type FeedBufferSettings,
  isFeedBufferStalled,
  normalizeFeedBufferSettings,
  normalizeFeedBufferState
} from '../../lib/core/feed/feedBufferRules.js';
import type { FeedBufferSaveResult, FeedBufferSettingsInput, FeedBufferSettingsView } from '../../lib/platform/nativeFeedContract.js';
import { runWithDatabaseConnectionOwner } from '../database/connection.js';
import { loadJsonSetting, saveJsonSetting } from '../database/settingsStore.js';
import { hasPublishDeviceSecret, readPublishDeviceSecret, writePublishDeviceSecret } from '../security/publishDeviceSecretStore.js';

import { type FeedBufferDeps, FeedBufferError, readFeedBufferStatus } from './feedBufferSync.js';
import type { FeedFetcherDeps } from './feedFetcher.js';
import type { FeedFetch } from './feedHttp.js';

const TOKEN_FILE = 'feed-buffer-token.bin';
const TOKEN_LABEL = 'the Feed buffer token';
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
  if (token !== null && token.length < MIN_TOKEN_LENGTH) throw new Error(`The token must be at least ${MIN_TOKEN_LENGTH} characters.`);
  if (settings.enabled) {
    assertFeedBufferUrl(settings.url);
    const checkToken = token ?? readPublishDeviceSecret(TOKEN_FILE, TOKEN_LABEL);
    if (!checkToken) throw new Error('Enter the token you set on the buffer Worker.');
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

/** Buffer collection reuses the fetcher's session, parse worker and storage path. */
export function createFeedBufferDeps(
  base: FeedFetcherDeps,
  hooks: Pick<FeedBufferDeps, 'onCollected' | 'onUnreadableEntry'> = {}
): FeedBufferDeps {
  const withOwner = <T>(run: () => T) => runWithDatabaseConnectionOwner(run);
  return {
    connection: () => withOwner(() => {
      const settings = loadSettings();
      if (!settings.enabled || !settings.url) return null;
      const token = readPublishDeviceSecret(TOKEN_FILE, TOKEN_LABEL);
      return token ? { token, url: settings.url } : null;
    }),
    fetch: base.fetch,
    loadState: (url) => withOwner(() => normalizeFeedBufferState(loadJsonSetting(FEED_BUFFER_STATE_KEY), url)),
    ...(base.now ? { now: base.now } : {}),
    ...hooks,
    process: base.process,
    saveState: (state) => withOwner(() => saveJsonSetting(FEED_BUFFER_STATE_KEY, state)),
    sidecarPath: base.sidecarPath,
    withDatabase: base.withDatabase
  };
}
