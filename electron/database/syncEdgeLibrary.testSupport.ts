import { createHash } from 'node:crypto';
import path from 'node:path';

import type Database from 'better-sqlite3';

import type { DbPort } from '../../lib/core/sync/dbPort.js';
import { FRAMED_SYNC_PROTOCOL_VERSION } from '../../lib/core/sync/framedSyncContract.js';
import { compareFramedSyncInventories, type FramedSyncInventoryDifference } from '../../lib/core/sync/framedSyncInventory.js';
import { readFramedSyncInventory } from '../../lib/core/sync/framedSyncInventoryRead.js';
import { applyReceivedRequestSyncBatch, type StagedRequestSyncObject } from '../../lib/core/sync/requestSyncBatchApply.js';
import type { RequestSyncObjectResult } from '../../lib/core/sync/requestSyncBatchContract.js';
import { runRequestSyncDatabaseRound } from '../../lib/core/sync/requestSyncDatabaseRound.js';
import { RequestSyncFiles } from '../../lib/core/sync/requestSyncFiles.js';
import { writeRequestSyncSnapshot } from '../../lib/core/sync/requestSyncSnapshot.js';
import type { SyncGroupMemberStatePayload } from '../../lib/platform/syncGroupMemberStateContract.js';

import { materializeDesktopSettingRecord, readDesktopHostName } from './desktopSettingMaterializer.js';
import type { RestorePeer } from './requestSyncRestoreRecovery.testSupport.js';
import { copyExpanded } from './upgradeScaleFixture.testSupport.js';

/** Frozen edge library; regenerate with scripts/database/generate-sync-edge-library.mjs. */
const FIXTURE_ROOT = path.resolve('electron/database/fixtures/sync-edge-library');

export function installSyncEdgeLibrary(documentsDir: string) {
  copyExpanded(path.join(FIXTURE_ROOT, 'Documents'), documentsDir);
  return path.join(documentsDir, 'Foliole', 'Data', 'foliole.db');
}

const hash = (value: unknown) => createHash('sha256').update(String(value ?? '')).digest('hex').slice(0, 16);

export interface DigestNode {
  parent_id: string | null; content: string; bytes: number; trashed: number; [column: string]: unknown;
}

/**
 * What a user would see of the edge library, read the same way from desktop and phone libraries: bodies, answers,
 * anchors, trash state, attachment references, review facts, reading progress and position, and import source
 * records. System and virtual nodes and device-local columns are left out.
 */
export function userContentDigest(sqlite: Database.Database) {
  const rows = <T>(sql: string) => sqlite.prepare(sql).all() as T[];
  return {
    nodes: Object.fromEntries(rows<Record<string, unknown>>(`SELECT id, parent_id, kind, title, content, reveal,
        anchor_link, deleted_at IS NOT NULL AS trashed, resource_references FROM nodes
        WHERE id NOT LIKE 'special-%' AND virtual_filter IS NULL AND parent_id IS NOT 'special-virtual-root'
        ORDER BY id`)
      .map(({ id, content, ...rest }) => [String(id), { ...rest, content: hash(content),
        bytes: Buffer.byteLength(String(content)) } as DigestNode])),
    review: rows('SELECT node_id, due, state, reps, lapses FROM node_review ORDER BY node_id'),
    reviewLog: rows('SELECT op_id, node_id, grade, reviewed_at, kind FROM review_log ORDER BY op_id'),
    reading: rows('SELECT node_id, state, next_at, priority, repetition_count FROM node_reading ORDER BY node_id'),
    readingResume: rows('SELECT node_id, payload_json FROM node_reading_resume ORDER BY node_id'),
    importSources: rows(`SELECT source_fingerprint, provider, source_kind, source_name, latest_node_id, remote_provider,
      remote_document_id, remote_annotations_json, remote_import_state_json FROM import_sources ORDER BY source_fingerprint`)
  };
}

const message = (error: unknown) => error instanceof Error ? error.message : String(error);

/**
 * Deliver one batch the way a receiving device does: the sender writes each object's snapshot, the receiver applies
 * the batch in one transaction (nodes first) and replays it object by object if one object rolls it back. Only the
 * HTTP framing and encryption are left out.
 */
