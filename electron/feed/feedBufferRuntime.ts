import {
  assertFeedBufferUrl,
  FEED_BUFFER_SETTINGS_KEY,
  FEED_BUFFER_STATE_KEY,
  type FeedBufferSettings,
  normalizeFeedBufferSettings,
  normalizeFeedBufferState
} from '../../lib/core/feed/feedBufferRules.js';
import type { FeedBufferSettingsView, FeedBufferSettingsInput } from '../../lib/platform/nativeFeedContract.js';
import { runWithDatabaseConnectionOwner } from '../database/connection.js';
import { loadJsonSetting, saveJsonSetting } from '../database/settingsStore.js';
import { hasPublishDeviceSecret, readPublishDeviceSecret, writePublishDeviceSecret } from '../security/publishDeviceSecretStore.js';

import type { FeedBufferDeps } from './feedBufferSync.js';
import type { FeedFetcherDeps } from './feedFetcher.js';

const TOKEN_FILE = 'feed-buffer-token.bin';
const TOKEN_LABEL = 'the Feed buffer token';
const MIN_TOKEN_LENGTH = 16;

function loadSettings(): FeedBufferSettings {
  return normalizeFeedBufferSettings(loadJsonSetting(FEED_BUFFER_SETTINGS_KEY));
}

/** What the management page shows; the token itself never leaves the main process. */
export function loadFeedBufferSettingsView(): FeedBufferSettingsView {
  const settings = loadSettings();
  const state = normalizeFeedBufferState(loadJsonSetting(FEED_BUFFER_STATE_KEY), settings.url);
  return {
    enabled: settings.enabled,
    hasToken: hasPublishDeviceSecret(TOKEN_FILE),
    lastError: state.lastError,
    lastReceived: state.lastReceived,
    lastSyncAt: state.lastSyncAt,
    url: settings.url
  };
}

/** Saves the address, switch and (when given) a new token. Turning it on needs a valid address and a token. */
export function saveFeedBufferSettings(input: FeedBufferSettingsInput): FeedBufferSettingsView {
  const settings = normalizeFeedBufferSettings(input);
  const token = input.token?.trim();
  if (token !== undefined && token !== '') {
    if (token.length < MIN_TOKEN_LENGTH) throw new Error(`The token must be at least ${MIN_TOKEN_LENGTH} characters.`);
    writePublishDeviceSecret(TOKEN_FILE, TOKEN_LABEL, token);
  }
  if (settings.enabled) {
    assertFeedBufferUrl(settings.url);
    if (!hasPublishDeviceSecret(TOKEN_FILE)) throw new Error('Enter the token you set on the buffer Worker.');
  }
  saveJsonSetting(FEED_BUFFER_SETTINGS_KEY, settings);
  return loadFeedBufferSettingsView();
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
