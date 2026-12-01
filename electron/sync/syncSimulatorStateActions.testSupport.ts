// Settings, imports and lists, written the way each host writes them.
import { vi } from 'vitest';

import { parseReviewSchedulerSettingsRow, REVIEW_SCHEDULER_SETTINGS_SQL } from '../../lib/core/database/reviewProjection.js';
import { mergeReviewSchedulerSettingsPatch, normalizeReviewSchedulerSettings } from '../../lib/core/review/settings.js';
import { parseSearchAliasDocument } from '../../lib/core/search/searchAliasDocument.js';
import { persistCompanionImportedTextWithDb } from '../../src/shared/platform/companion/runtime/companionImportedText.js';
import { saveIosSettingWithDb } from '../../src/shared/platform/companion/runtime/iosCompanionActiveDatabaseWrites.js';
import { addAgentControlVirtualFolderItems, createAgentControlVirtualFolder }
  from '../agentControl/agentControlVirtualFolderMutations.js';
import { openDatabaseConnection } from '../database/connection.js';
import { addDiveSources, createDive, listDives } from '../database/diveRepository.js';
import { runPreparedImport } from '../database/importPipeline.js';
import { flushAllDirtyNodeSyncVersions } from '../database/nodeMutations.js';
import { ensureReadwiseRemoteSource, loadReadwiseRemoteSource } from '../database/readwiseRemoteIdentity.js';
import { saveJsonSetting } from '../database/settingsStore.js';
import { buildPreparedImportRecord } from '../ipc/importPreparedRecord.js';
import { saveReviewSchedulerSettings } from '../reviewSchedulerSettings.js';

import { asDesktop } from './syncDesktopSwitch.testSupport.js';
import { usePhone } from './syncSimulatorMembers.testSupport.js';
import type { SimDevice } from './syncSimulatorWorld.testSupport.js';

async function onDesktop<T>(device: SimDevice, write: () => T) {
  let result: T | undefined;
  await asDesktop(device.peer, () => { result = write(); flushAllDirtyNodeSyncVersions(); });
  return result as T;
}

/** What this device reads: a computer its materialized settings, a phone the synced record. */
export function readSetting(device: SimDevice, key: string) {
  const value = device.peer.sqlite.prepare(device.desktop ? 'SELECT value FROM settings WHERE key = ?'
    : 'SELECT value_json FROM setting_records WHERE key = ? AND deleted_at IS NULL').pluck().get(key) as string | undefined;
  return value ? JSON.parse(value) as Record<string, unknown> : null;
}

export const synonymDocument = (device: SimDevice) =>
  (readSetting(device, 'search_aliases_document') as { text: string } | null)?.text ?? '';

/** The synonym file is only edited on a computer; its mirror saves the parsed text. */
export const saveSynonyms = (device: SimDevice, text: string, at: string) => onDesktop(device, () => {
  saveJsonSetting('search_aliases_document', { version: 1, text: parseSearchAliasDocument(text).text }, at);
});

/** Connects a Readwise account, which gives the library its identity; false when it already has one. */
export const setUpReadwise = (device: SimDevice, at: string) => onDesktop(device, () => {
  if (loadReadwiseRemoteSource()) return false;
  ensureReadwiseRemoteSource(false, at);
  return true;
});

/** Saves the retention and says whether the value this device schedules with changed. */
export async function saveRetention(device: SimDevice, desiredRetention: number, at: string) {
  const row = device.peer.sqlite.prepare(REVIEW_SCHEDULER_SETTINGS_SQL).get() as { value_json: string } | undefined;
  const changed = parseReviewSchedulerSettingsRow(row).desiredRetention !== desiredRetention;
  if (device.desktop) {
    await onDesktop(device, () => { saveReviewSchedulerSettings({ desiredRetention, updatedAt: at }); });
    return changed;
  }
  usePhone(device);
  await device.peer.db.transaction(async db => {
    const [row] = await db.query<{ value_json: string }>(REVIEW_SCHEDULER_SETTINGS_SQL);
    const current = normalizeReviewSchedulerSettings(row ? JSON.parse(row.value_json) : null);
    await saveIosSettingWithDb(db, { key: 'review_scheduler_settings', scope: 'user_space',
      value_json: JSON.stringify(mergeReviewSchedulerSettingsPatch(current, { desiredRetention, updatedAt: at })) });
  });
  return changed;
}

/** Imports a text file titled `title` into a folder and returns what the import recorded. */
export async function importTextFile(device: SimDevice, title: string, body: string, parentNodeId: string, at: string,
  nodeUuid: `${string}-${string}-${string}-${string}-${string}`) {
  const path = `/sim/${title}.md`;
  const prepared = buildPreparedImportRecord({ filePath: path, kind: 'markdown', sourceName: `${title}.md` },
    { content: `# ${title}\n\n${body}`, importedAt: at, sourceLocator: path, targetParentNodeId: parentNodeId,
      titleStrategy: 'heading' });
  if (device.desktop) {
    const record = await onDesktop(device, () => runPreparedImport(prepared));
    return { nodeId: record.nodeId!, fingerprint: prepared.sourceFingerprint };
  }
  usePhone(device);
  // The phone names imported nodes with the global generator, which the seed does not drive.
  const named = vi.spyOn(globalThis.crypto, 'randomUUID').mockReturnValueOnce(nodeUuid);
  try {
    const node = await device.peer.db.transaction(db => persistCompanionImportedTextWithDb(db, prepared, parentNodeId));
    return { nodeId: node.id, fingerprint: prepared.sourceFingerprint };
  } finally { named.mockRestore(); }
}

export type ListKind = 'dive' | 'index';

/** Adds sources to a Dive or a manual index, creating one first when the computer has none. */
export const addToList = (device: SimDevice, kind: ListKind, title: string, sourceIds: string[]) =>
  onDesktop(device, () => {
    const { sqlite, driver } = openDatabaseConnection();
    if (kind === 'dive') {
      const [dive] = listDives(sqlite);
      return dive ? addDiveSources(sqlite, dive.id, sourceIds).id : createDive(sqlite, title, sourceIds).id;
    }
    const existing = driver.queryOne<{ id: string }>(`SELECT id FROM nodes WHERE parent_id = 'special-virtual-root'
      AND virtual_filter IS NOT NULL AND deleted_at IS NULL ORDER BY id LIMIT 1`);
    const folderId = existing?.id ?? createAgentControlVirtualFolder({ title }).folder_id;
    addAgentControlVirtualFolderItems({ folderId, materialIds: sourceIds });
    return folderId;
  });
