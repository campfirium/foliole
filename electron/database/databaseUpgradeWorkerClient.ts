import { Worker } from 'node:worker_threads';

import type {
  DatabaseUpgradeProgress, DatabaseUpgradeWorkerInput, DatabaseUpgradeWorkerMessage
} from './databaseUpgradeWorkerContract.js';

export class DatabaseUpgradeWorkerError extends Error {
  constructor(message: string, readonly retryOnMainThread: boolean) { super(message); }
}

/** Settles only after the worker exits, so the main process never opens a library still being written. */
export function runDatabaseUpgradeWorker(input: DatabaseUpgradeWorkerInput,
  onProgress: (progress: DatabaseUpgradeProgress) => void): Promise<{ previousVersion: number }> {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL('./databaseUpgradeWorker.js', import.meta.url), { workerData: input });
    let result: Extract<DatabaseUpgradeWorkerMessage, { type: 'result' }> | null = null;
    let failure: Error | null = null;
    // Once the image migration has started, even a crash must not run it again on the main thread.
    let imagesStarted = false;
    const fail = (message: string, retryable = true) =>
      reject(new DatabaseUpgradeWorkerError(message, retryable && !imagesStarted));
    worker.on('message', (message: DatabaseUpgradeWorkerMessage) => {
      if (message.type !== 'progress') { result = message; return; }
      if (message.images) imagesStarted = true;
      onProgress({ from: message.from, to: message.to, version: message.version });
    });
    worker.once('error', (error) => { failure = error instanceof Error ? error : new Error(String(error)); });
    worker.once('exit', (code) => {
      const settled = result as typeof result;
      if (failure) return fail(failure.message);
      if (code !== 0 || !settled) return fail(`database_upgrade_worker_exited:${code}`);
      if (!settled.ok) return fail(settled.message, settled.retryOnMainThread);
      resolve({ previousVersion: settled.previousVersion });
    });
  });
}
