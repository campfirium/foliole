// @vitest-environment node
import Database from 'better-sqlite3';
import { afterEach, expect, it, vi } from 'vitest';

let freeBlocks = 0;
vi.mock('node:fs', async (original) => ({ ...await original<typeof import('node:fs')>(),
  statfsSync: () => ({ bavail: freeBlocks, bsize: 1 }) }));

import { storedDataImageMigrationTarget } from './storedDataImageMigrationVersion.js';
import { assertStoredDataImageUpgradeSpace, StoredDataImageSpaceError } from './storedDataImageUpgradeSpace.js';

const opened: Database.Database[] = [];
afterEach(() => { for (const sqlite of opened.splice(0)) sqlite.close(); });

function library(content: string) {
  const sqlite = new Database(':memory:');
  opened.push(sqlite);
  sqlite.exec('CREATE TABLE nodes (content TEXT NOT NULL)');
  sqlite.prepare('INSERT INTO nodes VALUES (?)').run(content);
  return sqlite;
}

const input = { assetsDir: '/missing/assets', dbPath: '/missing/library.db',
  version: storedDataImageMigrationTarget() - 1 };

it('asks for free space only when stored inline images are about to be migrated', () => {
  const images = library(`![a](data:image/png;base64,${'A'.repeat(4000)})`);
  freeBlocks = 100;
  expect(() => assertStoredDataImageUpgradeSpace(images, input)).toThrow(StoredDataImageSpaceError);
  expect(() => assertStoredDataImageUpgradeSpace(images, input)).toThrow(/Free up at least 0\.1 GB/);
  expect(() => assertStoredDataImageUpgradeSpace(images,
    { ...input, version: storedDataImageMigrationTarget() })).not.toThrow();
  expect(() => assertStoredDataImageUpgradeSpace(library('plain text'), input)).not.toThrow();
  freeBlocks = 1_000_000;
  expect(() => assertStoredDataImageUpgradeSpace(images, input)).not.toThrow();
});
