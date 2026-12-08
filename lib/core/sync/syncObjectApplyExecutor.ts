import type { NativeSyncObjectRecord } from '../../platform/nativeSyncContract.js';
import { TOMBSTONE_DIRECT_STATE_TYPES } from '../database/nodeChildStateSql.js';
import { computeSyncContentHash } from '../database/syncState.js';
import { NEXT_SYNC_STATE_SEQ_SQL } from '../database/syncStateSequenceSchemaStatements.js';
import { hashTextBody } from '../database/textBodyHash.js';
import { applyFeedMergedObject, isFeedMergedSyncObjectType } from '../feed/feedSyncApply.js';
import { dailyFlowFactApplyStatus } from '../flow/dailyFlowSyncApply.js';
import {
  CURRENT_READING_ORDER_SQL, readingRecordOrderKey, storedReadingOrderKey, type CurrentReadingOrderRow
} from '../review/readingHistoryOrder.js';

import { hasCanonicalExternalResourceContentHash } from './canonicalExternalResourceContentHash.js';
import { applyCurrentParentOrderRecord } from './currentParentOrderStore.js';
import type { DbPort, DbRow } from './dbPort.js';
import { readForegroundSource, shouldApplyForegroundSource } from './foregroundSource.js';
import { applyReadingResumeRecord } from './readingResumeApply.js';
import { combineMergedSearchAliases } from './syncGroupMergeSearchAliases.js';
import { keepMergedSourceRecord } from './syncGroupMergeSourceRecords.js';
import { pruneLearningRowsWithoutVisibleNodes } from './syncNodeVisibilityPruning.js';
import { applySyncObjectPayloadWithDbPort } from './syncObjectPayloadExecutor.js';
import { asObject, text } from './syncObjectPayloadValues.js';
import type { SyncObjectRecord } from './syncObjectRecord.js';
import { compareReadwiseOwnerEpoch } from './syncReadwiseOwnerOrder.js';
import { applyTopicAlternativeRecord } from './topicAlternativeApply.js';


const REMOTE_DEVICE_ID = 'sync-remote';
export const SYNC_OBJECT_APPLY_BATCH_SIZE = 25;
const STATE_OBJECT_TYPES = new Set<NativeSyncObjectRecord['object_type']>([
  'attachment',
  'external_document',
  'external_folder',
  'feed_handoff',
  'feed_item',
  'feed_item_progress',
  'feed_item_state',
  'feed_source',
  'import_source',
  'node_open_state',
  'node_reading_resume',
  'node_reading',
  'node_review',
  'topic_daily_count',
  'foreground_source',
  'daily_flow',
  'node_text_alternative',
  'parent_child_order',
  'setting',
  'watched_folder',
  'view_state'
]);

interface ExistingSyncObjectState extends DbRow {
  content_hash: string;
  deleted_at: string | null;
  updated_at: string;
}

export interface ApplySyncObjectsWithDbPortOptions {
  includeAlreadyApplied?: boolean;
  hostName?: string;
  onSkippedRecord?: (record: unknown, reason: unknown) => void;
  onPayloadAppliedInTransaction?: (port: DbPort, record: SyncObjectRecord) => Promise<void>;
}

type SyncObjectApplyStatus = 'apply' | 'already_applied' | 'stale';

export async function applySyncObjectsWithDbPort(
  port: DbPort,
  records: NativeSyncObjectRecord[],
  options: ApplySyncObjectsWithDbPortOptions = {}
) {
  const appliedIds: string[] = [];
  for (let index = 0; index < records.length; index += SYNC_OBJECT_APPLY_BATCH_SIZE) {
    const batch = records.slice(index, index + SYNC_OBJECT_APPLY_BATCH_SIZE);
    try {
      appliedIds.push(...await applySyncObjectBatch(port, batch.map(validateSyncObjectRecord), options));
    } catch {
      appliedIds.push(...await applySyncObjectBatchWithIsolation(port, batch, options));
    }
  }
  return appliedIds;
}

export function applySyncObjectInTransaction(
  port: DbPort,
  record: NativeSyncObjectRecord,
  options: ApplySyncObjectsWithDbPortOptions = {}
) {
  return applySingleSyncObjectInTransaction(port, validateSyncObjectRecord(record), options);
}

function validateSyncObjectRecord(value: unknown): SyncObjectRecord {
  if (!isRecord(value)) throw new Error('Invalid sync object record');
  const objectType = requireString(value, 'object_type') as NativeSyncObjectRecord['object_type'];
  if (!STATE_OBJECT_TYPES.has(objectType)) throw new Error(`Unsupported sync object type: ${objectType}`);
  const deletedAt = readDeletedAt(value);
  return {
    content_hash: requireString(value, 'content_hash'),
    deleted_at: deletedAt,
    object_id: requireString(value, 'object_id'),
    object_type: objectType,
    payload_json: readPayloadJson(value, deletedAt),
    updated_at: requireString(value, 'updated_at')
  };
}

