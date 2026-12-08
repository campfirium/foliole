import { parentPort, workerData } from 'node:worker_threads';

import { type FeedResponseInput, processFeedResponse } from '../../lib/core/feed/processFeedResponse.js';

const port = parentPort;
if (port) {
  try {
    port.postMessage({ result: processFeedResponse(workerData as FeedResponseInput), type: 'result' });
  } catch (error) {
    port.postMessage({ message: error instanceof Error ? error.message : String(error), type: 'error' });
  }
}
