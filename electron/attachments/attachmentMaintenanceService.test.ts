// @vitest-environment node
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { setImmediate } from 'node:timers/promises';

import { afterEach, beforeEach, expect, it, vi } from 'vitest';

let appData = '';
let fixtureRoot = '';
const parsing = vi.hoisted(() => ({ calls: 0, inventories: [] as boolean[], beforePublish: undefined as undefined | (() => void) }));
vi.mock('./attachmentReferenceWorkerClient.js', async importOriginal => {
  const actual = await importOriginal<typeof import('./attachmentReferenceWorkerClient.js')>();
  return { ...actual, runAttachmentReferenceWorker: (databasePath, publish, signal) =>
    actual.runAttachmentReferenceWorker(databasePath, async rows => {
      parsing.beforePublish?.();
      await publish(rows);
    }, signal) } as typeof actual;
});
vi.mock('../../lib/core/import/replaceArticleImageSource.js', async importOriginal => {
  const actual = await importOriginal<typeof import('../../lib/core/import/replaceArticleImageSource.js')>();
  return { ...actual, collectArticleImageStorageKeys(content: string) {
    parsing.calls++;
    return actual.collectArticleImageStorageKeys(content);
  } };
});
vi.mock('./attachmentTrashFiles.js', async importOriginal => {
  const actual = await importOriginal<typeof import('./attachmentTrashFiles.js')>();
  return { ...actual, inventoryAttachmentDirectory(directory: string) {
    parsing.inventories.push(directory.endsWith('.trash'));
    return actual.inventoryAttachmentDirectory(directory);
  } };
});
vi.mock('node:worker_threads', async importOriginal => {
  const actual = await importOriginal<typeof import('node:worker_threads')>();
  return { ...actual, Worker: class extends actual.Worker {
    constructor(url: URL, options: import('node:worker_threads').WorkerOptions) {
      // Vitest loads host sources; execute the same worker from the normal Electron compilation.
      super(url.pathname.endsWith('/attachmentReferenceWorker.js')
        ? path.resolve('dist/electron/attachments/attachmentReferenceWorker.js') : url, options);
    }
  } };
});
vi.mock('../ipc/paths.js', () => ({ resolveAppPaths: () => ({ app_data_dir: appData,
  app_cache_dir: path.join(appData, 'cache'), app_config_dir: path.join(appData, 'config'), app_log_dir: path.join(appData, 'logs') }) }));

import { closeDatabaseConnection, openDatabaseConnection, runWithDatabaseConnectionOwner } from '../database/connection.js';
import { initializeDatabase } from '../database/migrate.js';
import { softDeleteNodes, upsertNodeSnapshot } from '../database/nodeMutations.js';
import { resolveRuntimeDataPaths } from '../database/runtimeDataPaths.js';

import { withAttachmentFileLease } from './attachmentFileLease.js';
import { runDesktopAttachmentMaintenance } from './attachmentMaintenanceService.js';
import { moveAttachmentToTrash } from './attachmentTrashFiles.js';

beforeEach(() => { parsing.beforePublish = undefined; fixtureRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'attachment-maintenance-')); appData = fixtureRoot; initializeDatabase(); });
afterEach(() => { closeDatabaseConnection(); fs.rmSync(fixtureRoot, { recursive: true, force: true }); });

function file(text: string) {
  const { assetsDir } = resolveRuntimeDataPaths();
  fs.mkdirSync(assetsDir, { recursive: true });
  const key = `${createHash('sha256').update(text).digest('hex')}.png`;
  fs.writeFileSync(path.join(assetsDir, key), text);
  return key;
}

function node(id: string, content: string) {
  upsertNodeSnapshot({ nodeId: id, parentNodeId: null, kind: 'topic', title: id, isTitleManual: true,
    content, reveal: null, anchorLink: null, position: null, createdAt: '2026-09-20T00:00:00Z', updatedAt: '2026-09-20T00:00:00Z' });
}

it('waits for other database work instead of failing while it holds the connection', async () => {
  let release!: () => void;
  const competing = runWithDatabaseConnectionOwner(() => new Promise<void>(resolve => { release = resolve; }));
  const settled = Promise.resolve().then(() => runDesktopAttachmentMaintenance({ action: 'status' }))
    .then(value => ({ value }), (error: unknown) => ({ error }));
  await setImmediate();
  release();
  await competing;
  await expect(settled).resolves.toMatchObject({ value: { usedBytes: 0 } });
});

it('observes recoverable trash bodies and preserves local settings across reopened connections', async () => {
  const retained = file('retained');
  const orphan = file('orphan');
  node('recoverable', `![image](asset://${retained})`);
  softDeleteNodes({ nodeIds: ['recoverable'], deletedAt: '2026-09-20T01:00:00Z' });
  await runDesktopAttachmentMaintenance({ action: 'configure', settings: { automatic: false, observationThreshold: 1 } });
  const observed = await runDesktopAttachmentMaintenance({ action: 'observe' });
  expect(observed).toEqual({ observationComplete: true });
  expect(await runDesktopAttachmentMaintenance({ action: 'status' })).toMatchObject({ eligibleBytes: 6 });
  closeDatabaseConnection();
  initializeDatabase();
  expect(await runDesktopAttachmentMaintenance({ action: 'status' })).toMatchObject({ observationThreshold: 1, eligibleBytes: 6 });
  expect(await runDesktopAttachmentMaintenance({ action: 'delete-files', storageKeys: [orphan, retained] }))
    .toEqual({ deleted: [orphan], kept: [retained] });
  expect(fs.existsSync(path.join(resolveRuntimeDataPaths().assetsDir, orphan))).toBe(false);
  expect(fs.existsSync(path.join(resolveRuntimeDataPaths().assetsDir, retained))).toBe(true);
});

