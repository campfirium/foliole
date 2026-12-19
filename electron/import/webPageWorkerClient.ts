import type { WebPageArticleResult } from '../../lib/core/import/webPageArticle.js';
import { runFeedWorkerOnce, type WorkerLaunch } from '../feed/feedParseWorkerClient.js';

import { extractWebPage, type WebPageExtractInput } from './webPageExtract.js';
import { runWebPageInspectJob, type WebPageInspection, type WebPageInspectJob, type WebPagePart } from './webPageInspect.js';

export function extractWebPageInWorker(
  input: WebPageExtractInput,
  launch: WorkerLaunch = { url: new URL('./webPageWorker.js', import.meta.url) }
) {
  return runFeedWorkerOnce<WebPageArticleResult>(launch, input);
}

/** Parsing a whole web page and finding its article stays off the main process thread. */
export function extractWebPageOffMainThread(input: WebPageExtractInput) {
  // Unit tests extract in-process; the worker path has its own test.
  if (process.env.VITEST) return Promise.resolve(extractWebPage(input));
  return extractWebPageInWorker(input);
}

export function runWebPageInspectJobInWorker(
  job: WebPageInspectJob,
  launch: WorkerLaunch = { url: new URL('./webPageInspectWorker.js', import.meta.url) }
) {
  return runFeedWorkerOnce<WebPageInspection | WebPagePart>(launch, job);
}

/** Inspecting a page for an agent parses it whole, so it stays off the main process thread too. */
export function runWebPageInspectJobOffMainThread(job: WebPageInspectJob) {
  if (process.env.VITEST) return Promise.resolve(runWebPageInspectJob(job));
  return runWebPageInspectJobInWorker(job);
}
