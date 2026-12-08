import path from 'node:path';

import { app, session } from 'electron';

import { processFeedHandoffs } from '../../lib/core/feed/feedHandoff.js';
import { FEED_FETCH_SETTINGS_KEY, type FeedFetchSettings, normalizeFeedFetchSettings } from '../../lib/core/feed/feedSchedule.js';
import { ensureFeedSidecar, FEED_SIDECAR_FILE_NAME } from '../../lib/core/feed/feedSidecarSchema.js';
import { listFeedAutoFullTextCandidates } from '../../lib/core/feed/feedStore.js';
import { getFeedSubscription, listFeedSubscriptions } from '../../lib/core/feed/feedSubscriptions.js';
import { openDatabaseConnection, resolveDatabasePath, runWithDatabaseConnectionOwner } from '../database/connection.js';
import { loadJsonSetting, saveJsonSetting } from '../database/settingsStore.js';
import { appendMainProcessDiagnosticLog } from '../diagnostics/mainProcessDiagnostics.js';
import { notifyRuntimeStateChanged } from '../ipc/runtimeStateChangedEvents.js';
import { FOLIOLE_INTERNAL_PRODUCT_NAME } from '../runtimeIdentity.js';

import { extractFeedArticleOffMainThread } from './feedArticleWorkerClient.js';
import { createFeedBufferDeps } from './feedBufferRuntime.js';
import { syncFeedBuffer } from './feedBufferSync.js';
import { type FeedFetcherDeps, refreshFeedSubscriptions } from './feedFetcher.js';
import { type FeedFullTextDeps, type FeedFullTextResult, resolveFeedFullTextTarget, runFeedFullTextJob } from './feedFullText.js';
import { createFeedFullTextQueue } from './feedFullTextQueue.js';
import { processFeedResponseOffMainThread } from './feedParseWorkerClient.js';
import { createFeedScheduler } from './feedScheduler.js';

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
    onInserted: (sourceId, itemIds) => void queueAutoFullText(sourceId, itemIds),
    sidecarPath: resolveFeedSidecarPath,
    withDatabase: (run) => runWithDatabaseConnectionOwner(() => run(openDatabaseConnection().sqlite))
  };
}

function createFeedFullTextDeps(): FeedFullTextDeps {
  const { fetch, sidecarPath, withDatabase } = createFeedFetcherDeps();
  return { extract: extractFeedArticleOffMainThread, fetch, sidecarPath, withDatabase };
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

/**
 * Queues automatic full text for a subscription that has it on and not paused:
 * the newest ten summary-only posts among `itemIds`, or among all its posts
 * when it was just turned on. Older posts wait until they are opened.
 */
export async function queueAutoFullText(sourceId: string, itemIds?: string[]) {
  try {
    const picked = await runWithDatabaseConnectionOwner(() => {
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
  feedScheduler?.reschedule();
  return settings;
}

/**
 * Collects what the cloud buffer stored, before fetching feeds directly. Runs
 * inside the fetch queue; a buffer that is off or fails never stops the fetch.
 */
export async function collectFeedBufferQuietly(deps: FeedFetcherDeps) {
  const result = await syncFeedBuffer(createFeedBufferDeps(deps));
  if (result.status === 'failed') appendMainProcessDiagnosticLog('feed_buffer_sync_failed', { error: result.error });
  return result;
}

/** "Sync now" on the management page: waits its turn in the fetch queue. */
export function syncFeedBufferNow() {
  const deps = createFeedFetcherDeps();
  return runFeedFetchExclusive(() => syncFeedBuffer(createFeedBufferDeps(deps)));
}

let feedScheduler: ReturnType<typeof createFeedScheduler> | null = null;

/** Starts automatic fetching on this computer when it has subscriptions to fetch. */
export function startFeedScheduler() {
  if (!isFeedPreviewEnabled() || feedScheduler) return;
  const deps = createFeedFetcherDeps();
  feedScheduler = createFeedScheduler({
    clock: { clearTimeout: (handle) => clearTimeout(handle as NodeJS.Timeout), now: Date.now, setTimeout: (run, delayMs) => setTimeout(run, delayMs) },
    listSubscriptions: () => deps.withDatabase((sqlite) => listFeedSubscriptions(sqlite)),
    loadSettings: loadFeedFetchSettings,
    onError: (error) => appendMainProcessDiagnosticLog('feed_scheduled_fetch_failed', { error }),
    refresh: async (sourceIds) => {
      await runFeedFetchExclusive(async () => {
        await collectFeedBufferQuietly(deps);
        return refreshFeedSubscriptions(deps, sourceIds);
      });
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

/** Subscriptions changed: the scheduler recomputes when to wake. */
export function rescheduleFeedFetching() {
  feedScheduler?.reschedule();
}
