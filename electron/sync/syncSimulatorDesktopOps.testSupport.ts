// Each user action as a desktop performs it, through the production write functions.
import { parseStoredAnchorLink } from '../../lib/core/database/anchorLinkCodec.js';
import { readMoveParentOrder } from '../../lib/core/database/nodeMoveStructure.js';
import { openDatabaseConnection } from '../database/connection.js';
import { deleteNodesPermanently, flushAllDirtyNodeSyncVersions, moveNodes } from '../database/nodeMutations.js';
import { saveNodeReadingState } from '../database/nodeReadingState.js';
import { restoreNodesWithParents, softDeleteNodesWithParents } from '../database/nodeTrashTransitions.js';
import { createVersionedNodeSnapshot, upsertVersionedNodeContentWithAnchors } from '../database/nodeVersionedMutations.js';
import { applyReviewGrade } from '../database/reviewMutations.js';

import { asDesktop } from './syncDesktopSwitch.testSupport.js';
import type { SimActions, SimAnchorLink } from './syncSimulatorActions.testSupport.js';
import type { SimDevice } from './syncSimulatorWorld.testSupport.js';

const CARD = { due: '2026-10-02T00:00:00.000Z', last_review: null, state: 0 as const, stability: 1, difficulty: 5,
  elapsed_days: 0, scheduled_days: 1, reps: 0, lapses: 0 };

interface Snapshot {
  nodeId: string; parentNodeId: string | null; kind: string; title: string; content: string; reveal: string | null;
  createdAt: string; updatedAt: string; anchorLink?: SimAnchorLink | null;
}

const snapshot = (input: Snapshot) => ({ ...input, kind: input.kind as 'topic', isTitleManual: true,
  anchorLink: input.anchorLink ?? null, position: null });

/** A move carries the sibling order each affected folder showed and will show. */
function moveParentOrders(nodeId: string, from: string | null, to: string) {
  const { driver } = openDatabaseConnection();
  return [...new Set([from, to])].map(parentNodeId => {
    const { visibleIds } = readMoveParentOrder(driver, parentNodeId);
    const others = visibleIds.filter(id => id !== nodeId);
    return { parentNodeId, expectedChildIds: visibleIds, childIds: parentNodeId === to ? [...others, nodeId] : others };
  });
}

export function desktopActions(device: SimDevice): SimActions {
  const run = (write: () => void) => asDesktop(device.peer, () => { write(); flushAllDirtyNodeSyncVersions(); });
  return {
    create: ({ at, ...input }) => run(() => {
      createVersionedNodeSnapshot(snapshot({ ...input, createdAt: at, updatedAt: at }));
    }),
    edit: (node, content, at) => run(() => {
      upsertVersionedNodeContentWithAnchors(snapshot({ nodeId: node.id, parentNodeId: node.parent_id, kind: node.kind,
        title: node.title, content, reveal: node.reveal, createdAt: node.created_at, updatedAt: at,
        anchorLink: parseStoredAnchorLink(node.anchor_link) as SimAnchorLink | null }), []);
    }),
    trash: (nodeIds, at) => run(() => { softDeleteNodesWithParents({ nodeIds, deletedAt: at }); }),
    restore: (nodeIds) => run(() => { restoreNodesWithParents({ nodeIds }); }),
    purge: (nodeIds) => run(() => { deleteNodesPermanently({ nodeIds }); }),
    move: (node, parentNodeId, at) => run(() => {
      moveNodes({ parentOrders: moveParentOrders(node.id, node.parent_id, parentNodeId), maintainSequentialReading: false, defaultPriority: 5,
        nodes: [{ nodeId: node.id, expectedParentNodeId: node.parent_id, parentNodeId, updatedAt: at }] });
    }),
    saveReading: (nodeId, reading, at, historyOrder, completedReviewDay) => run(() => {
      saveNodeReadingState({ nodeId, reading: reading as never, updatedAt: at, ...(historyOrder ? { historyOrder: true } : {}),
        ...(completedReviewDay ? { completedReviewDay } : {}) });
    }),
    review: (nodeId, opId, grade, at) => run(() => {
      applyReviewGrade({ opId, nodeId, grade, reviewedAt: at, schedulerVersion: 'fsrs-6', cardBefore: CARD,
        cardAfter: { ...CARD, state: 2, reps: 1, last_review: at } });
    })
  };
}
