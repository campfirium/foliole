import { loadCompanionWorkspaceNodeFromDb } from '../../../../../lib/core/database/companionWorkspaceNodeRead';
import { readDiveTargetFromPort } from '../../../../../lib/core/database/diveTargets';
import { readDiveNode } from '../../../../../lib/core/nodes/dive';
import { diveTargetKey, diveTargetSchema, type DiveTarget } from '../../../../../lib/core/nodes/diveTarget';
import { runCompanionSyncMutationTask } from '../sync/mutation/companionSyncMutationRevision';

import { publishCompanionDiveTargetsChanged } from './companionDiveTargetChanges';
import { readIosCompanionDatabase, writeIosCompanionDatabase } from './iosCompanionActiveDatabase';
import { saveIosSettingWithDb } from './iosCompanionActiveDatabaseWrites';

export function loadCompanionDiveTarget(diveId: string) {
  return readIosCompanionDatabase(db => readDiveTargetFromPort(db, diveId));
}

/** `null` clears the target date; the cleared value syncs so other devices drop it too. */
export async function saveCompanionDiveTarget(diveId: string, target: DiveTarget | null) {
  const value = diveTargetSchema.nullable().parse(target);
  await runCompanionSyncMutationTask(() => writeIosCompanionDatabase(db => db.transaction(async tx => {
    const node = await loadCompanionWorkspaceNodeFromDb(tx, diveId);
    if (!node || node.deletedAt || !readDiveNode(node)) throw new Error('Dive is unavailable');
    await saveIosSettingWithDb(tx, { key: diveTargetKey(diveId), scope: 'user_space', value_json: JSON.stringify(value) });
  }), { kind: 'business' }), { kind: 'nodes', nodeIds: [] });
  publishCompanionDiveTargetsChanged();
}
