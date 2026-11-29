import { resolveDesktopSettingIdentity } from '../database/desktopSettingPolicy.js';
import { computeSyncContentHash } from '../database/syncState.js';
import { NEXT_SYNC_STATE_SEQ_SQL } from '../database/syncStateSequenceSchemaStatements.js';
import { unionSearchAliasDocuments } from '../search/searchAliasDocumentUnion.js';

import { hasCanonicalPrivateStateContentHash } from './canonicalPrivateStateContentHash.js';
import { buildCanonicalSettingSyncPayload } from './canonicalPrivateStatePayload.js';
import type { DbPort } from './dbPort.js';
import type { SyncObjectPayloadApplyOptions } from './syncObjectLearningPayloadExecutor.js';
import { asObject, text } from './syncObjectPayloadValues.js';
import { applySettingObject } from './syncObjectPrivateStatePayloadExecutor.js';
import type { SyncObjectRecord } from './syncObjectRecord.js';

const SEARCH_ALIASES = resolveDesktopSettingIdentity('search_aliases_document', '')!;

/**
 * A merging join dates its own synonym list at the start of time. That keeps the group list from losing to it,
 * and tells every device that meets the two to combine them instead of picking one.
 */
export const SYNC_GROUP_MERGE_COMBINE_AT = '1970-01-01T00:00:00.000Z';

export const SYNC_GROUP_MERGE_SEARCH_ALIASES_STATEMENT = {
  sql: `UPDATE sync_object_state SET updated_at = ?
    WHERE object_type = 'setting' AND object_id = ? AND deleted_at IS NULL`,
  params: [SYNC_GROUP_MERGE_COMBINE_AT, SEARCH_ALIASES.objectId]
};

type CombineOptions = SyncObjectPayloadApplyOptions & {
  onPayloadAppliedInTransaction?: (port: DbPort, record: SyncObjectRecord) => Promise<void> | void;
};

interface LocalState { [key: string]: unknown; content_hash: string; updated_at: string; value_json: string }

/** Returns the applied id once the combined list is written, or null when the usual newer-wins rule applies. */
export async function combineMergedSearchAliases(
  port: DbPort, record: SyncObjectRecord, options: CombineOptions
) {
  if (record.object_type !== 'setting' || record.object_id !== SEARCH_ALIASES.objectId || record.deleted_at) return null;
  const [local] = await port.query<LocalState>(`SELECT state.content_hash, state.updated_at, setting.value_json
    FROM sync_object_state state JOIN setting_records setting
      ON setting.key = ? AND setting.scope = ? AND setting.platform = ? AND setting.form_factor = ?
      AND setting.host_name = ?
    WHERE state.object_type = 'setting' AND state.object_id = ? AND state.deleted_at IS NULL`,
  ['search_aliases_document', SEARCH_ALIASES.scope, SEARCH_ALIASES.platform, SEARCH_ALIASES.formFactor,
    SEARCH_ALIASES.hostName, SEARCH_ALIASES.objectId]);
  if (!local || local.content_hash === record.content_hash || !hasCanonicalPrivateStateContentHash(record)) return null;
  const localIsJoining = local.updated_at === SYNC_GROUP_MERGE_COMBINE_AT;
  const incomingIsJoining = record.updated_at === SYNC_GROUP_MERGE_COMBINE_AT;
  if (!localIsJoining && !incomingIsJoining) return null;
  // The same base on both sides gives the same bytes: the group list first, else the smaller hash.
  const localFirst = localIsJoining === incomingIsJoining ? local.content_hash < record.content_hash : incomingIsJoining;
  const payload = asObject(record);
  const mine = documentText(local.value_json);
  const theirs = documentText(text(payload.value_json));
  const combined = combine(localFirst ? mine : theirs, localFirst ? theirs : mine);
  if (combined === null) return null;
  const after = Math.max(Date.parse(local.updated_at), Date.parse(record.updated_at)) + 1;
  const next = buildCanonicalSettingSyncPayload({ host_name: SEARCH_ALIASES.hostName, key: 'search_aliases_document',
    form_factor: SEARCH_ALIASES.formFactor, platform: SEARCH_ALIASES.platform, scope: SEARCH_ALIASES.scope,
    value_json: JSON.stringify({ version: 1, text: combined }) });
  const written: SyncObjectRecord = { ...record, content_hash: computeSyncContentHash('setting', next),
    payload_json: JSON.stringify(next), updated_at: new Date(Math.max(Date.now(), after)).toISOString() };
  await applySettingObject(port, written, options.hostName === undefined ? {} : { hostName: options.hostName });
  await port.run(`UPDATE sync_object_state SET state_seq = ${NEXT_SYNC_STATE_SEQ_SQL}, content_hash = ?,
      updated_at = ?, last_modified_by_host_name = ?, sync_dirty = 1
    WHERE object_type = 'setting' AND object_id = ?`,
  [written.content_hash, written.updated_at, options.hostName ?? 'sync-remote', SEARCH_ALIASES.objectId]);
  await options.onPayloadAppliedInTransaction?.(port, written);
  return `setting:${written.object_id}`;
}

function documentText(valueJson: string | null) {
  try {
    const value = JSON.parse(valueJson ?? 'null') as { version?: unknown; text?: unknown } | null;
    return value?.version === 1 && typeof value.text === 'string' ? value.text : null;
  } catch {
    return null;
  }
}

function combine(base: string | null, other: string | null) {
  if (base === null || other === null) return null;
  try {
    return unionSearchAliasDocuments(base, other);
  } catch {
    return null;
  }
}
