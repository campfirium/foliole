import { parentPort, workerData } from 'node:worker_threads';

import { type ExternalFolderScanRequest, runExternalFolderScan } from './externalFolderScan.js';
import { EXTERNAL_FOLDER_SCAN_CONTINUE, type ExternalFolderScanWorkerMessage } from './externalFolderScanWorkerContract.js';

const PROGRESS_STEP = 25;

async function main() {
  const port = parentPort;
  if (!port) return;
  const post = (message: ExternalFolderScanWorkerMessage) => port.postMessage(message);
  let resume: (() => void) | null = null;
  port.on('message', (message) => {
    if (message === EXTERNAL_FOLDER_SCAN_CONTINUE) resume?.();
  });
  try {
    const result = await runExternalFolderScan(workerData as ExternalFolderScanRequest, {
      batch: (documents) => new Promise<void>((resolve) => {
        resume = resolve;
        post({ documents, type: 'batch' });
      }),
      progress: (progress) => {
        if (progress.completed % PROGRESS_STEP === 0 || progress.completed === progress.total) {
          post({ progress, type: 'progress' });
        }
      }
    });
    post({ result, type: 'result' });
  } catch (error) {
    post({ message: error instanceof Error ? error.message : String(error), type: 'error' });
  } finally {
    port.close();
  }
}

void main();
