import { extractFeedArticle, type FeedArticleInput, type FeedArticleResult } from './feedArticleExtract.js';
import { runFeedWorkerOnce, type WorkerLaunch } from './feedParseWorkerClient.js';

export function extractFeedArticleInWorker(
  input: FeedArticleInput,
  launch: WorkerLaunch = { url: new URL('./feedArticleWorker.js', import.meta.url) }
) {
  return runFeedWorkerOnce<FeedArticleResult>(launch, input);
}

/** Parsing a whole web page and finding its article stays off the main process thread. */
export function extractFeedArticleOffMainThread(input: FeedArticleInput) {
  // Unit tests extract in-process; the worker path has its own test.
  if (process.env.VITEST) return Promise.resolve(extractFeedArticle(input));
  return extractFeedArticleInWorker(input);
}
