import { INSERT_REVIEW_EVENT_SQL } from '../../../../../lib/core/database/reviewLogRecord';
import { readNodeSchedulerWithDb, recomputeNodeReviewWithDb }
  from '../../../../../lib/core/database/reviewProjection';
import { readStoredReviewCardWithDb } from '../../../../../lib/core/database/storedReviewCard';
import { nextReadingOrderAtWithDb, type ReadingProfileColumns } from '../../../../../lib/core/review/readingHistoryOrder';
import { requireReviewInstant } from '../../../../../lib/core/review/reviewTimestamp';
import type { ReviewTrainingModel } from '../../../../../lib/core/review/trainingModel';
import type { DbPort } from '../../../../../lib/core/sync/dbPort';
import { identityReviewRowSchema, REVIEW_FACT_COLUMNS } from '../../../../../lib/core/sync/syncFactRowSchemas';
import { writeNodeReadingObject, writeNodeReviewObject } from '../../../../../lib/core/sync/syncObjectLearningPayloadExecutor';
import { applyNodeOpenStateObject } from '../../../../../lib/core/sync/syncObjectOpenStatePayloadExecutor';
import { createCompanionUuid } from '../../companionUuid';
import { writeCompanionPdfTextPosition, type CompanionPdfPageUpdate } from '../reading/saveCompanionPdfTextPosition';

import { recordCompanionTopicDailyCount } from './companionTopicDailyCounts';
import { writeIosCompanionDatabase } from './iosCompanionActiveDatabase';
import { getIosCompanionDatabaseOwner } from './iosCompanionDatabaseBootstrap';
import {
  iosCompanionContentHash,
  iosCompanionHostName,
  markIosCompanionMutation
} from './iosCompanionMutationState';

export function saveIosSetting(args: {
  form_factor?: string; key: string; platform?: string; scope?: string; value_json: string;
}) {
  return writeIosCompanionDatabase(db => db.transaction(tx => saveIosSettingWithDb(tx, args)), { kind: 'business' });
}

export async function saveIosSettingWithDb(tx: DbPort, args: {
  form_factor?: string; key: string; platform?: string; scope?: string; value_json: string;
}) {
  const hostName = args.scope === 'user_space' ? '*' : await iosCompanionHostName(tx);
  const formFactor = args.form_factor ?? 'phone';
  const platform = args.platform ?? getIosCompanionDatabaseOwner().platform ?? 'ios';
  const scope = args.scope ?? 'host';
  const objectId = [scope, platform, formFactor, hostName, args.key].join(':');
  const payload = { host_name: hostName, form_factor: formFactor, key: args.key, platform, scope, value_json: args.value_json };
  const contentHash = await iosCompanionContentHash(payload);
  const now = new Date().toISOString();
  await tx.run(
    'INSERT OR REPLACE INTO setting_records (key, scope, platform, form_factor, host_name, value_json, content_hash, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
    [args.key, scope, platform, formFactor, hostName, args.value_json, contentHash, now]
  );
  await mark(tx, 'setting', objectId, contentHash, now);
  return { content_hash: contentHash, object_id: objectId };
}

export function saveIosOpenState(args: { last_opened_at: string; node_id: string }) {
  return writeObject('node_open_state', args.node_id, { last_opened_at: args.last_opened_at, node_id: args.node_id }, applyNodeOpenStateObject)
    .then((result) => ({ ...result, last_opened_at: args.last_opened_at }));
}

export function saveIosReading(args: { node_id: string; reading_json: string; completedReviewDay?: string }) {
  return writeIosCompanionDatabase(db => db.transaction(tx => saveIosReadingWithDb(tx, args)), { kind: 'business' });
}

