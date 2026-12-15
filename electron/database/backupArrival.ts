import { statSync } from 'node:fs';

const DAY_MS = 24 * 60 * 60 * 1000;
const SAME_MOMENT_MS = 10 * 60 * 1000;

/**
 * A backup that landed in the folder well after it was written was brought in from elsewhere, and cleanup leaves it
 * alone for a day. Copies get a new creation time and moves a new change time, so the later of the two is the arrival.
 */
export function isRecentlyBroughtIn(filePath: string) {
  const { birthtimeMs, ctimeMs, mtimeMs } = statSync(filePath);
  const arrivedAt = Math.max(birthtimeMs, ctimeMs);
  return arrivedAt - mtimeMs > SAME_MOMENT_MS && Date.now() - arrivedAt < DAY_MS;
}
