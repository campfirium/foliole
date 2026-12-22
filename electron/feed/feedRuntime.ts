import path from 'node:path';

import { net, session } from 'electron';

import { processFeedHandoffs } from '../../lib/core/feed/feedHandoff.js';
import { FEED_FETCH_SETTINGS_KEY, type FeedFetchSettings, normalizeFeedFetchSettings } from '../../lib/core/feed/feedSchedule.js';
import { ensureFeedSidecar, FEED_SIDECAR_FILE_NAME } from '../../lib/core/feed/feedSidecarSchema.js';
import { listFeedAutoFullTextCandidates } from '../../lib/core/feed/feedStore.js';
import { getFeedSubscription, listFeedSubscriptions } from '../../lib/core/feed/feedSubscriptions.js';
import { openDatabaseConnection, resolveDatabasePath, runWithDatabaseConnectionOwner } from '../database/connection.js';
import { loadJsonSetting, saveJsonSetting } from '../database/settingsStore.js';
import { appendMainProcessDiagnosticLog } from '../diagnostics/mainProcessDiagnostics.js';
import { readSavedWebPageRules } from '../import/webPageRead.js';
import { notifyRuntimeStateChanged } from '../ipc/runtimeStateChangedEvents.js';
import { fetchWithManualRedirect } from '../manualRedirectFetch.js';

import { createCloudFetchingDeps } from './cloudFetchingRuntime.js';
import { refreshFeedsAfterCloudFetching, syncCloudFetching } from './cloudFetchingSync.js';
import { extractFeedArticleOffMainThread } from './feedArticleWorkerClient.js';
import type { FeedFetcherDeps } from './feedFetcher.js';
import { type FeedFullTextDeps, type FeedFullTextResult, resolveFeedFullTextTarget, runFeedFullTextJob } from './feedFullText.js';
import { createFeedFullTextQueue } from './feedFullTextQueue.js';
import { processFeedResponseOffMainThread } from './feedParseWorkerClient.js';
import { type FeedPostReference, refetchFeedPost } from './feedRefetch.js';
import { createFeedScheduler } from './feedScheduler.js';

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
    fetch: (url, init) => fetchWithManualRedirect(net, url, init, resolveFeedSession()),
    process: processFeedResponseOffMainThread,
    lookupIcons: true,
    onInserted: (sourceId, itemIds) => void queueAutoFullText(sourceId, itemIds),
    sidecarPath: resolveFeedSidecarPath,
    withDatabase: (run) => runWithDatabaseConnectionOwner(() => run(openDatabaseConnection().sqlite))
  };
}

function createFeedFullTextDeps(): FeedFullTextDeps {
  const { fetch, sidecarPath, withDatabase } = createFeedFetcherDeps();
  return { extract: extractFeedArticleOffMainThread, fetch, readRules: readSavedWebPageRules, sidecarPath, withDatabase };
}

let fullTextQueue: ReturnType<typeof createFeedFullTextQueue<FeedFullTextResult>> | null = null;

function resolveFullTextQueue() {
  if (fullTextQueue) return fullTextQueue;
  const deps = createFeedFullTextDeps();
  fullTextQueue = createFeedFullTextQueue<FeedFullTextResult>({
    clock: { clearTimeout: (handle) => clearTimeout(handle as NodeJS.Timeout), now: Date.now, setTimeout: (run, delayMs) => setTimeout(run, delayMs) },
    run: async (job) => {
      const outcome = await runFeedFullTextJob(deps, job);
      // A refusal may have paused the subscription's automatic full text, which its row shows.
      if (outcome.result.status === 'updated' || outcome.result.status === 'blocked') notifyRuntimeStateChanged('feed');
      return outcome;
    }
  });
  return fullTextQueue;
}

/**
 * Fetches a post's full article on this computer when it fetches the post's
 * subscription. Requests wait their turn per site; `manual` goes ahead of automatic ones.
 */
export async function requestFeedItemFullText(itemId: string, manual: boolean): Promise<FeedFullTextResult> {
  const target = await resolveFeedFullTextTarget(createFeedFullTextDeps(), itemId);
  if ('status' in target) return target;
  return resolveFullTextQueue().enqueue({ host: target.host, itemId, manual });
}

/** Fetches one post again with the custom web page rules saved now. */
export async function refetchFeedPostNow(reference: FeedPostReference) {
  const outcome = await refetchFeedPost(createFeedFullTextDeps(), reference);
  if (outcome.kind === 'fetched' && outcome.result.status === 'updated') notifyRuntimeStateChanged('feed');
  return outcome;
}

/**
 * Queues automatic full text for a subscription that has it on and not paused:
 * the newest ten summary-only posts among `itemIds`, or among all its posts
 * when it was just turned on. Older posts wait until they are opened.
 */
export async function queueAutoFullText(sourceId: string, itemIds?: string[]) {
  try {
    const picked = await runWithDatabaseConnectionOwner(() => {
      if (!loadFeedFetchSettings().enabled) return [];
      const sqlite = openFeedDatabase();
      const subscription = getFeedSubscription(sqlite, sourceId);
      if (!subscription?.autoFullText || subscription.autoFullTextPaused) return [];
      return listFeedAutoFullTextCandidates(sqlite, sourceId, itemIds);
    });
    for (const itemId of picked) {
      void requestFeedItemFullText(itemId, false)
        .catch((error: unknown) => appendMainProcessDiagnosticLog('feed_auto_full_text_failed', { error }));
    }
  } catch (error) {
    appendMainProcessDiagnosticLog('feed_auto_full_text_failed', { error });
  }
}