async function applySyncObjectBatch(
  port: DbPort,
  records: SyncObjectRecord[],
  options: ApplySyncObjectsWithDbPortOptions
) {
  return await port.transaction(async (tx) => {
    const appliedIds: string[] = [];
    for (const record of records) {
      const appliedId = await applySingleSyncObjectInTransaction(tx, record, options);
      if (appliedId) appliedIds.push(appliedId);
    }
    if (appliedIds.some((id) => id.startsWith('node_reading:') || id.startsWith('node_review:'))) {
      await pruneLearningRowsWithoutVisibleNodes(tx);
    }
    return appliedIds;
  });
}

async function applySyncObjectBatchWithIsolation(
  port: DbPort,
  records: NativeSyncObjectRecord[],
  options: ApplySyncObjectsWithDbPortOptions
) {
  const appliedIds: string[] = [];
  for (const record of records) {
    try {
      appliedIds.push(...await applySyncObjectBatch(port, [validateSyncObjectRecord(record)], options));
    } catch (error) {
      options.onSkippedRecord?.(record, error);
    }
  }
  return appliedIds;
}

async function applySingleSyncObjectInTransaction(
  port: DbPort,
  record: SyncObjectRecord,
  options: ApplySyncObjectsWithDbPortOptions
) {
  if (record.object_type === 'node_text_alternative') return applyTopicAlternativeRecord(port, record);
  if (record.object_type === 'parent_child_order') {
    const changed = await applyCurrentParentOrderRecord(port, record);
    return changed || options.includeAlreadyApplied ? `parent_child_order:${record.object_id}` : null;
  }
  if (TOMBSTONE_DIRECT_STATE_TYPES.some(type => type === record.object_type) &&
      (await port.query('SELECT 1 FROM node_sync_tombstones WHERE node_id = ?', [record.object_id])).length) return null;
  if (record.object_type === 'node_reading_resume') {
    const merged = await applyReadingResumeRecord(port, record);
    if (merged) await upsertAppliedSyncObjectState(port, merged);
    return merged || options.includeAlreadyApplied ? `node_reading_resume:${record.object_id}` : null;
  }
  if (isFeedMergedSyncObjectType(record.object_type)) {
    const merged = await applyFeedMergedObject(port, record);
    if (merged) await upsertAppliedSyncObjectState(port, merged);
    return merged || options.includeAlreadyApplied ? `${record.object_type}:${record.object_id}` : null;
  }
  const combined = await combineMergedSearchAliases(port, record, options);
  if (combined) return combined;
  if (await keepMergedSourceRecord(port, record, options.hostName)) return null;
  const status = await getSyncObjectApplyStatus(port, record);
  if (status === 'already_applied') {
    await restoreMissingExternalBody(port, record);
    return options.includeAlreadyApplied ? `${record.object_type}:${record.object_id}` : null;
  }
  if (status === 'stale') return null;
  const appliedPayload = await applySyncObjectPayloadWithDbPort(
    port,
    record,
    options.hostName === undefined ? {} : { hostName: options.hostName }
  );
  if (appliedPayload === false) return null;
  await options.onPayloadAppliedInTransaction?.(port, record);
  const applied = record.object_type === 'foreground_source'
    ? { ...record, content_hash: computeSyncContentHash('foreground_source', await readForegroundSource(port, record.object_id)) }
    : record;
  await upsertAppliedSyncObjectState(port, applied);
  return `${record.object_type}:${record.object_id}`;
}

async function restoreMissingExternalBody(port: DbPort, record: SyncObjectRecord) {
  if (record.object_type !== 'external_document' || record.deleted_at) return;
  const payload = asObject(record);
  const content = text(payload.content);
  const hash = text(payload.body_blob_hash);
  if (content === null || hash === null) return;
  if (!hasCanonicalExternalResourceContentHash(record) || hashTextBody(content) !== hash) {
    throw new Error('framed_sync_external_document_body_invalid');
  }
  const [current] = await port.query<{ content: string; body_blob_hash: string | null }>(
    'SELECT content, body_blob_hash FROM external_documents WHERE document_id = ?', [record.object_id]);
  if (!current || current.body_blob_hash !== hash || current.content === content) return;
  if (current.content !== '') throw new Error('external_document_body_contradictory');
  await port.run('UPDATE external_documents SET content = ? WHERE document_id = ? AND body_blob_hash = ?',
    [content, record.object_id, hash]);
}

