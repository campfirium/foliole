import { isReadingState } from '../review/readingState.js';

import type { DbPort } from './dbPort.js';
import type { DbStatement } from './dbStatements.js';
import { asObject, integer, numberOrNull, text } from './syncObjectPayloadValues.js';
import type { SyncObjectRecord } from './syncObjectRecord.js';


export interface SyncObjectPayloadApplyOptions {
  hostName?: string;
}

export async function applyNodeReadingObject(
  port: DbPort,
  record: SyncObjectRecord,
  options: SyncObjectPayloadApplyOptions = {}
) {
  // Ordering is settled by the sync state comparison before a record reaches here.
  return writeNodeReadingObject(port, record, options);
}

/** Writes an accepted reading record; local commits do not undergo remote conflict arbitration. */
export async function writeNodeReadingObject(
  port: DbPort,
  record: SyncObjectRecord,
  options: SyncObjectPayloadApplyOptions = {}
) {
  for (const statement of nodeReadingWriteStatements(record, options)) await port.run(statement.sql, statement.params);
}

/** The statements of `writeNodeReadingObject`, for writers that send many records in one batch. */
export function nodeReadingWriteStatements(record: SyncObjectRecord, options: SyncObjectPayloadApplyOptions = {}): DbStatement[] {
  if (record.deleted_at) {
    return ['node_reading', 'node_reading_host_state']
      .map(table => ({ sql: `DELETE FROM ${table} WHERE node_id = ?`, params: [record.object_id] }));
  }
  const position = readingPositionStatement(record, asObject(record), options.hostName);
  return [nodeReadingStatement(record), ...(position ? [position] : [])];
}

export function nodeReadingStatement(record: SyncObjectRecord): DbStatement {
  const payload = asObject(record);
  const state = text(payload.state);
  if (!isReadingState(state)) throw new Error('invalid node_reading state');
  const incomingLastHandledAt = text(payload.last_handled_at) ?? record.updated_at;
  const incomingRepetitionCount = integer(payload.repetition_count);
  return { sql:
    `INSERT INTO node_reading (node_id, interval_duration_ms, interval_growth_factor, last_handled_at, next_at, priority, repetition_count, state, history_order_at) ` +
    `VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(node_id) DO UPDATE SET interval_duration_ms = excluded.interval_duration_ms, ` +
    `interval_growth_factor = excluded.interval_growth_factor, last_handled_at = excluded.last_handled_at, next_at = excluded.next_at, ` +
    `priority = excluded.priority, repetition_count = excluded.repetition_count, state = excluded.state, ` +
    `history_order_at = excluded.history_order_at`,
    params: [record.object_id, integer(payload.interval_duration_ms), numberOrNull(payload.interval_growth_factor) ?? 1,
      incomingLastHandledAt, text(payload.next_at) ?? record.updated_at,
      numberOrNull(payload.priority) ?? 0, incomingRepetitionCount, state, text(payload.history_order_at)]
  };
}

/** Review facts own the projection; incoming legacy snapshots cannot overwrite it. */
export async function applyNodeReviewObject() {
  return false;
}

/** Writes an accepted review record without applying remote conflict arbitration. */
export async function writeNodeReviewObject(port: DbPort, record: SyncObjectRecord) {
  if (record.deleted_at) {
    await port.run('DELETE FROM node_review WHERE node_id = ?', [record.object_id]);
    return;
  }
  const payload = asObject(record);
  const incomingReps = integer(payload.reps);
  await port.run(
    `INSERT INTO node_review (node_id, due, last_review_at, state, stability, stability_fast, difficulty, elapsed_days, scheduled_days, reps, lapses) ` +
    `VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(node_id) DO UPDATE SET due = excluded.due, ` +
    `last_review_at = excluded.last_review_at, state = excluded.state, stability = excluded.stability, stability_fast = excluded.stability_fast, ` +
    `difficulty = excluded.difficulty, elapsed_days = excluded.elapsed_days, scheduled_days = excluded.scheduled_days, ` +
    `reps = excluded.reps, lapses = excluded.lapses`,
    [record.object_id, text(payload.due) ?? record.updated_at, text(payload.last_review_at), integer(payload.state),
      numberOrNull(payload.stability) ?? 0, numberOrNull(payload.stability_fast) ?? 0, numberOrNull(payload.difficulty) ?? 0, numberOrNull(payload.elapsed_days) ?? 0,
      numberOrNull(payload.scheduled_days) ?? 0, incomingReps, integer(payload.lapses)]
  );
}

function readingPositionStatement(
  record: SyncObjectRecord,
  payload: Record<string, unknown>,
  localHostName?: string
): DbStatement | null {
  if (!('reading_position' in payload)) return null;
  const payloadHostName = text(payload.host_name);
  if (!payloadHostName || payloadHostName !== localHostName) return null;
  return { sql:
    `INSERT INTO node_reading_host_state (node_id, host_name, reading_position, updated_at) VALUES (?, ?, ?, ?) ` +
    `ON CONFLICT(node_id, host_name) DO UPDATE SET reading_position = excluded.reading_position, updated_at = excluded.updated_at`,
    params: [record.object_id, localHostName, integer(payload.reading_position), record.updated_at]
  };
}
