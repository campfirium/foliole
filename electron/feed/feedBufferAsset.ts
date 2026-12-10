import { readFile } from 'node:fs/promises';
import path from 'node:path';

export const workerName = 'foliole-cloud-fetching';
export const previousWorkerName = 'foliole-feed-buffer';
export const workerFile = 'worker.js';
export const workerDatabaseBinding = 'DB';
export const workerTokenBinding = 'CLOUD_FETCH_TOKEN';
export const compatibilityDate = '2026-10-01';
export const crons = ['*/5 * * * *', '17 3 * * *'] as const;

export function readFeedBufferWorker(app: { isPackaged: boolean; getAppPath(): string }, resourcesPath = process.resourcesPath) {
  const workerPath = app.isPackaged
    ? path.join(resourcesPath, 'cloud-fetching', workerFile)
    : path.resolve(app.getAppPath(), '..', '..', 'docs', 'cloud-fetching', workerFile);
  return readFile(workerPath, 'utf8');
}