it('invalidates old orphan conclusions when the database file is replaced', async () => {
  const key = file('orphan');
  await runDesktopAttachmentMaintenance({ action: 'configure', settings: { automatic: false, observationThreshold: 1 } });
  await runDesktopAttachmentMaintenance({ action: 'observe' });
  const databasePath = openDatabaseConnection().dbPath;
  closeDatabaseConnection();
  fs.copyFileSync(databasePath, `${databasePath}.restored`);
  fs.renameSync(`${databasePath}.restored`, databasePath);
  initializeDatabase();
  const result = await runDesktopAttachmentMaintenance({ action: 'status' });
  expect(result).toMatchObject({ eligibleBytes: 0 });
  expect(fs.existsSync(path.join(resolveRuntimeDataPaths().assetsDir, key))).toBe(true);
});

it('observes owned body references after retired shared caches are removed', async () => {
  file('orphan');
  node('unreadable', 'Original body');
  openDatabaseConnection().sqlite.prepare('DELETE FROM content_blob_data').run();
  const observed = await runDesktopAttachmentMaintenance({ action: 'observe' });
  expect(observed).toEqual({ observationComplete: true });
  const status = await runDesktopAttachmentMaintenance({ action: 'status' });
  expect(status.lastObservationDay).not.toBeNull();
  expect(openDatabaseConnection().sqlite.prepare("SELECT content FROM nodes WHERE id = 'unreadable'").pluck().get())
    .toBe('Original body');
  expect(await runDesktopAttachmentMaintenance({ action: 'status' })).toMatchObject({ lastObservationDay: status.lastObservationDay });
});

it('keeps a content hash available while a copy under another extension remains', async () => {
  const { assetsDir } = resolveRuntimeDataPaths();
  const png = file('same bytes');
  const jpg = `${png.slice(0, 64)}.jpg`;
  fs.copyFileSync(path.join(assetsDir, png), path.join(assetsDir, jpg));
  node('topic', `![image](asset://${png})`);
  const available = () => openDatabaseConnection().sqlite.prepare(
    'SELECT available FROM framed_sync_resource_availability WHERE hash = ?').pluck().get(png.slice(0, 64));
  expect(await runDesktopAttachmentMaintenance({ action: 'delete-files', storageKeys: [jpg] })).toEqual({ deleted: [jpg], kept: [] });
  expect(fs.existsSync(path.join(assetsDir, jpg))).toBe(false);
  expect(available()).toBe(1);
  openDatabaseConnection().sqlite.prepare("UPDATE nodes SET content = '', body_blob_hash = NULL WHERE id = 'topic'").run();
  expect(await runDesktopAttachmentMaintenance({ action: 'delete-files', storageKeys: [png] })).toEqual({ deleted: [png], kept: [] });
  expect(available()).toBe(0);
});

it('returns files the former cleanup folder held to the attachment folder', async () => {
  const { assetsDir } = resolveRuntimeDataPaths();
  const key = file('left in the cleanup folder');
  moveAttachmentToTrash(assetsDir, key);
  expect(await runDesktopAttachmentMaintenance({ action: 'status' })).toMatchObject({ usedBytes: 26 });
  expect(fs.existsSync(path.join(assetsDir, key))).toBe(true);
  expect(fs.readdirSync(`${assetsDir}.trash`)).toEqual([]);
});

it('ignores retired transfer artifacts while retaining owned bodies and active attachment send leases', async () => {
  const owned = file('owned');
  const orphan = file('orphan');
  node('topic', `![image](asset://${owned})`);
  const { assetsDir } = resolveRuntimeDataPaths();
  const obsolete = path.join(path.dirname(openDatabaseConnection().dbPath), '..', 'SyncRequests', 'inbound', 'obsolete');
  fs.mkdirSync(obsolete, { recursive: true });
  fs.writeFileSync(path.join(obsolete, 'record.json'), 'retired transport metadata');
  const originals = openDatabaseConnection().sqlite.prepare('SELECT * FROM node_sync_versions').all();
  await runDesktopAttachmentMaintenance({ action: 'configure', settings: { automatic: false, observationThreshold: 1 } });
  await runDesktopAttachmentMaintenance({ action: 'observe' });
  expect(await runDesktopAttachmentMaintenance({ action: 'status' })).toMatchObject({ eligibleBytes: 6 });
  await withAttachmentFileLease(path.join(assetsDir, orphan), async () => {
    await expect(runDesktopAttachmentMaintenance({ action: 'delete-files', storageKeys: [orphan] })).rejects.toThrow('attachment_send_busy');
    expect(fs.readFileSync(path.join(assetsDir, orphan), 'utf8')).toBe('orphan');
  });
  expect(await runDesktopAttachmentMaintenance({ action: 'delete-files', storageKeys: [orphan] })).toEqual({ deleted: [orphan], kept: [] });
  expect(fs.readFileSync(path.join(assetsDir, owned), 'utf8')).toBe('owned');
  expect(openDatabaseConnection().sqlite.prepare('SELECT * FROM node_sync_versions').all()).toEqual(originals);
});


