import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

import Database from 'better-sqlite3';

import { createCompanionDatabase } from '../../lib/core/database/companionDatabaseMigrationExecutor.js';
import { initializeDatabaseSchema } from '../../lib/core/database/migrations.js';
import type { CanonicalFact } from '../../lib/core/sync/framedSyncCanonicalManifest.js';
import { FRAMED_SYNC_PROTOCOL_VERSION } from '../../lib/core/sync/framedSyncContract.js';
import type { FramedSyncInventoryDifference } from '../../lib/core/sync/framedSyncInventory.js';
import { readFramedSyncInventory, readFramedSyncOverwriteInventory, readRequestSyncInventorySnapshot } from '../../lib/core/sync/framedSyncInventoryRead.js';
import { bindParentOrderWriterWithDbPort } from '../../lib/core/sync/parentOrderWriter.js';
import { runRequestSyncDatabaseRound } from '../../lib/core/sync/requestSyncDatabaseRound.js';
import { withRequestSyncFiles } from '../../lib/core/sync/requestSyncFiles.js';
import { applyRequestSyncObject } from '../../lib/core/sync/requestSyncObjectApply.js';
import { runRequestSyncOverwriteRound } from '../../lib/core/sync/requestSyncOverwriteRound.js';
import { writeRequestSyncSnapshot } from '../../lib/core/sync/requestSyncSnapshot.js';
import { prepareSyncGroupOverwrite, type SyncGroupOverwriteProgress } from '../../lib/core/sync/syncGroupOverwriteProgress.js';
import { receiveSyncGroupRestoreEvent } from '../../lib/core/sync/syncGroupRestoreEvents.js';
import { applySyncNodesWithDbPort } from '../../lib/core/sync/syncNodeApplyExecutor.js';
import { COMPANION_DATABASE_VERSION } from '../../lib/platform/nativeCompanionContract.js';
import { createDesktopFramedSyncFiles } from '../sync/desktopFramedSyncFiles.js';

import { createBetterSqliteDbPort } from './betterSqliteDbPort.js';
import { textBranch } from './topicTextState.testSupport.js';

export const time = '2026-09-27T12:00:00.000Z';
/** A member as production identifies it; without these, peers use their short name for every identity field. */
export interface FixtureMember {
  id: string; deviceId: string; anchor: string; libraryPath: string; platform: string; joinedAt: string;
  /** Has an identity but is not in the group yet. */
  outside?: boolean;
}

export async function restoreFixture(members?: readonly FixtureMember[]) {
  const root = await mkdtemp(path.join(os.tmpdir(), 'foliole-request-restore-'));
  const peers: RestorePeer[] = [];
  return { root, peer(id: string, join = true) {
      const peer = new RestorePeer(root, id, true, members, join); peers.push(peer); return peer;
    },
    async companionPeer(id: string, join = true) {
      const peer = new RestorePeer(root, id, false, members, join);
      peers.push(peer);
      await peer.db.transaction(db => createCompanionDatabase(db, COMPANION_DATABASE_VERSION));
      const member = members?.find(entry => entry.id === id);
      // Phone start-up binds this; without it a phone cannot record a folder order it settles itself.
      if (member) await bindParentOrderWriterWithDbPort(peer.db,
        { deviceAnchor: member.anchor, libraryPath: member.libraryPath });
      if (join) peer.join();
      peer.sqlite.prepare("INSERT OR REPLACE INTO companion_meta (key, value, updated_at) VALUES ('host_name', ?, 'now')").run(id);
      return peer;
    },
    async close() { for (const peer of peers) peer.sqlite.close(); await removeTree(root); } };
}

/** Windows can release a just-closed library file late. Retries the whole removal a few times; `rm`'s own
 * retries repeat at every directory level, so one held file would stall for minutes instead of failing. */
async function removeTree(root: string) {
  for (let attempt = 1; ; attempt++) {
    try { return await rm(root, { recursive: true, force: true }); }
    catch (error) {
      if (attempt >= 3) throw error;
      await new Promise(resolve => setTimeout(resolve, 200));
    }
  }
}

