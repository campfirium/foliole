import type { NativeSyncNodeRecord } from '../../platform/nativeSyncContract.js';

import type { DbPort } from './dbPort.js';
import { loadSyncNodeAncestorGraph } from './syncNodeAncestorGraph.js';
import { isStoredAncestorVersion, loadRetainedSyncNodeVersionFact } from './syncNodeGraph.js';
import { arraySyncNodeRecordSource } from './syncNodeRecordSource.js';
import { recordTopicConflictAlternatives } from './topicAlternativeConflict.js';
import { mainSelectionId } from './topicTextConflictMetadata.js';

/**
 * A conflict whose result was trashed kept no pending alternative. Once the merge brings that result back,
 * the body that lost has to wait for the user like any other conflict.
 */
export async function keepMergedTrashLosingText(
  db: DbPort, trashed: NativeSyncNodeRecord, mine: string, settle: boolean
) {
  const parentIds = trashed.parent_version_ids ?? [];
  if (trashed.snapshot.kind !== 'topic' || parentIds.length < 2) return;
  let joinsMine = false;
  for (const parentId of parentIds) joinsMine ||= await isStoredAncestorVersion(db, mine, parentId);
  if (!joinsMine) return;
  const shown = trashed.body_text ?? trashed.snapshot.content ?? '';
  const parents: NativeSyncNodeRecord[] = [];
  let winner: NativeSyncNodeRecord | undefined;
  for (const parentId of parentIds) {
    const parent = await loadRetainedSyncNodeVersionFact(db, parentId);
    if (!parent) continue;
    if (!winner && mainSelectionId(parent) === trashed.snapshot.text_selection?.version_id) {
      winner = { ...parent, body_text: shown };
      parents.push(winner);
    } else if (parent.body_text !== null) {
      parents.push(parent);
    }
  }
  if (!winner) return;
  const graph = await loadSyncNodeAncestorGraph(db, parents.map((parent) => parent.version_id!));
  await recordTopicConflictAlternatives(db, arraySyncNodeRecordSource(parents), winner,
    new Date().toISOString(), graph, settle);
}