it('reuses unchanged observation inputs without parsing their bodies again on the main thread', async () => {
  const key = file('image used by unchanged article');
  node('unchanged', `![image](asset://${key})`);
  await runDesktopAttachmentMaintenance({ action: 'observe' });
  parsing.calls = 0;
  expect(await runDesktopAttachmentMaintenance({ action: 'observe' })).toEqual({ observationComplete: true });
  expect(await runDesktopAttachmentMaintenance({ action: 'status' })).toMatchObject({ eligibleBytes: 0 });
  expect(parsing.calls, 'unchanged observations must not reparse article bodies on the main thread').toBe(0);
});

it('retains the last complete day when foreground edits overtake a worker batch and repairs only pending inputs', async () => {
  const key = file('edited while scanning');
  node('edited', `![image](asset://${key})`);
  parsing.beforePublish = () => {
    parsing.beforePublish = undefined;
    openDatabaseConnection().sqlite.prepare("UPDATE nodes SET content='',body_blob_hash=NULL WHERE id='edited'").run();
  };
  parsing.inventories = [];
  expect(await runDesktopAttachmentMaintenance({ action: 'observe' })).toEqual({ observationComplete: false });
  // Only the aside folder is listed, to return its files; the attachment folder is not read without a complete scan.
  expect(parsing.inventories).not.toContain(false);
  expect(await runDesktopAttachmentMaintenance({ action: 'status' })).toMatchObject({ lastObservationDay: null });
  expect(openDatabaseConnection().sqlite.prepare("SELECT count(*) FROM attachment_reference_cache WHERE node_id='edited'").pluck().get()).toBe(0);
  expect(await runDesktopAttachmentMaintenance({ action: 'observe' })).toMatchObject({ observationComplete: true });
});

it('rejects a late batch when its library has been replaced', async () => {
  node('old-library', 'Old library content');
  parsing.beforePublish = () => {
    parsing.beforePublish = undefined;
    closeDatabaseConnection();
    appData = path.join(fixtureRoot, 'replacement-library');
    initializeDatabase();
  };
  await expect(runDesktopAttachmentMaintenance({ action: 'observe' })).rejects.toThrow('attachment_scan_database_replaced');
  expect(openDatabaseConnection().sqlite.prepare('SELECT count(*) FROM attachment_reference_cache').pluck().get()).toBe(0);
  expect(await runDesktopAttachmentMaintenance({ action: 'status' })).toMatchObject({ lastObservationDay: null });
});


it.each([false, true])('deletes due files during background observation only when automatic=%s', async automatic => {
  const key = file('unreferenced bytes');
  await runDesktopAttachmentMaintenance({ action: 'configure', settings: { automatic, observationThreshold: 1 } });
  expect(await runDesktopAttachmentMaintenance({ action: 'observe' })).toEqual({ observationComplete: true });
  const status = await runDesktopAttachmentMaintenance({ action: 'status' });
  expect(status).toMatchObject({ usedBytes: automatic ? 0 : 18, eligibleBytes: automatic ? 0 : 18 });
  expect(fs.existsSync(path.join(resolveRuntimeDataPaths().assetsDir, key))).toBe(!automatic);
  expect(status.lastObservationDay).not.toBeNull();
});

it('removes abandoned partial downloads but keeps resumable and recently written ones', async () => {
  const { assetsDir } = resolveRuntimeDataPaths();
  const png = file('already here');
  const hash = (digit: string) => digit.repeat(64);
  const wanted = hash('b');
  node('topic', `![image](asset://${png}) ![image](asset://${wanted}.png)`);
  const partial = (name: string, hoursAgo: number) => {
    const target = path.join(assetsDir, `.attachment-${name}.partial`);
    fs.writeFileSync(target, 'half');
    const at = new Date(Date.now() - hoursAgo * 3_600_000);
    fs.utimesSync(target, at, at);
    return target;
  };
  const abandoned = partial(hash('c'), 25);
  const superseded = partial(png.slice(0, 64), 25);
  const resumable = partial(wanted, 25);
  const recent = partial(hash('d'), 23);
  const receiverLock = path.join(assetsDir, '.attachment-receiver.lock');
  fs.writeFileSync(receiverLock, '');
  expect(await runDesktopAttachmentMaintenance({ action: 'observe' })).toEqual({ observationComplete: true });
  expect([abandoned, superseded, resumable, recent, receiverLock, path.join(assetsDir, png)].map((target) => fs.existsSync(target)))
    .toEqual([false, false, true, true, true, true]);
});
