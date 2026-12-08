import { Worker, type WorkerOptions } from 'node:worker_threads';

import {
  type FeedResponseInput,
  type FeedResponseResult,
  processFeedResponse
} from '../../lib/core/feed/processFeedResponse.js';

type WorkerMessage<T> = { message: string; type: 'error' } | { result: T; type: 'result' };

export interface WorkerLaunch {
  options?: WorkerOptions;
  url: URL;
}

/** Runs one job in a fresh worker that posts a single result message, then ends it. */
export function runFeedWorkerOnce<T>(launch: WorkerLaunch, input: unknown) {
  return new Promise<T>((resolve, reject) => {
    const worker = new Worker(launch.url, { ...launch.options, workerData: input });
    let settled = false;
    const settle = (finish: () => void) => {
      if (settled) return;
      settled = true;
      void worker.terminate();
      finish();
    };
    worker.once('message', (message: WorkerMessage<T>) => {
      if (message.type === 'result') settle(() => resolve(message.result));
      else settle(() => reject(new Error(message.message)));
    });
    worker.once('error', (error) => settle(() => reject(error)));
    worker.once('exit', (code) => settle(() => reject(new Error(`Feed worker exited with code ${code}.`))));
  });
}

export function processFeedResponseInWorker(
  input: FeedResponseInput,
  launch: WorkerLaunch = { url: new URL('./feedParseWorker.js', import.meta.url) }
) {
  return runFeedWorkerOnce<FeedResponseResult>(launch, input);
}

/** HTML sanitizing and Markdown conversion stay off the main process thread. */
export function processFeedResponseOffMainThread(input: FeedResponseInput) {
  // Unit tests parse in-process; the worker path has its own test.
  if (process.env.VITEST) return Promise.resolve(processFeedResponse(input));
  return processFeedResponseInWorker(input);
}