export class RestorePeer {
  sqlite: Database.Database;
  readonly file: string;
  /** The identity sync addresses this peer by. */
  readonly deviceId: string;
  constructor(readonly root: string, readonly id: string, readonly desktop = true,
    private readonly members?: readonly FixtureMember[], join = true) {
    this.deviceId = members?.find(member => member.id === id)?.deviceId ?? id;
    this.file = path.join(root, `${id}.db`);
    this.sqlite = new Database(this.file);
    if (desktop) {
      initializeDatabaseSchema(this.sqlite);
      if (join) this.join();
      else sqliteEpoch(this.sqlite, id);
    }
  }
  join() {
    const { id, deviceId, members } = this;
    this.sqlite.exec(`INSERT INTO sync_groups VALUES ('group', 'Group', 'secret', 'now', 'now');
      INSERT INTO sync_group_local_state VALUES (1, 'group', '${deviceId}', 'active', 'now');`);
    sqliteEpoch(this.sqlite, id);
    if (members) {
      const insert = this.sqlite.prepare(`INSERT INTO sync_group_devices (group_id, device_identity_key, device_anchor,
        canonical_library_path, device_name, platform, state, joined_at, updated_at)
        VALUES ('group', ?, ?, ?, ?, ?, 'active', ?, ?)`);
      for (const member of members.filter(entry => !entry.outside)) insert.run(member.deviceId, member.anchor, member.libraryPath, member.id,
        member.platform, member.joinedAt, member.joinedAt);
      return;
    }
    for (const member of ['source', 'target', 'observer']) this.sqlite.prepare(`INSERT INTO sync_group_devices
      (group_id, device_identity_key, device_anchor, canonical_library_path, device_name, platform, state, joined_at, updated_at)
      VALUES ('group', ?, ?, ?, ?, 'desktop', 'active', 'now', 'now')`).run(member, member, `/${member}`, member);
  }
  get db() { return createBetterSqliteDbPort(this.sqlite); }
  get epoch() { return String(this.sqlite.prepare('SELECT library_epoch FROM node_version_local_proof_state').pluck().get()); }
  get host() { return { files: createDesktopFramedSyncFiles(path.join(this.root, this.id)),
    readSnapshot: <T>(read: (db: ReturnType<typeof createBetterSqliteDbPort>) => Promise<T>) => this.db.transaction(read),
    write: <T>(write: (db: ReturnType<typeof createBetterSqliteDbPort>) => Promise<T>) => write(this.db) }; }
  reopen() { this.sqlite.close(); this.sqlite = new Database(this.file); }
  async seed(id: string) {
    const base = textBranch(`${id}-base`, `Original ${id}😀`, undefined, time);
    const head = textBranch(`${id}-head`, `Current ${id}中文\0`, base, time);
    await applySyncNodesWithDbPort(this.db, [base, head].map(record => ({ ...record,
      object_id: id, snapshot: { ...record.snapshot, id } })));
  }
}

const sqliteEpoch = (sqlite: Database.Database, id: string) =>
  sqlite.prepare('UPDATE node_version_local_proof_state SET library_epoch = ?').run(`${id}-epoch`);

export function event(source: RestorePeer, id: string, restoredAt = time) {
  return { group_id: 'group', restore_id: id, restored_at: restoredAt, source_device_identity_key: source.deviceId };
}
export async function prepare(source: RestorePeer, target: RestorePeer, id: string, restoredAt = time) {
  await receiveSyncGroupRestoreEvent(target.db, event(source, id, restoredAt));
  const progress = { groupId: 'group', overwriteId: id, providerDeviceId: source.deviceId,
    providerLibraryEpoch: source.epoch, receiverDeviceId: target.deviceId, receiverLibraryEpoch: id };
  await prepareSyncGroupOverwrite(target.db, progress);
  return progress;
}

