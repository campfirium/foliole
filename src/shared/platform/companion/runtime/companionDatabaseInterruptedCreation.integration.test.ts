import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import Database from 'better-sqlite3';
import { afterEach, expect, it } from 'vitest';

import { createAndroidSqlitePluginFake } from './androidSqlitePluginFake.testSupport';
import { CapacitorCompanionDatabaseOwner, type CapacitorCompanionDatabaseManager } from './capacitorCompanionDatabaseOwner';
import { CompanionDatabaseManager } from './companionDatabaseManager';

const cleanups: (() => void)[] = [];
afterEach(() => { for (const cleanup of cleanups.splice(0)) cleanup(); });

function device() {
  const root = mkdtempSync(path.join(os.tmpdir(), 'companion-create-'));
  const file = path.join(root, 'foliole-companionSQLite.db');
  cleanups.push(() => rmSync(root, { recursive: true, force: true }));
  const open = (extra: Partial<Parameters<CapacitorCompanionDatabaseOwner['open']>[0]> = {}) => {
    const native = createAndroidSqlitePluginFake(file);
    cleanups.unshift(() => native.close());
    const manager = new CompanionDatabaseManager(native.plugin as never) as unknown as CapacitorCompanionDatabaseManager;
    const owner = new CapacitorCompanionDatabaseOwner(manager, 'android');
    return owner.open({ allowCreate: true, expectedHostName: 'Phone', now: '2026-12-22T00:00:00Z', ...extra });
  };
  return { file, open };
}

it('finishes a first creation that stopped after the file existed but before its schema was committed', async () => {
  const { open } = device();
  await expect(open({ beforeVersionCommit: () => { throw new Error('stopped'); } })).rejects.toThrow('stopped');
  await expect(open()).resolves.toMatchObject({ created: true, deviceId: 'Phone' });
});

it('finishes a first creation that stopped right after the empty file appeared', async () => {
  const { file, open } = device();
  writeFileSync(file, '');
  await expect(open()).resolves.toMatchObject({ created: true });
});

it('still refuses an interrupted file when the caller forbids creation', async () => {
  const { file, open } = device();
  writeFileSync(file, '');
  await expect(open({ allowCreate: false })).rejects.toMatchObject({ reason: 'missing' });
});

it.each([
  ['other tables', 'CREATE TABLE nodes (id TEXT); INSERT INTO nodes VALUES (\'kept\')'],
  ['tables that were removed', 'CREATE TABLE companion_meta (key TEXT); DROP TABLE companion_meta'],
  ['a schema version', 'PRAGMA user_version = 129']
])('keeps blocking a library without its companion tables but with %s', async (_case, sql) => {
  const { file, open } = device();
  const sqlite = new Database(file);
  sqlite.exec(sql);
  sqlite.close();
  await expect(open()).rejects.toMatchObject({ reason: 'missing' });
});
