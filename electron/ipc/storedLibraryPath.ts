import fs from 'node:fs';
import path from 'node:path';

import { normalizeLibraryPath } from '../../lib/platform/libraryPaths.js';

type ReadStat = (target: string) => unknown;

const POSIX_HOME_ROOT = /^\/(?:Users|home)\/[^/]+(?=\/|$)/;
const WINDOWS_HOME_ROOT = /^[a-z]:\\Users\\[^\\]+(?=\\|$)/i;

function isInMissingHome(value: string, platform: NodeJS.Platform, readStat: ReadStat) {
  const home = (platform === 'win32' ? WINDOWS_HOME_ROOT : POSIX_HOME_ROOT).exec(value)?.[0];
  if (!home) return false;
  try {
    readStat(home);
    return false;
  } catch (error) {
    // Only a confirmed absence counts; a home this app may not read still belongs to this computer.
    return (error as NodeJS.ErrnoException).code === 'ENOENT';
  }
}

/**
 * Reads a folder path saved in the library database. The database can come from another computer
 * (copied, restored, or synced by 0.7.14 and earlier), so a path that cannot belong to this one is
 * ignored and the default folder applies. A missing folder on a drive that may be unplugged is kept.
 */
export function readStoredLibraryPath(
  value: unknown,
  platform: NodeJS.Platform = process.platform,
  readStat: ReadStat = fs.statSync
) {
  const normalized = normalizeLibraryPath(value, platform === 'win32' ? path.win32 : path.posix);
  return normalized && !isInMissingHome(normalized, platform, readStat) ? normalized : null;
}