export async function saveIosReadingWithDb(tx: DbPort, args: {
  node_id: string; reading_json: string; completedReviewDay?: string;
  /** Undo and redo: the restore is a deliberate act even though it puts back an older handled time. */
  historyOrder?: boolean;
}, knownHostName?: string) {
  const input = parseObject(args.reading_json);
  const orderAt = await nextReadingOrderAtWithDb(tx, { nodeId: args.node_id, now: new Date().toISOString(),
    next: { lastHandledAt: String(input.last_handled_at ?? ''), profile: input as unknown as ReadingProfileColumns },
    ...(args.historyOrder ? { restore: true } : {}) });
  input.history_order_at = orderAt;
  const hostName = knownHostName ?? await iosCompanionHostName(tx);
  const payload: Record<string, unknown> = { ...input, host_name: hostName, node_id: args.node_id };
  const { host_name: ignoredHost, reading_position: ignoredPosition, ...hashPayload } = payload;
  void ignoredHost; void ignoredPosition;
  const result = await applyLocalObject(tx, 'node_reading', args.node_id, payload, (record) => (
    writeNodeReadingObject(tx, record, { hostName })
  ), hashPayload, orderAt, hostName);
  if (args.completedReviewDay !== undefined) {
    await recordCompanionTopicDailyCount(tx, args.completedReviewDay, args.node_id, hostName);
  }
  return result;
}

export function saveIosReview(args: { node_id: string; review_json: string; review_log_json?: string }) {
  return writeIosCompanionDatabase((db) => db.transaction(tx => saveIosReviewWithDb(tx, args)), { kind: 'business' });
}

export type LearningInputs = { hostName?: string; models?: readonly ReviewTrainingModel[] };

export async function saveIosReviewWithDb(tx: DbPort, args: { node_id: string; review_json: string; review_log_json?: string },
  known?: LearningInputs) {
  if (!args.review_log_json) {
    const payload = { ...parseObject(args.review_json), node_id: args.node_id };
    await writeNodeReviewObject(tx, { object_type: 'node_review', object_id: args.node_id,
      payload_json: JSON.stringify(payload), deleted_at: null, updated_at: new Date().toISOString(), content_hash: '' });
    return { object_id: args.node_id };
  }
  const draft = parseObject(args.review_log_json);
  const opId = typeof draft.opId === 'string' ? draft.opId : createCompanionUuid();
  const scheduler = await insertReviewLog(tx, args.node_id, opId, draft, known?.hostName);
  const shared = scheduler && known?.models ? { global: scheduler.global, models: [...known.models] } : undefined;
  const card = scheduler ? await recomputeNodeReviewWithDb(tx, args.node_id, shared, scheduler)
    : await readStoredReviewCardWithDb(tx, args.node_id);
  return { object_id: args.node_id, op_id: opId, card };
}

export function saveIosActiveViewState(args: { node_id: string | null }) {
  return writeViewState('active_node', { active_node_id: args.node_id }, async (db, _hostName, now) => {
    if (args.node_id) await db.run("INSERT OR REPLACE INTO workspace_meta (key, value, updated_at) VALUES ('active_node_id', ?, ?)", [args.node_id, now]);
    else await db.run("DELETE FROM workspace_meta WHERE key = 'active_node_id'");
  });
}

export function saveIosNodeViewState(args: { node_id: string; scroll_top: number; source?: string; pdf?: CompanionPdfPageUpdate }) {
  const payload = { node_id: args.node_id, scroll_top: Math.max(0, Math.trunc(args.scroll_top)), selection_from: null, selection_to: null, source: 'user-scroll' };
  return writeViewState(`node:${args.node_id}`, payload, async (db, hostName, now) => {
    const readingOffset = args.pdf?.nodeId === args.node_id ? args.pdf.textOffset : null;
    await db.run(`INSERT INTO node_view_state (node_id, host_name, scroll_top, reading_offset, source, updated_at)
      VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT(node_id, host_name) DO UPDATE SET
      scroll_top = excluded.scroll_top, reading_offset = COALESCE(excluded.reading_offset, node_view_state.reading_offset),
      selection_from = NULL, selection_to = NULL, source = excluded.source, updated_at = excluded.updated_at`,
      [args.node_id, hostName, payload.scroll_top, readingOffset, payload.source, now]);
    if (args.pdf) await writeCompanionPdfTextPosition(db, args.node_id, args.pdf, hostName, now);
  });
}