export function context(progress: SyncGroupOverwriteProgress) {
  return { groupId: 'group', protocolVersion: FRAMED_SYNC_PROTOCOL_VERSION,
    senderDeviceId: progress.providerDeviceId, senderLibraryEpoch: progress.providerLibraryEpoch,
    receiverDeviceId: progress.receiverDeviceId, receiverLibraryEpoch: progress.receiverLibraryEpoch } as const;
}

export async function transfer(source: RestorePeer, target: RestorePeer, progress: SyncGroupOverwriteProgress,
  difference: FramedSyncInventoryDifference, enqueueSearchInvalidations = true, extraFacts: CanonicalFact[] = []) {
  await withRequestSyncFiles(source.host.files, async request => {
    const selected = await writeRequestSyncSnapshot(source.db, { ...difference, direction: 'local_to_remote' }, request);
    for (const fact of extraFacts) await request.writeFact(fact);
    await applyRequestSyncObject(target.db, { context: context(progress),
      peerState: { contract_version: 3, group_id: 'group', sender_device_identity_key: source.deviceId,
        library_epoch: progress.providerLibraryEpoch, proof_revision: 0, source_proof_revisions: {},
        devices: [], removals: [], restore: null }, objectType: difference.objectType, globalId: difference.globalId,
      requestId: new Uint8Array(16), ...(selected.currentVersionId ? { currentVersionId: selected.currentVersionId } : {}), enqueueSearchInvalidations, facts: () => request.readFacts(), loadBody: (_db, blob) => request.loadBody(blob) });
  });
}

export function round(source: RestorePeer, target: RestorePeer, progress: SyncGroupOverwriteProgress,
  afterObject?: () => void) {
  return runRequestSyncOverwriteRound(target.host, progress, {
    exchangeInventory: async () => ({ local: await readFramedSyncOverwriteInventory(target.db, context(progress)),
      remote: await readRequestSyncInventorySnapshot(source.db) }),
    transferObjects: async differences => {
      const results = [];
      for (const difference of differences) {
        await transfer(source, target, progress, difference);
        afterObject?.();
        results.push({ requestId: new Uint8Array(16), objectType: difference.objectType, globalId: difference.globalId, error: '' });
      }
      return results;
    }, reportObjectError: (_difference, error) => { throw error; }
  });
}

export function originals(peer: RestorePeer) {
  return ['nodes', 'node_sync_versions', 'node_sync_version_parents'].map(table =>
    peer.sqlite.prepare(`SELECT * FROM ${table} ORDER BY 1`).all());
}
export function ids(peer: RestorePeer) {
  return peer.sqlite.prepare("SELECT id FROM nodes WHERE id NOT LIKE 'special-%' ORDER BY id").all();
}

export async function requestNodeRound(source: RestorePeer, target: RestorePeer, errors?: string[]) {
  return runRequestSyncDatabaseRound({
    exchangeInventory: async () => ({
      local: (await readFramedSyncInventory(source.db)).filter(entry => entry.objectType === 'node'),
      remote: (await readFramedSyncInventory(target.db)).filter(entry => entry.objectType === 'node')
    }),
    transferObjects: async differences => {
      const results = [];
      for (const difference of differences) {
        const [sender, receiver] = difference.direction === 'local_to_remote' ? [source, target] : [target, source];
        const progress = { groupId: 'group', overwriteId: 'unused', providerDeviceId: sender.deviceId,
          providerLibraryEpoch: sender.epoch, receiverDeviceId: receiver.deviceId, receiverLibraryEpoch: receiver.epoch };
        let error = '';
        try { await transfer(sender, receiver, progress, difference, receiver.desktop); }
        catch (failure) { error = failure instanceof Error ? failure.message : String(failure); }
        results.push({ requestId: new Uint8Array(16), objectType: difference.objectType, globalId: difference.globalId, error });
      }
      return results;
    },
    reportObjectError: (_difference, error) => {
      if (errors) errors.push(error instanceof Error ? error.message : String(error));
      else throw error;
    }
  });
}
