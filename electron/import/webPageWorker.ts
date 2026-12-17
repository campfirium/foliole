import { parentPort, workerData } from 'node:worker_threads';

import { extractWebPage, type WebPageExtractInput } from './webPageExtract.js';

const port = parentPort;
if (port) {
  try {
    port.postMessage({ result: extractWebPage(workerData as WebPageExtractInput), type: 'result' });
  } catch (error) {
    port.postMessage({ message: error instanceof Error ? error.message : String(error), type: 'error' });
  }
}
