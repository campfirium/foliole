// @vitest-environment node
import { mkdir, mkdtemp, readFile, readdir, rename, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';

import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { configureFolderAttachmentProfile, prepareFolderAttachmentCopy, completeFolderAttachmentCopy } from '../../../../../lib/core/database/companionFolderAttachmentWork';
import { hashTextBody } from '../../../../../lib/core/database/textBodyHash';
import type { AttachmentObservationState } from '../../../../../lib/platform/attachmentMaintenanceContract';
import { createDisplayLibrary } from '../sync/workspace-state/companionDisplaySnapshotConcurrency.testSupport';

import type { CapacitorCompanionDatabaseOwner } from './capacitorCompanionDatabaseOwner';
import { runCompanionAttachmentMaintenance } from './companionAttachmentMaintenance';
import { installCompanionAttachmentTestWorker } from './companionAttachmentWorker.testSupport';

let worker: Awaited<ReturnType<typeof installCompanionAttachmentTestWorker>>;
beforeEach(async () => { worker = await installCompanionAttachmentTestWorker(); });
afterEach(() => worker.close());
const parsing = vi.hoisted(() => ({ calls: 0 }));
vi.mock('../../../../../lib/core/import/replaceArticleImageSource', async importOriginal => {
  const actual = await importOriginal<typeof import('../../../../../lib/core/import/replaceArticleImageSource')>();
  return { ...actual, collectArticleImageStorageKeys(content: string) {
    parsing.calls++;
    return actual.collectArticleImageStorageKeys(content);
  } };
});

const runtime = vi.hoisted(() => ({ owner: null as CapacitorCompanionDatabaseOwner | null,
  files: vi.fn() }));
vi.mock('../sync/framed/companionFramedSyncFiles', () => ({ currentCompanionFramedSyncFiles: () => ({
  exclusive: async (_key: string, execute: () => Promise<unknown>) => execute()
}) }));
vi.mock('./iosCompanionDatabaseBootstrap', () => ({ getIosCompanionDatabaseOwner: () => runtime.owner }));
vi.mock('../../companionWorkspaceRuntimeRepository', () => ({ FolioleCompanionSync: { maintainAttachmentFiles: runtime.files } }));


function deferred() {
  let resolve!: () => void;
  const promise = new Promise<void>(done => { resolve = done; });
  return { promise, resolve };
}

it('does not hold the writer while inventory waits and refuses cleanup after an intervening edit', async () => {
  const library = createDisplayLibrary('android');
  runtime.owner = library.owner;
  const inventory = deferred();
  const release = deferred();
  let stateWrites = 0;
  runtime.files.mockImplementation(async ({ operation, trash }) => {
    if (operation === 'generation') return { generation: 'fixture' };
    if (operation === 'idle-partials') return { partials: [] };
    if (operation === 'read-state') return {};
    if (operation === 'write-state') { stateWrites++; return {}; }
    if (operation === 'inventory' && trash) return { files: [] };
    if (operation === 'inventory') { inventory.resolve(); await release.promise; return { files: [] }; }
    throw new Error(`Unexpected file mutation ${operation}`);
  });
  let maintenance: Promise<unknown> | undefined;
  try {
    await library.owner.open({ expectedHostName: 'fixture', now: '2026-10-19T00:00:00.000Z' });
    maintenance = runCompanionAttachmentMaintenance({ action: 'observe' });
    const outcome = maintenance.then(() => 'completed', error => String(error));
    await inventory.promise;
    const writing = library.owner.runWriter(db => db.run("INSERT INTO nodes (id,title,content,created_at,updated_at) VALUES ('edit','Edited','','now','now')"), { kind: 'business' });
    const completed = await Promise.race([writing.then(() => true), new Promise<boolean>(done => setTimeout(() => done(false), 200))]);
    release.resolve();
    await writing;
    expect(completed, 'foreground write must finish before file inventory resumes').toBe(true);
    expect(await outcome).toContain('attachment_scan_database_changed');
    expect(stateWrites).toBe(0);
  } finally { release.resolve(); await maintenance?.catch(() => undefined); await library.close(); }
});

it('allows its own availability updates while deleting multiple due files', async () => {
  const library = createDisplayLibrary('android');
  runtime.owner = library.owner;
  const keys = ['a', 'b'].map(letter => `${letter.repeat(64)}.png`);
  const moved: string[] = [];
  const removed: string[] = [];
  let state: AttachmentObservationState = { databaseGeneration: 'fixture', automatic: true,
    observationThreshold: 1, lastObservationDay: null, counts: {} };
  runtime.files.mockImplementation(async ({ operation, storageKey, trash, state: saved }) => {
    if (operation === 'generation') return { generation: 'fixture' };
    if (operation === 'idle-partials') return { partials: [] };
    if (operation === 'read-state') return { state: JSON.stringify(state) };
    if (operation === 'write-state') { state = JSON.parse(saved); return {}; }
    if (operation === 'inventory') return { files: (trash ? moved : keys.filter(key => !moved.includes(key) && !removed.includes(key)))
      .map(key => ({ storageKey: key, sizeBytes: 10 })) };
    if (operation === 'move') { moved.push(storageKey); return { available: true }; }
    if (operation === 'remove-trash') { moved.splice(moved.indexOf(storageKey), 1); removed.push(storageKey); return { available: false }; }
    throw new Error(`Unexpected operation ${operation}`);
  });
  try {
    await library.owner.open({ expectedHostName: 'fixture', now: '2026-10-19T00:00:00.000Z' });
    runtime.files.mockClear();
    expect(await runCompanionAttachmentMaintenance({ action: 'observe' })).toEqual({ observationComplete: true });
    // The aside folder, the observation, and the batch's fresh reference check.
    expect(runtime.files.mock.calls.filter(([args]) => args.operation === 'inventory').map(([args]) => args.trash))
      .toEqual([true, false, false]);
    expect(removed).toEqual(keys);
    expect(moved).toEqual([]);
    expect(await runCompanionAttachmentMaintenance({ action: 'status' })).toMatchObject({ usedBytes: 0, eligibleBytes: 0 });
    expect(state.counts).toEqual({});
  } finally { await library.close(); }
});

it.each(['new-reference', 'cancelled', 'replacement', 'file-error'] as const)(
  'rechecks references before deleting after observation state publication: %s', async mode => {
    const library = createDisplayLibrary('android');
    const replacement = mode === 'replacement' ? createDisplayLibrary('android') : undefined;
    runtime.owner = library.owner;
    const signal = new AbortController();
    const started = deferred(), release = deferred();
    const key = `${'e'.repeat(64)}.png`;
    let state: AttachmentObservationState = { databaseGeneration: 'fixture', automatic: true,
      observationThreshold: 1, lastObservationDay: null, counts: {} };
    let hold = true;
    let place: 'active' | 'trash' | 'deleted' = 'active';
    runtime.files.mockImplementation(async ({ operation, trash, state: saved }) => {
      if (operation === 'idle-partials') return { partials: [] };
      if (operation === 'generation') return { generation: runtime.owner === replacement?.owner ? 'replacement' : 'fixture' };
      if (operation === 'read-state') return { state: JSON.stringify(state) };
      if (operation === 'inventory') return { files: place === (trash ? 'trash' : 'active') ? [{ storageKey: key, sizeBytes: 10 }] : [] };
      if (operation === 'move') { place = trash ? 'trash' : 'active'; return { available: true }; }
      if (operation === 'remove-trash') { place = 'deleted'; return { available: false }; }
      if (operation !== 'write-state') throw new Error(operation);
      if (hold) {
        started.resolve();
        await release.promise;
        if (mode === 'file-error') throw new Error('state write refused');
      }
      state = JSON.parse(saved);
      return {};
    });
    let outcome: Promise<unknown> | undefined;
    try {
      await library.owner.open({ expectedHostName: 'fixture', now: '2026-10-19T00:00:00Z' });
      const observing = runCompanionAttachmentMaintenance({ action: 'observe' }, signal.signal);
      outcome = observing.catch(error => error);
      await Promise.race([started.promise, observing]);
      if (mode === 'new-reference') await library.owner.runWriter(db => db.run(
        "INSERT INTO nodes(id,title,content,body_blob_hash,created_at,updated_at) VALUES ('new','New',?,?,'now','now')",
        [`![image](asset://${key})`, hashTextBody(`![image](asset://${key})`)]), { kind: 'business' });
      if (mode === 'cancelled') signal.abort(new Error('maintenance cancelled'));
      if (replacement) {
        await library.owner.close();
        await replacement.owner.open({ expectedHostName: 'fixture', now: '2026-10-19T00:00:00Z' });
        runtime.owner = replacement.owner;
      }
      release.resolve();
      const errors = { cancelled: 'maintenance cancelled', replacement: 'database_replaced', 'file-error': 'state write refused' };
      // A reference saved meanwhile is found by the batch's fresh read, so the file is kept without an error.
      if (mode === 'new-reference') await expect(observing).resolves.toEqual({ observationComplete: true });
      else await expect(observing).rejects.toThrow(errors[mode]);
      expect(place).toBe('active');

      hold = false;
      await expect(runCompanionAttachmentMaintenance({ action: 'observe' })).resolves.toEqual({ observationComplete: true });
      // Only the run whose state never reached the disk counts the day again and deletes the due file.
      expect(place).toBe(mode === 'file-error' ? 'deleted' : 'active');
    } finally {
      release.resolve();
      await outcome;
      await replacement?.close();
      await library.close();
    }
  });

it('queues the live article again when a referenced file is missing from the inventory', async () => {
  const library = createDisplayLibrary('android');
  runtime.owner = library.owner;
  const key = `${'c'.repeat(64)}.png`;
  runtime.files.mockImplementation(async ({ operation }) => {
    if (operation === 'generation') return { generation: 'fixture' };
    if (operation === 'idle-partials') return { partials: [] };
    if (operation === 'read-state' || operation === 'write-state') return {};
    if (operation === 'inventory') return { files: [] };
    throw new Error(`Unexpected operation ${operation}`);
  });
  try {
    await library.owner.open({ expectedHostName: 'fixture', now: '2026-10-19T00:00:00.000Z' });
    await library.owner.runWriter(async db => {
      await db.run(`INSERT INTO nodes (id,title,content,created_at,updated_at) VALUES ('live','Live','![image](asset://${key})','now','now')`);
      await db.run("UPDATE nodes SET body_blob_hash=? WHERE id='live'", [hashTextBody(`![image](asset://${key})`)]);
      await db.run('DELETE FROM attachment_parse_queue');
    }, { kind: 'business' });
    await runCompanionAttachmentMaintenance({ action: 'observe' });
    expect(await library.owner.read(db => db.query('SELECT article_id FROM attachment_parse_queue'))).toEqual([{ article_id: 'live' }]);
    expect(await library.owner.read(db => db.query('SELECT available FROM framed_sync_resource_availability WHERE hash = ?',
      [key.slice(0, 64)]))).toEqual([{ available: 0 }]);
  } finally { await library.close(); }
});

it('reuses unchanged current bodies without parsing them on the UI thread', async () => {
  const library = createDisplayLibrary('ios');
  runtime.owner = library.owner;
  runtime.files.mockImplementation(async ({ operation }) => {
    if (operation === 'generation') return { generation: 'fixture' };
    if (operation === 'idle-partials') return { partials: [] };
    if (operation === 'inventory') return { files: [] };
    return {};
  });
  try {
    await library.owner.open({ expectedHostName: 'fixture', now: '2026-10-19T00:00:00Z' });
    await library.owner.runWriter(db => db.run(`INSERT INTO nodes(id,title,content,body_blob_hash,created_at,updated_at)
      VALUES ('unchanged','Unchanged','Article body',?,'now','now')`, [hashTextBody('Article body')]), { kind: 'business' });
    await runCompanionAttachmentMaintenance({ action: 'observe' });
    parsing.calls = 0;
    worker.monitor.parsed = 0;
    expect(await runCompanionAttachmentMaintenance({ action: 'observe' })).toMatchObject({ observationComplete: true });
    expect(parsing.calls).toBe(0);
    expect(worker.monitor.parsed).toBe(0);
  } finally { await library.close(); }
});

it.each(['unreferenced', 'mounted', 'failed'])('records only a successful genuine deletion: %s', async mode => {
  const library = createDisplayLibrary('android');
  runtime.owner = library.owner;
  // mkdtemp does not create parents, and a fresh checkout has no task artifact directory yet.
  await mkdir(path.resolve('.tmp/artifacts/T692'), { recursive: true });
  const root = await mkdtemp(path.resolve('.tmp/artifacts/T692/maintenance-delete-'));
  const key = `${'d'.repeat(64)}.png`;
  const folder = (trash: boolean) => path.join(root, trash ? 'trash' : 'active');
  await mkdir(folder(false)); await mkdir(folder(true));
  await writeFile(path.join(folder(false), key), 'original');
  runtime.files.mockImplementation(async ({ operation, trash, storageKey }) => {
    if (operation === 'generation') return { generation: 'fixture' };
    if (operation === 'idle-partials') return { partials: [] };
    if (operation === 'read-state' || operation === 'write-state') return {};
    if (operation === 'inventory') return { files: (await readdir(folder(Boolean(trash)))).map(name => ({ storageKey: name, sizeBytes: 8 })) };
    if (operation === 'move') {
      await rename(path.join(folder(!trash), storageKey), path.join(folder(Boolean(trash)), storageKey));
      return { available: true };
    }
    if (operation === 'remove-trash') {
      if (mode === 'failed') throw new Error('source delete refused');
      await rm(path.join(folder(true), storageKey)); return { available: false };
    }
    throw new Error(`Unexpected operation ${operation}`);
  });
  try {
    await library.owner.open({ expectedHostName: 'fixture', now: '2026-11-04T00:00:00Z' });
    await library.owner.runWriter(async db => {
      await configureFolderAttachmentProfile(db, 'profile');
      if (mode === 'mounted') await db.run(`INSERT INTO nodes(id,title,content,resource_references,created_at,updated_at)
        VALUES ('mounted','Mounted','',?,'now','now')`, [JSON.stringify([{ storage_key: key, role: 'reference', original_name: null }])]);
      if (mode === 'failed') { await prepareFolderAttachmentCopy(db, key); await completeFolderAttachmentCopy(db, key); }
    }, { kind: 'business' });
    const result = await runCompanionAttachmentMaintenance({ action: 'delete-files', storageKeys: [key] });
    expect(result).toEqual(mode === 'unreferenced' ? { deleted: [key], kept: [] } : { deleted: [], kept: [key] });
    if (mode === 'failed') expect(await readFile(path.join(folder(true), key), 'utf8')).toBe('original');
    const rows = await library.owner.read(db => db.query('SELECT stage,action FROM folder_attachment_work ORDER BY stage'));
    expect(rows).toEqual(mode === 'mounted' ? [] : mode === 'failed'
      ? [{ stage: 'backup', action: 'copy' }, { stage: 'source', action: 'delete' }]
      : [{ stage: 'backup', action: 'delete' }]);
  } finally { await library.close(); await rm(root, { recursive: true, force: true }); }
});
