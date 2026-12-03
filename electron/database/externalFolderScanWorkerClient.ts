import { Worker, type WorkerOptions } from 'node:worker_threads';

import {
  type ExternalFolderScanHandlers,
  type ExternalFolderScanRequest,
  type ExternalFolderScanResult,
  runExternalFolderScan
} from './externalFolderScan.js';
import { EXTERNAL_FOLDER_SCAN_CONTINUE, type ExternalFolderScanWorkerMessage } from './externalFolderScanWorkerContract.js';

interface WorkerLaunch {
  options?: WorkerOptions;
  url: URL;
}

export function runExternalFolderScanInWorker(
  request: ExternalFolderScanRequest,
  handlers: ExternalFolderScanHandlers,
  signal?: AbortSignal,
  launch: WorkerLaunch = { url: new URL('./externalFolderScanWorker.js', import.meta.url) }
) {
  return new Promise<ExternalFolderScanResult>((resolve, reject) => {
    if (signal?.aborted) return reject(new DOMException('AbortError', 'AbortError'));
    const worker = new Worker(launch.url, { ...launch.options, workerData: request });
    let settled = false;
    let handled: Promise<void> = Promise.resolve();
    const abort = () => fail(new DOMException('AbortError', 'AbortError'));
    const settle = (finish: () => void) => {
      if (settled) return;
      settled = true;
      signal?.removeEventListener('abort', abort);
      void worker.terminate();
      finish();
    };
    // A batch that is already being committed finishes before the caller regains control.
    const fail = (error: unknown) => {
      void worker.terminate();
      void handled.catch(() => undefined).then(() => settle(() => reject(error)));
    };
    signal?.addEventListener('abort', abort, { once: true });
    worker.on('message', (message: ExternalFolderScanWorkerMessage) => {
      if (message.type === 'progress') handlers.progress(message.progress);
      else if (message.type === 'error') fail(new Error(message.message));
      else if (message.type === 'result') void handled.then(() => settle(() => resolve(message.result)), fail);
      else {
        // Deferred so a cancellation raised inside the handler already sees this batch as in hand.
        handled = Promise.resolve().then(() => handlers.batch(message.documents))
          .then(() => worker.postMessage(EXTERNAL_FOLDER_SCAN_CONTINUE));
        handled.catch(fail);
      }
    });
    worker.once('error', fail);
    worker.once('exit', (code) => {
      // A result message is delivered before the exit event of the worker that sent it.
      void handled.catch(() => undefined).then(() => setImmediate(() =>
        settle(() => reject(new Error(`External folder scan worker exited with code ${code}.`)))));
    });
  });
}

export function scanExternalFolderOffMainThread(
  request: ExternalFolderScanRequest,
  handlers: ExternalFolderScanHandlers,
  signal?: AbortSignal
) {
  // Unit tests scan in-process; the worker path has its own integration test.
  if (process.env.VITEST) return runExternalFolderScan(request, handlers, signal);
  return runExternalFolderScanInWorker(request, handlers, signal);
}