export async function deliverBatch(sender: RestorePeer, receiver: RestorePeer,
  differences: readonly FramedSyncInventoryDifference[], peerState?: SyncGroupMemberStatePayload) {
  const results = new Map<FramedSyncInventoryDifference, RequestSyncObjectResult>();
  const staged: (StagedRequestSyncObject & { difference: FramedSyncInventoryDifference })[] = [];
  try {
    for (const difference of differences) {
      const files = new RequestSyncFiles(sender.host.files, `requests/${crypto.randomUUID()}`);
      const header = { requestId: crypto.getRandomValues(new Uint8Array(16)), objectType: difference.objectType,
        globalId: difference.globalId, currentVersionId: '', sourceStateHash: '' };
      try {
        const entry = await sender.db.transaction(db => writeRequestSyncSnapshot(db, { ...difference, direction: 'local_to_remote' }, files));
        staged.push({ difference, files, header: { ...header, currentVersionId: entry.currentVersionId ?? '',
          sourceStateHash: entry.sharedStateHash } });
      } catch (error) {
        await files.close();
        results.set(difference, { ...header, error: message(error) });
      }
    }
    // As the desktop host does, so a synced setting also reaches the settings the computer reads.
    const objectOptions = receiver.desktop ? async (db: DbPort) => {
      const hostName = await readDesktopHostName(db);
      return { ...(hostName ? { hostName } : {}), onPayloadAppliedInTransaction: materializeDesktopSettingRecord };
    } : undefined;
    const applied = await applyReceivedRequestSyncBatch({ ...receiver.host, ...(objectOptions ? { objectOptions } : {}),
      enqueueSearchInvalidations: receiver.desktop }, {
      context: { groupId: 'group', protocolVersion: FRAMED_SYNC_PROTOCOL_VERSION,
        initiatorDeviceId: sender.deviceId, initiatorLibraryEpoch: sender.epoch,
        responderDeviceId: receiver.deviceId, responderLibraryEpoch: receiver.epoch },
      author: 'initiator',
      peerState: peerState ?? { contract_version: 3, group_id: 'group', sender_device_identity_key: sender.deviceId, library_epoch: sender.epoch,
        proof_revision: 0, source_proof_revisions: {}, devices: [], removals: [], restore: null }
    }, staged);
    staged.forEach((object, index) => results.set(object.difference, applied[index]!));
  } finally {
    await Promise.all(staged.map(object => object.files.close()));
  }
  return differences.map(difference => results.get(difference)!);
}

/** One request-sync round between two peers over every object type, collecting the errors it reports. */
export async function syncRound(left: RestorePeer, right: RestorePeer) {
  const failures: string[] = [];
  await runRequestSyncDatabaseRound({
    exchangeInventory: async () => ({ local: await readFramedSyncInventory(left.db), remote: await readFramedSyncInventory(right.db) }),
    transferObjects: async (differences) => {
      // The round hands over one direction per batch.
      const push = differences[0]?.direction === 'local_to_remote';
      return push ? deliverBatch(left, right, differences) : deliverBatch(right, left, differences);
    },
    reportObjectError: (difference, error) => { failures.push(`${difference.objectType}/${difference.globalId}: ${message(error)}`); }
  });
  return failures;
}

export async function remainingDifferences(left: RestorePeer, right: RestorePeer) {
  return compareFramedSyncInventories({ local: await readFramedSyncInventory(left.db), remote: await readFramedSyncInventory(right.db) });
}

/**
 * Sync every pair until no pair differs. A healthy group settles within `maxPasses`; failing that, or any object
 * error, is reported rather than retried forever.
 */
export async function settle(peers: RestorePeer[], maxPasses = 3) {
  const failures: string[] = [];
  for (let pass = 1; pass <= maxPasses; pass++) {
    for (let i = 0; i < peers.length; i++) {
      for (let j = i + 1; j < peers.length; j++) failures.push(...await syncRound(peers[i]!, peers[j]!));
    }
    let open = 0;
    for (let i = 0; i < peers.length; i++) {
      for (let j = i + 1; j < peers.length; j++) open += (await remainingDifferences(peers[i]!, peers[j]!)).length;
    }
    if (!open) return { failures, passes: pass, settled: true };
  }
  return { failures, passes: maxPasses, settled: false };
}
