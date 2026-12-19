import { parentPort, workerData } from 'node:worker_threads';

import { runWebPageInspectJob, type WebPageInspectJob } from './webPageInspect.js';

const port = parentPort;
if (port) {
  try {
    port.postMessage({ result: runWebPageInspectJob(workerData as WebPageInspectJob), type: 'result' });
  } catch (error) {
    port.postMessage({ message: error instanceof Error ? error.message : String(error), type: 'error' });
  }
}