let fetchChain: Promise<unknown> = Promise.resolve();

/** Manual, scheduled and import fetches run one after another, never side by side. */
export function runFeedFetchExclusive<T>(task: () => Promise<T>): Promise<T> {
  const run = fetchChain.then(task, task);
  fetchChain = run.catch(() => undefined);
  return run;
}

export function loadFeedFetchSettings(): FeedFetchSettings {
  return normalizeFeedFetchSettings(loadJsonSetting(FEED_FETCH_SETTINGS_KEY));
}

export function saveFeedFetchSettings(raw: unknown) {
  const settings = normalizeFeedFetchSettings(raw);
  saveJsonSetting(FEED_FETCH_SETTINGS_KEY, settings);
  if (settings.enabled) {
    if (feedScheduler) feedScheduler.reschedule();
    else startFeedScheduler();
  } else {
    stopFeedScheduler();
  }
  notifyRuntimeStateChanged('feed');
  return settings;
}

function createRuntimeCloudFetchingDeps(deps: FeedFetcherDeps, signal?: AbortSignal) {
  return createCloudFetchingDeps(deps, {
    // Once per subscription after the whole backlog is in; null means "among all its posts".
    onCollected: (sourceId, itemIds) => void queueAutoFullText(sourceId, itemIds ?? undefined),
    onUnreadableEntry: (detail) => appendMainProcessDiagnosticLog('cloud_fetching_entry_unreadable', detail)
  }, signal);
}

/**
 * Collects what the cloud buffer stored, then fetches the given subscriptions
 * (all when null) directly, unless a backlog is still being collected. Call
 * inside the fetch queue; a buffer that is off or fails never stops the fetch.
 */
export function refreshFeedsWithCloudFetching(deps: FeedFetcherDeps, sourceIds: string[] | null) {
  return refreshFeedsAfterCloudFetching(createRuntimeCloudFetchingDeps(deps), deps, sourceIds,
    (error) => appendMainProcessDiagnosticLog('cloud_fetching_sync_failed', { error }));
}

/** "Sync now" on the management page: waits its turn in the fetch queue. */
export function syncCloudFetchingNow(signal?: AbortSignal) {
  const deps = createFeedFetcherDeps();
  return runFeedFetchExclusive(() => {
    signal?.throwIfAborted();
    return syncCloudFetching(createRuntimeCloudFetchingDeps(deps, signal));
  });
}

let feedScheduler: ReturnType<typeof createFeedScheduler> | null = null;

/** Starts automatic fetching on this computer when it has subscriptions to fetch. */
export function startFeedScheduler() {
  if (feedScheduler || !loadFeedFetchSettings().enabled) return;
  const deps = createFeedFetcherDeps();
  feedScheduler = createFeedScheduler({
    clock: { clearTimeout: (handle) => clearTimeout(handle as NodeJS.Timeout), now: Date.now, setTimeout: (run, delayMs) => setTimeout(run, delayMs) },
    listSubscriptions: () => deps.withDatabase((sqlite) => listFeedSubscriptions(sqlite)),
    loadSettings: () => runWithDatabaseConnectionOwner(loadFeedFetchSettings),
    onError: (error) => appendMainProcessDiagnosticLog('feed_scheduled_fetch_failed', { error }),
    refresh: async (sourceIds) => {
      await runFeedFetchExclusive(() => refreshFeedsWithCloudFetching(deps, sourceIds));
      notifyRuntimeStateChanged('feed');
    }
  });
  feedScheduler.start();
}

export function stopFeedScheduler() {
  feedScheduler?.stop();
  feedScheduler = null;
}

let handoffTimer: ReturnType<typeof setTimeout> | null = null;

/** A handoff arrived by sync: answer it or finish taking over, then let the Feed view and scheduler catch up. */
export function scheduleFeedHandoffProcessing() {
  if (handoffTimer) return;
  handoffTimer = setTimeout(() => {
    handoffTimer = null;
    void runWithDatabaseConnectionOwner(() => processFeedHandoffs(openFeedDatabase()))
      .then((changed) => {
        if (changed) rescheduleFeedFetching();
        notifyRuntimeStateChanged('feed');
      })
      .catch((error: unknown) => appendMainProcessDiagnosticLog('feed_handoff_failed', { error }));
  }, 0);
}

/** For commands that fetch outside the database owner: waits its turn before reading the switch. */
export function assertFeedEnabledWhenFree() {
  return runWithDatabaseConnectionOwner(assertFeedEnabled);
}

/** Local fetch entry points stop here while the Feed master switch is off. */
export function assertFeedEnabled() {
  if (!loadFeedFetchSettings().enabled) throw new Error('Feed is turned off.');
}

/** Subscriptions changed: the scheduler recomputes when to wake. */
export function rescheduleFeedFetching() {
  feedScheduler?.reschedule();
}
