import { existsSync, statfsSync, statSync } from 'node:fs';
import path from 'node:path';

import type Database from 'better-sqlite3';

import { needsStoredDataImageMigration } from './storedDataImageMigrationVersion.js';

const GIGABYTE = 1024 ** 3;

export class StoredDataImageSpaceError extends Error {}

const fileBytes = (filePath: string) => existsSync(filePath) ? statSync(filePath).size : 0;

function availableBytes(directory: string): number {
  if (!existsSync(directory) && path.dirname(directory) !== directory) return availableBytes(path.dirname(directory));
  const stats = statfsSync(directory);
  return stats.bavail * stats.bsize;
}

/**
 * Stops an image migration that could run out of disk space before anything is written. Free of Electron
 * imports for the upgrade worker.
 */
export function assertStoredDataImageUpgradeSpace(sqlite: Database.Database,
  input: { assetsDir: string; dbPath: string; version: number }) {
  if (!needsStoredDataImageMigration(input.version)) return;
  const { bytes } = sqlite.prepare(`SELECT total(length(CAST(content AS BLOB))) AS bytes FROM nodes
    WHERE content LIKE '%data:%' OR content LIKE '%data\\%3a%' ESCAPE '\\'`).get() as { bytes: number };
  if (!bytes) return;
  // The pre-migration snapshot and the transaction log can each grow to the size of the library.
  const library = 2 * (fileBytes(input.dbPath) + fileBytes(`${input.dbPath}-wal`)) + bytes;
  const shortfall = Math.max(library - availableBytes(path.dirname(input.dbPath)),
    bytes - availableBytes(input.assetsDir));
  if (shortfall <= 0) return;
  const needed = Math.ceil(shortfall / GIGABYTE * 10) / 10;
  throw new StoredDataImageSpaceError(
    `Not enough free disk space to update your library. Free up at least ${needed} GB, then open Foliole again.`);
}
