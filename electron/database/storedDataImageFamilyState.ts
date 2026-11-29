import type { DatabaseDriver } from '../../lib/core/database/driver.js';
import { saveNodeReadingStateWithSync, type NodeReadingSyncPayload } from '../../lib/core/database/nodeReadingSyncState.js';
import type { StoredBodyFamily, StoredBodyMember } from '../../lib/core/database/storedBodyFamily.js';
import { hashTextBody } from '../../lib/core/database/textBodyHash.js';

import { readDesktopReadingResumeOffset, recordDesktopReadingResume } from './readingResume.js';

interface ViewRow extends Record<string, unknown> {
  host_name: string;
  reading_offset: number | null;
  scroll_top: number;
  selection_from: number | null;
  selection_to: number | null;
  source: string;
  updated_at: string;
}

const members = (family: StoredBodyFamily) => [family.root, ...family.parts];

function lastReadAt(driver: DatabaseDriver, nodeId: string) {
  return driver.queryOne<{ at: string | null }>(`SELECT max(at) AS at FROM (
    SELECT updated_at AS at FROM node_view_state WHERE node_id = ?
    UNION ALL SELECT last_opened_at FROM node_open_state WHERE node_id = ?)`, [nodeId, nodeId])?.at ?? '';
}

function latestViewRows(driver: DatabaseDriver, family: StoredBodyFamily) {
  const latest = new Map<string, ViewRow>();
  for (const member of members(family)) {
    const rows = driver.queryAll<ViewRow>(`SELECT host_name, reading_offset, scroll_top, selection_from,
      selection_to, source, updated_at FROM node_view_state WHERE node_id = ?`, [member.id]);
    const shift = (value: number | null) => value === null ? null : value + member.base;
    for (const row of rows) {
      const known = latest.get(row.host_name);
      if (known && known.updated_at > row.updated_at) continue;
      latest.set(row.host_name, { ...row, reading_offset: shift(row.reading_offset),
        selection_from: shift(row.selection_from), selection_to: shift(row.selection_to) });
    }
  }
  return [...latest.values()];
}

// The most recently read member wins; without any record of reading, the furthest saved position does.
function latestResumeOffset(driver: DatabaseDriver, family: StoredBodyFamily) {
  let best: { at: string; offset: number } | null = null;
  for (const member of members(family)) {
    const offset = readDesktopReadingResumeOffset(driver, member.id, hashTextBody(member.content));
    if (offset === undefined) continue;
    const at = lastReadAt(driver, member.id);
    if (!best || at >= best.at) best = { at, offset: member.base + offset };
  }
  return best?.offset;
}

function writeViewRow(driver: DatabaseDriver, nodeId: string, row: ViewRow) {
  driver.execute(`INSERT OR REPLACE INTO node_view_state
    (node_id, host_name, scroll_top, reading_offset, selection_from, selection_to, source, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)`, [nodeId, row.host_name, row.scroll_top, row.reading_offset,
    row.selection_from, row.selection_to, row.source, row.updated_at]);
}

/** Moves every member's reading position onto the joined body of the root topic. */
export function joinFamilyPositions(driver: DatabaseDriver, family: StoredBodyFamily,
  input: { hostName: string; contentHash: string }) {
  const rows = latestViewRows(driver, family);
  const offset = latestResumeOffset(driver, family);
  for (const member of members(family)) driver.execute('DELETE FROM node_view_state WHERE node_id = ?', [member.id]);
  for (const row of rows) writeViewRow(driver, family.root.id, row);
  if (offset !== undefined) {
    recordDesktopReadingResume(driver, { nodeId: family.root.id, contentHash: input.contentHash, offset,
      hostName: input.hostName, updatedAt: family.root.updatedAt });
  }
}

/** Hands the root's positions, expressed in the whole body, to the parts that now hold those places. */
export function spreadFamilyPositions(driver: DatabaseDriver, input: {
  rootId: string; contentHash: string; parts: Array<{ id: string; from: number; content: string }>;
  hostName: string; updatedAt: string;
}) {
  const partAt = (offset: number) => [...input.parts].reverse().find(part => offset >= part.from) ?? input.parts[0]!;
  const rows = driver.queryAll<ViewRow>(`SELECT host_name, reading_offset, scroll_top, selection_from,
    selection_to, source, updated_at FROM node_view_state WHERE node_id = ?`, [input.rootId]);
  for (const row of rows) {
    const part = partAt(row.reading_offset ?? row.selection_from ?? 0);
    const local = (value: number | null) => value === null
      ? null : Math.max(0, Math.min(part.content.length, value - part.from));
    writeViewRow(driver, part.id, { ...row, reading_offset: local(row.reading_offset),
      selection_from: local(row.selection_from), selection_to: local(row.selection_to) });
  }
  driver.execute('DELETE FROM node_view_state WHERE node_id = ?', [input.rootId]);
  const offset = readDesktopReadingResumeOffset(driver, input.rootId, input.contentHash);
  if (offset === undefined) return;
  const part = partAt(offset);
  recordDesktopReadingResume(driver, { nodeId: part.id, contentHash: hashTextBody(part.content),
    offset: Math.max(0, offset - part.from), hostName: input.hostName, updatedAt: input.updatedAt });
}

function readQueueState(driver: DatabaseDriver, member: StoredBodyMember) {
  return driver.queryOne<Record<string, unknown> & NodeReadingSyncPayload>(`SELECT
    r.interval_duration_ms AS intervalDurationMs, r.interval_growth_factor AS intervalGrowthFactor,
    r.last_handled_at AS lastHandledAt, r.next_at AS nextAt, r.priority, r.repetition_count AS repetitionCount,
    r.state, COALESCE((SELECT max(reading_position) FROM node_reading_host_state WHERE node_id = r.node_id), 0)
      AS readingPosition FROM node_reading r WHERE r.node_id = ?`, [member.id]);
}

/** A topic made whole again keeps the queue state of whichever member was handled last. */
export function joinFamilyQueueState(driver: DatabaseDriver, family: StoredBodyFamily, hostName: string) {
  const opened = members(family).map(member => driver.queryOne<{ at: string }>(
    'SELECT last_opened_at AS at FROM node_open_state WHERE node_id = ?', [member.id])?.at ?? '').sort().at(-1);
  if (opened) {
    driver.execute(`INSERT INTO node_open_state (node_id, last_opened_at) VALUES (?, ?)
      ON CONFLICT(node_id) DO UPDATE SET last_opened_at = excluded.last_opened_at`, [family.root.id, opened]);
  }
  let latest: { member: StoredBodyMember; reading: NodeReadingSyncPayload } | null = null;
  for (const member of members(family)) {
    const reading = readQueueState(driver, member);
    if (reading && (!latest || reading.lastHandledAt > latest.reading.lastHandledAt)) latest = { member, reading };
  }
  if (!latest || latest.member.id === family.root.id) return;
  saveNodeReadingStateWithSync(driver, { nodeId: family.root.id, hostName, reading: latest.reading,
    updatedAt: latest.reading.lastHandledAt });
}
