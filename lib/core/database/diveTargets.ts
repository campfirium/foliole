import { DIVE_TARGET_KEY_PREFIX, diveTargetKey, parseDiveTarget, type DiveTarget } from '../nodes/diveTarget.js';
import type { DbPort } from '../sync/dbPort.js';

import type { DatabaseDriver, DatabaseRow } from './driver.js';

/** Each platform writes its own record for the shared setting; the latest one wins. */
export const DIVE_TARGET_SQL = `SELECT value_json FROM setting_records
  WHERE key = ? AND scope = 'user_space' AND deleted_at IS NULL
  ORDER BY updated_at DESC, content_hash DESC LIMIT 1`;

// The key range stands in for a prefix match, so the key index is used.
const DIVE_TARGETS_SQL = `SELECT key, value_json FROM setting_records
  WHERE key >= '${DIVE_TARGET_KEY_PREFIX}' AND key < 'dive_target0' AND scope = 'user_space' AND deleted_at IS NULL
  ORDER BY key, updated_at DESC, content_hash DESC`;

interface TargetRow extends DatabaseRow { key: string; value_json: string }

/** Every Dive that has a target date, by Dive id. */
export function readDiveTargets(driver: DatabaseDriver) {
  return latestTargets(driver.queryAll<TargetRow>(DIVE_TARGETS_SQL));
}

export async function readDiveTargetsFromPort(db: DbPort) {
  return latestTargets(await db.query<TargetRow>(DIVE_TARGETS_SQL));
}

function latestTargets(rows: TargetRow[]) {
  const latest = new Map<string, DiveTarget | null>();
  for (const row of rows) {
    const diveId = decodeURIComponent(row.key.slice(DIVE_TARGET_KEY_PREFIX.length));
    if (!latest.has(diveId)) latest.set(diveId, parseDiveTarget(row.value_json));
  }
  return new Map([...latest].filter((entry): entry is [string, DiveTarget] => entry[1] !== null));
}

export function readDiveTarget(driver: DatabaseDriver, diveId: string): DiveTarget | null {
  const row = driver.queryOne<{ value_json: string }>(DIVE_TARGET_SQL, [diveTargetKey(diveId)]);
  return row ? parseDiveTarget(row.value_json) : null;
}

export async function readDiveTargetFromPort(db: DbPort, diveId: string): Promise<DiveTarget | null> {
  const [row] = await db.query<{ value_json: string }>(DIVE_TARGET_SQL, [diveTargetKey(diveId)]);
  return row ? parseDiveTarget(row.value_json) : null;
}
