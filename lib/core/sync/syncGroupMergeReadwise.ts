import { resolveDesktopSettingIdentity } from '../database/desktopSettingPolicy.js';
import { WORKSPACE_SETTING_KEYS } from '../database/settingDataPolicy.js';

import { SYNC_GROUP_MERGE_COMBINE_AT } from './syncGroupMergeSearchAliases.js';

const SOURCE_MODE = 'readwise_source_mode';
const objectId = (key: string) => resolveDesktopSettingIdentity(key, '')!.objectId;

/** Shared Readwise setup a merging library gives up entirely, so the group's version is the only one. */
export const SYNC_GROUP_MERGE_READWISE_DROPPED_KEYS = WORKSPACE_SETTING_KEYS
  .filter((key) => key.startsWith('readwise_') && key !== SOURCE_MODE);

const dropped = SYNC_GROUP_MERGE_READWISE_DROPPED_KEYS;
const placeholders = dropped.map(() => '?').join(', ');
const kept = [SOURCE_MODE, ...dropped].map(objectId);

/**
 * For a group that never set up Readwise: a joining setup becomes the group's, dated at the join so it also
 * wins over the mode the group wrote at startup. A library without a setup still takes the group's mode.
 */
export function syncGroupMergeKeptReadwiseStatements(committedAt: string) {
  return [{ sql: `UPDATE sync_object_state SET updated_at = CASE WHEN EXISTS (SELECT 1 FROM setting_records
      WHERE scope = 'user_space' AND deleted_at IS NULL AND key IN (${placeholders})) THEN ? ELSE ? END
    WHERE object_type = 'setting' AND deleted_at IS NULL AND object_id IN (${kept.map(() => '?').join(', ')})`,
  params: [...dropped, committedAt, SYNC_GROUP_MERGE_COMBINE_AT, ...kept] }];
}

/**
 * Newer-wins would let a joining library switch the whole group's Readwise setup. Its setup is removed without
 * deletion records; the mode stays, dated at the start of time, because startup would otherwise write it anew.
 */
export const SYNC_GROUP_MERGE_READWISE_STATEMENTS = [
  { sql: `UPDATE sync_object_state SET updated_at = ?
    WHERE object_type = 'setting' AND object_id = ? AND deleted_at IS NULL`,
  params: [SYNC_GROUP_MERGE_COMBINE_AT, objectId(SOURCE_MODE)] },
  { sql: `DELETE FROM setting_records WHERE scope = 'user_space' AND key IN (${placeholders})`, params: dropped },
  { sql: `DELETE FROM sync_object_state WHERE object_type = 'setting' AND object_id IN (${placeholders})`,
    params: dropped.map(objectId) }
];
