// @vitest-environment node
import { existsSync, mkdtempSync, realpathSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import Database from 'better-sqlite3';
import { afterEach, expect, it } from 'vitest';

import { createAndroidSqlitePluginFake } from './androidSqlitePluginFake.testSupport';
import { CapacitorCompanionDatabaseOwner, type CapacitorCompanionDatabaseManager } from './capacitorCompanionDatabaseOwner';
import { CompanionDatabaseManager } from './companionDatabaseManager';

const cleanups: (() => void)[] = [];
afterEach(() => { for (const cleanup of cleanups.splice(0)) cleanup(); });

it('keeps Feed posts in their own file beside the library, out of the file the phone backup copies', async () => {
  const root = realpathSync(mkdtempSync(path.join(os.tmpdir(), 'companion-feed-')));
  const libraryPath = path.join(root, 'foliole-companionSQLite.db');
  const native = createAndroidSqlitePluginFake(libraryPath);
  cleanups.push(() => { native.close(); rmSync(root, { recursive: true, force: true }); });
  const manager = new CompanionDatabaseManager(native.plugin as never) as unknown as CapacitorCompanionDatabaseManager;
  const owner = new CapacitorCompanionDatabaseOwner(manager, 'android');
  await owner.open({ expectedHostName: 'A5', now: '2026-12-08T00:00:00Z' });

  const attached = await owner.read(db => db.query<{ file: string; name: string }>('SELECT name, file FROM pragma_database_list'));
  expect(attached.find(entry => entry.name === 'feed')?.file).toBe(path.join(root, 'foliole-feed.db'));
  await owner.runWriter(db => db.run(`INSERT INTO feed.feed_items (id, source_id, title, content, content_kind, fetched_at, updated_at, sort_at)
    VALUES ('post', 'source', 'Post', 'Body', 'full', 'now', 'now', 'now')`), { kind: 'usage' });

  // The folder backup copies the library file at `databasePath`, opened on its own as the native backup does.
  expect(owner.databasePath).toBe(libraryPath);
  await owner.close();
  const copied = new Database(libraryPath, { readonly: true });
  try {
    const tables = (copied.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name LIKE 'feed%'").all() as { name: string }[])
      .map(row => row.name);
    expect(tables).toEqual([]);
  } finally {
    copied.close();
  }
  expect(existsSync(path.join(root, 'foliole-feed.db'))).toBe(true);
  const feed = new Database(path.join(root, 'foliole-feed.db'), { readonly: true });
  try {
    expect(feed.prepare('SELECT title FROM feed_items').all()).toEqual([{ title: 'Post' }]);
  } finally {
    feed.close();
  }
});
