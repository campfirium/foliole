import { parentPort, workerData } from 'node:worker_threads';

import { extractFeedArticle, type FeedArticleInput } from './feedArticleExtract.js';

const port = parentPort;
if (port) {
  try {
    port.postMessage({ result: extractFeedArticle(workerData as FeedArticleInput), type: 'result' });
  } catch (error) {
    port.postMessage({ message: error instanceof Error ? error.message : String(error), type: 'error' });
  }
}