async function writeObject(
  objectType: string, objectId: string, payload: Record<string, unknown>,
  apply: (db: DbPort, record: LocalRecord) => Promise<unknown>
) {
  return writeIosCompanionDatabase((db) => db.transaction((tx) => applyLocalObject(
    tx, objectType, objectId, payload, (record) => apply(tx, record)
  )), { kind: 'business' });
}

async function applyLocalObject(
  db: DbPort, objectType: string, objectId: string, payload: Record<string, unknown>,
  apply: (record: LocalRecord) => Promise<unknown>, hashPayload: unknown = payload, updatedAt?: string,
  knownHostName?: string
) {
  const hostName = knownHostName ?? await iosCompanionHostName(db);
  const now = updatedAt ?? new Date().toISOString();
  const contentHash = await iosCompanionContentHash(hashPayload);
  const record = { content_hash: contentHash, deleted_at: null, object_id: objectId, object_type: objectType, payload_json: JSON.stringify(payload), updated_at: now };
  await apply(record);
  await markIosCompanionMutation({ contentHash, db, hostName, objectId, objectType, updatedAt: now });
  return { content_hash: contentHash, object_id: objectId };
}

async function writeViewState(
  key: string, payload: Record<string, unknown>, apply: (db: DbPort, hostName: string, now: string) => Promise<unknown>
) {
  return writeIosCompanionDatabase((db) => db.transaction(async (tx) => {
    const hostName = await iosCompanionHostName(tx);
    const platform = getIosCompanionDatabaseOwner().platform;
    const objectId = ['session_resume', platform, 'phone', hostName, key].join(':');
    const canonical: Record<string, unknown> = { host_name: hostName, form_factor: 'phone', key, platform, scope: 'session_resume', ...payload };
    const { source: ignored, ...hashPayload } = canonical; void ignored;
    const contentHash = await iosCompanionContentHash(hashPayload);
    const now = new Date().toISOString();
    await apply(tx, hostName, now);
    await markIosCompanionMutation({ contentHash, db: tx, hostName, objectId,
      objectType: 'view_state', skipUnchanged: true, updatedAt: now });
    return { content_hash: contentHash, object_id: objectId };
  }), { kind: 'business' });
}

async function mark(db: DbPort, objectType: string, objectId: string, contentHash: string, updatedAt: string) {
  const hostName = await iosCompanionHostName(db);
  return markIosCompanionMutation({ contentHash, db, hostName, objectId, objectType,
    skipUnchanged: objectType === 'setting', updatedAt });
}

/** Returns the scheduler read behind the inserted review, or nothing when the review was already stored. */
async function insertReviewLog(db: DbPort, nodeId: string, opId: string, draft: Record<string, unknown>, knownHostName?: string) {
  const scheduler = await readNodeSchedulerWithDb(db, nodeId);
  const row = identityReviewRowSchema.parse({
    id: createCompanionUuid(), op_id: opId, host_name: knownHostName ?? await iosCompanionHostName(db), node_id: nodeId,
    grade: draft.grade, scheduler_version: scheduler.version, reviewed_at: draft.reviewedAt,
    kind: 'review', voids_op_id: null
  });
  const [existing] = await db.query('SELECT node_id, grade, reviewed_at FROM review_log WHERE op_id = ?', [opId]);
  if (existing) {
    if (existing.node_id !== row.node_id || existing.grade !== row.grade || existing.reviewed_at !== row.reviewed_at) {
      throw new Error('review_op_mismatch');
    }
    return null;
  }
  requireReviewInstant(row.reviewed_at, opId);
  await db.run(INSERT_REVIEW_EVENT_SQL, REVIEW_FACT_COLUMNS.map(column => row[column]));
  return scheduler;
}

function parseObject(value: string) { const parsed = JSON.parse(value) as unknown; return requireObject(parsed); }
function requireObject(value: unknown) { if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Expected an object payload.'); return value as Record<string, unknown>; }
type LocalRecord = { content_hash: string; deleted_at: null; object_id: string; object_type: string; payload_json: string; updated_at: string };
