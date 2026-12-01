import type { NativeSyncNodeRecord } from '../../platform/nativeSyncContract.js';

import type { DbPort } from './dbPort.js';
import { loadAncestorMetadata, type SyncNodeAncestorGraph } from './syncNodeAncestorGraph.js';
import { loadMergeBaseCandidates } from './syncNodeGraph.js';
import { selectNodeOperationValue } from './syncNodeOperationValue.js';
import type { SyncNodeRecordMetadata } from './syncNodeRecordSource.js';
import { TOPIC_COMPARED_FIELDS as COMPARED, TOPIC_FIELD_GROUPS as GROUPS } from './topicMergedFields.js';
import { applyTypedTitle, collectTypedTitles, type TopicMergedValue } from './topicTitleMerge.js';

export type TopicMergedValues = ReadonlyArray<TopicMergedValue>;

function groupValues(read: (name: string) => unknown) {
  return GROUPS.map(group => JSON.stringify(group.compared.map(name => read(name) ?? null)));
}

function recordValues(record: SyncNodeRecordMetadata) {
  const snapshot = record.snapshot as unknown as Record<string, unknown>;
  return groupValues(name => snapshot[name]);
}

export function startTopicMergedValues(local: SyncNodeRecordMetadata): TopicMergedValues {
  return recordValues(local).map(value => ({ value, source: local }));
}

/** A group has a base only when every best common ancestor is readable and agrees on it. */
async function loadBaseValues(db: DbPort, left: SyncNodeRecordMetadata, right: SyncNodeRecordMetadata,
  graph: SyncNodeAncestorGraph) {
  const ids = await loadMergeBaseCandidates(db, left.version_id!, right.version_id!, graph);
  const rows = await loadAncestorMetadata(db, ids, graph);
  if (!rows.length || rows.length !== ids.length) return [];
  const [first, ...rest] = rows.map(row => {
    const values = JSON.parse(row.merged_fields) as unknown[];
    return groupValues(name => values[COMPARED.indexOf(name)]);
  });
  return first!.map((value, index) => rest.every(other => other[index] === value) ? value : undefined);
}

export async function mergeTopicValues(db: DbPort, current: TopicMergedValues, local: SyncNodeRecordMetadata,
  incoming: SyncNodeRecordMetadata, graph: SyncNodeAncestorGraph): Promise<TopicMergedValues> {
  const base = await loadBaseValues(db, local, incoming, graph);
  const values = recordValues(incoming);
  return current.map((entry, index) => (GROUPS[index]!.typedTitle ? collectTypedTitles : selectNodeOperationValue)(
    base[index], entry, values[index]!, incoming));
}

export function applyTopicMergedValues(snapshot: NativeSyncNodeRecord['snapshot'], merged: TopicMergedValues) {
  const target = { ...snapshot } as unknown as Record<string, unknown>;
  merged.forEach((entry, index) => {
    const { source } = entry;
    const from = source.snapshot as unknown as Record<string, unknown>;
    const group = GROUPS[index]!;
    if (group.typedTitle) return applyTypedTitle(target, entry);
    for (const name of [...group.compared, ...group.carried ?? []]) {
      if (from[name] === undefined) delete target[name];
      else target[name] = from[name];
    }
  });
  return target as unknown as NativeSyncNodeRecord['snapshot'];
}
