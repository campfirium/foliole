import { diveTargetKey, parseDiveTarget, type DiveTarget } from '../nodes/diveTarget.js';
import type { DbPort } from '../sync/dbPort.js';

import type { DatabaseDriver } from './driver.js';

/** Each platform writes its own record for the shared setting; the latest one wins. */
export const DIVE_TARGET_SQL = `SELECT value_json FROM setting_records
  WHERE key = ? AND scope = 'user_space' AND deleted_at IS NULL
  ORDER BY updated_at DESC, content_hash DESC LIMIT 1`;

export function readDiveTarget(driver: DatabaseDriver, diveId: string): DiveTarget | null {
  const row = driver.queryOne<{ value_json: string }>(DIVE_TARGET_SQL, [diveTargetKey(diveId)]);
  return row ? parseDiveTarget(row.value_json) : null;
}

export async function readDiveTargetFromPort(db: DbPort, diveId: string): Promise<DiveTarget | null> {
  const [row] = await db.query<{ value_json: string }>(DIVE_TARGET_SQL, [diveTargetKey(diveId)]);
  return row ? parseDiveTarget(row.value_json) : null;
}
