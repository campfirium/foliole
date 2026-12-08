import path from 'node:path';

import { app, session } from 'electron';

import { ensureFeedSidecar, FEED_SIDECAR_FILE_NAME } from '../../lib/core/feed/feedSidecarSchema.js';
import { openDatabaseConnection, resolveDatabasePath, runWithDatabaseConnectionOwner } from '../database/connection.js';
import { FOLIOLE_INTERNAL_PRODUCT_NAME } from '../runtimeIdentity.js';

import type { FeedFetcherDeps } from './feedFetcher.js';
import { processFeedResponseOffMainThread } from './feedParseWorkerClient.js';

/** RSS stays hidden until it opens to release builds: DEV runs and Internal builds only. */
export function isFeedPreviewEnabled() {
  return !app.isPackaged || app.getName() === FOLIOLE_INTERNAL_PRODUCT_NAME;
}

export function assertFeedPreviewEnabled() {
  if (!isFeedPreviewEnabled()) throw new Error('Feed subscriptions are not available in this build.');
}

export function resolveFeedSidecarPath() {
  return path.join(path.dirname(resolveDatabasePath()), FEED_SIDECAR_FILE_NAME);
}

/** Reads need the attached article database; attach it lazily on first use. */
export function openFeedDatabase() {
  const { sqlite } = openDatabaseConnection();
  ensureFeedSidecar(sqlite, resolveFeedSidecarPath());
  return sqlite;
}

let feedSession: Electron.Session | null = null;

/** In-memory session: no cookies or cache persist between feed requests and the app. */
function resolveFeedSession() {
  feedSession ??= session.fromPartition('foliole-feed-fetch');
  return feedSession;
}

export function createFeedFetcherDeps(): FeedFetcherDeps {
  return {
    fetch: (url, init) => resolveFeedSession().fetch(url, init),
    process: processFeedResponseOffMainThread,
    sidecarPath: resolveFeedSidecarPath,
    withDatabase: (run) => runWithDatabaseConnectionOwner(() => run(openDatabaseConnection().sqlite))
  };
}
