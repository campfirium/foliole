import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import Database from 'better-sqlite3';
import { afterEach, describe, expect, it } from 'vitest';

import { createBetterSqlite3Driver } from './betterSqlite3Driver.js';
import { decideRestoreAttachmentNotice, readBackupHostName } from './restoreAttachmentNotice.js';

const roots: string[] = [];

function tempDir() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'restore-attachment-notice-'));
  roots.push(dir);
  return dir;
}

function library(resources: string[]) {
  const sqlite = new Database(':memory:');
  sqlite.exec("CREATE TABLE nodes (id TEXT PRIMARY KEY, resource_references TEXT NOT NULL DEFAULT '[]')");
  resources.forEach((value, index) => sqlite.prepare('INSERT INTO nodes VALUES (?, ?)').run(`n${index}`, value));
  return createBetterSqlite3Driver(sqlite);
}

const PDF = JSON.stringify([{ role: 'reference', storage_key: `${'a'.repeat(64)}.pdf` }]);

afterEach(() => roots.splice(0).forEach((dir) => fs.rmSync(dir, { recursive: true, force: true })));

describe('decideRestoreAttachmentNotice', () => {
  it('says nothing when the restored library has no attachment files, even from another computer', async () => {
    await expect(decideRestoreAttachmentNotice({ driver: library(['[]']), backupHostName: 'home-pc',
      currentHostName: 'office-pc', assetsDir: tempDir() })).resolves.toBeNull();
  });

  it('points to the other computer when the backup was made elsewhere', async () => {
    await expect(decideRestoreAttachmentNotice({ driver: library([PDF]), backupHostName: 'home-pc',
      currentHostName: 'office-pc', assetsDir: tempDir() })).resolves.toBe('other_computer');
  });

  it('reports an empty Attachments folder on the same computer, ignoring system files', async () => {
    const assetsDir = tempDir();
    fs.mkdirSync(path.join(assetsDir, 'trash'));
    fs.writeFileSync(path.join(assetsDir, '.DS_Store'), '');
    await expect(decideRestoreAttachmentNotice({ driver: library([PDF]), backupHostName: 'office-pc',
      currentHostName: 'office-pc', assetsDir })).resolves.toBe('empty_folder');
  });

  it('stays quiet on the same computer once the folder holds any file, or when the host is unknown', async () => {
    const assetsDir = tempDir();
    fs.mkdirSync(path.join(assetsDir, 'nested'));
    fs.writeFileSync(path.join(assetsDir, 'nested', `${'b'.repeat(64)}.pdf`), '%PDF');
    await expect(decideRestoreAttachmentNotice({ driver: library([PDF]), backupHostName: 'office-pc',
      currentHostName: 'office-pc', assetsDir })).resolves.toBeNull();
    await expect(decideRestoreAttachmentNotice({ driver: library([PDF]), backupHostName: null,
      currentHostName: 'office-pc', assetsDir })).resolves.toBeNull();
  });
});

describe('readBackupHostName', () => {
  it('reads the stored host and tolerates backups that never recorded one', () => {
    const dir = tempDir();
    const withHost = path.join(dir, 'with.db');
    const sqlite = new Database(withHost);
    sqlite.exec('CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT)');
    sqlite.prepare('INSERT INTO settings VALUES (?, ?)').run('host_name', JSON.stringify('home-pc'));
    sqlite.close();
    expect(readBackupHostName(withHost)).toBe('home-pc');
    const without = path.join(dir, 'without.db');
    const empty = new Database(without);
    empty.exec('CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT)');
    empty.close();
    expect(readBackupHostName(without)).toBeNull();
  });
});
