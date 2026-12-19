import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';

import { nodeReadingSummary } from '../../../lib/core/nodes/nodeLearningSummary';
import { createWorkspaceNodePriorityIndex } from '../../../lib/core/nodes/workspaceNodePriorityIndex';
import type { FolderListSchedule } from '../../../lib/platform/folderListViewContract';
import {
  countFolderListMaterial,
  type FolderListFieldData,
  type FolderListTextField
} from '../../features/nodes/model/folderListFields';
import { countFolderListMemberships } from '../../features/nodes/model/folderListMemberships';
import type { Node } from '../../features/nodes/model/nodeTypes';
import {
  getCurrentReviewSchedulerSettings,
  subscribeReviewSchedulerSettings
} from '../../features/settings/model/reviewSchedulerSettings';
import { loadFolderListSchedule } from '../../shared/platform/desktop/folderListScheduleRepository';

const NO_COUNTS: ReadonlyMap<string, number> = new Map();
const NO_LABELS: ReadonlyMap<string, string> = new Map();
const NO_SCHEDULE: FolderListSchedule = {};
const NO_TRASH: string[] = [];
const readDefaultPriority = () => getCurrentReviewSchedulerSettings().pushQueue.defaultPriority;

function scheduleOnNodes(nodes: readonly Node[]): FolderListSchedule {
  return Object.fromEntries(nodes.flatMap((node) => node.reading
    ? [[node.id, { lastHandledAt: node.reading.lastHandledAt, nextAt: node.reading.nextAt }]]
    : []));
}

/** Handling a topic changes its state or read count, so either one is the signal to read the schedule again. */
function useSchedule(nodes: readonly Node[], needed: boolean) {
  const [schedule, setSchedule] = useState<FolderListSchedule>(NO_SCHEDULE);
  const version = useMemo(() => needed ? nodes.map((node) => {
    const reading = nodeReadingSummary(node);
    return `${node.id}:${reading?.state ?? ''}:${reading?.repetitionCount ?? ''}`;
  }).join('\u0000') : '', [needed, nodes]);
  useEffect(() => {
    if (!version) return;
    let active = true;
    void loadFolderListSchedule(nodes.map((node) => node.id)).then((loaded) => {
      if (active) setSchedule(loaded ?? scheduleOnNodes(nodes));
    }).catch((error: unknown) => console.warn('[folder-list] schedule read failed', error));
    return () => { active = false; };
    // `version` stands for the part of `nodes` this depends on.
  }, [version]);
  return needed ? schedule : NO_SCHEDULE;
}

/** Works out the values not stored on a listed node, and only for the fields in use. */
export function useFolderListFieldData(args: {
  fields: ReadonlySet<FolderListTextField>;
  nodeOpenStateById: FolderListFieldData['nodeOpenStateById'];
  nodes: readonly Node[];
  nodesById: Record<string, Node>;
  trashedNodeIds?: string[] | undefined;
}): FolderListFieldData {
  const { fields, nodeOpenStateById, nodes, nodesById, trashedNodeIds = NO_TRASH } = args;
  const defaultPriority = useSyncExternalStore(subscribeReviewSchedulerSettings, readDefaultPriority, readDefaultPriority);
  const needsCounts = fields.has('excerpts') || fields.has('items');
  const needsDives = fields.has('dives');
  const needsVirtuals = fields.has('virtuals');
  const needsPriorities = fields.has('priority');
  const schedule = useSchedule(nodes, fields.has('lastHandled') || fields.has('nextAt'));
  const counts = useMemo(
    () => needsCounts ? countFolderListMaterial(nodes, nodesById, trashedNodeIds) : { excerpts: NO_COUNTS, items: NO_COUNTS },
    [needsCounts, nodes, nodesById, trashedNodeIds]
  );
  const memberships = useMemo(
    () => (needsDives || needsVirtuals)
      ? countFolderListMemberships(nodes, nodesById, trashedNodeIds, { dives: needsDives, virtuals: needsVirtuals })
      : { dives: NO_LABELS, virtuals: NO_LABELS },
    [needsDives, needsVirtuals, nodes, nodesById, trashedNodeIds]
  );
  const priorities = useMemo<ReadonlyMap<string, number>>(
    () => needsPriorities ? createWorkspaceNodePriorityIndex(nodesById, defaultPriority) : NO_COUNTS,
    [defaultPriority, needsPriorities, nodesById]
  );
  return useMemo(
    () => ({ ...counts, ...memberships, nodeOpenStateById, nodesById, priorities, schedule }),
    [counts, memberships, nodeOpenStateById, nodesById, priorities, schedule]
  );
}