export async function upsertAppliedSyncObjectState(port: DbPort, record: SyncObjectRecord) {
  await port.run(
    `INSERT INTO sync_object_state (` +
    `object_type, object_id, state_seq, content_hash, last_modified_by_host_name, updated_at, sync_dirty, deleted_at` +
    `) VALUES (?, ?, ${NEXT_SYNC_STATE_SEQ_SQL}, ?, ?, ?, 0, ?) ` +
    `ON CONFLICT(object_type, object_id) DO UPDATE SET ` +
    `state_seq = excluded.state_seq, content_hash = excluded.content_hash, ` +
    `last_modified_by_host_name = excluded.last_modified_by_host_name, updated_at = excluded.updated_at, ` +
    `sync_dirty = excluded.sync_dirty, deleted_at = excluded.deleted_at`,
    [record.object_type, record.object_id, record.content_hash, REMOTE_DEVICE_ID, record.updated_at, record.deleted_at]
  );
}

async function getSyncObjectApplyStatus(port: DbPort, record: SyncObjectRecord): Promise<SyncObjectApplyStatus> {
  if (record.object_type === 'daily_flow') return dailyFlowFactApplyStatus(port, record);
  if (record.object_type === 'node_reading') return nodeReadingApplyStatus(port, record);
  const current = (await port.query<ExistingSyncObjectState>(
    'SELECT content_hash, deleted_at, updated_at FROM sync_object_state WHERE object_type = ? AND object_id = ?',
    [record.object_type, record.object_id]
  ))[0];
  if (record.object_type === 'foreground_source') {
    return await shouldApplyForegroundSource(port, record) ? 'apply' : 'already_applied';
  }
  if (!current) return 'apply';
  if (current.content_hash === record.content_hash && current.deleted_at === record.deleted_at) return 'already_applied';
  const ownerOrder = await compareReadwiseOwnerEpoch(port, record);
  if (ownerOrder) return ownerOrder;
  const currentKey = `${current.updated_at}\n${current.content_hash}\n${current.deleted_at ?? ''}`;
  const incomingKey = `${record.updated_at}\n${record.content_hash}\n${record.deleted_at ?? ''}`;
  return currentKey < incomingKey ? 'apply' : 'stale';
}

/** Reading records compare by one key derived from the record alone, so every peer keeps the same winner. */
async function nodeReadingApplyStatus(port: DbPort, record: SyncObjectRecord): Promise<SyncObjectApplyStatus> {
  const [stored] = await port.query<CurrentReadingOrderRow>(CURRENT_READING_ORDER_SQL, [record.object_id]);
  const currentKey = storedReadingOrderKey(stored);
  if (currentKey === null) return 'apply';
  if (stored!.state_content_hash === record.content_hash && stored!.state_deleted_at === record.deleted_at) {
    return 'already_applied';
  }
  const payload = record.deleted_at || !record.payload_json ? {} : JSON.parse(record.payload_json) as Record<string, unknown>;
  const incomingKey = readingRecordOrderKey({ contentHash: record.content_hash, deletedAt: record.deleted_at,
    historyOrderAt: stringOrNull(payload.history_order_at), lastHandledAt: stringOrNull(payload.last_handled_at),
    updatedAt: record.updated_at });
  return currentKey < incomingKey ? 'apply' : 'stale';
}

function stringOrNull(value: unknown) {
  return typeof value === 'string' && value !== '' ? value : null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function requireString(raw: Record<string, unknown>, key: keyof NativeSyncObjectRecord) {
  const value = raw[key];
  if (typeof value !== 'string' || value.trim() === '') throw new Error(`Invalid sync object ${key}`);
  return value;
}

function readDeletedAt(raw: Record<string, unknown>) {
  if (!Object.hasOwn(raw, 'deleted_at')) throw new Error('Invalid sync object deleted_at');
  const value = raw.deleted_at;
  if (value === null) return null;
  if (typeof value !== 'string' || value.trim() === '') throw new Error('Invalid sync object deleted_at');
  return value;
}

function readPayloadJson(raw: Record<string, unknown>, deletedAt: string | null) {
  if (!Object.hasOwn(raw, 'payload_json')) throw new Error('Invalid sync object payload_json');
  const value = raw.payload_json;
  if (value === null) {
    if (deletedAt === null) throw new Error('Invalid sync object payload_json');
    return null;
  }
  if (typeof value !== 'string' || value.trim() === '') throw new Error('Invalid sync object payload_json');
  return value;
}
