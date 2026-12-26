import { isTrashedSequentialNode, isUnavailableSequentialTopic, unavailableFolderTopicOccupiesSlot } from './sequentialReadingSlotOccupancy.js';
import { collectSequentialDerivedTopicIds, isSequentialSourceExcerpt } from './sequentialReadingSourceOrder.js';
import { findEnabledSequentialReadingSourceId } from './sequentialReadingSources.js';
import type { SequentialReadingStateChange } from './sequentialReadingSourceStates.js';
import { sequentialReadingState, type SequentialReadingStateNodes } from './sequentialReadingState.js';

export function planSequentialReadingAdvanceStates(args: {
  handledNodeId: string; nodeOrder: string[]; nodesById: SequentialReadingStateNodes;
  trashedNodeIds?: readonly string[] | undefined;
  /** A batch whose writes keep every source's topics may supply each list once instead of ordering it per handled node. */
  derivedTopicIds?: ((sourceNodeId: string) => readonly string[]) | undefined;
}) {
  const sourceNodeId = findEnabledSequentialReadingSourceId(args.handledNodeId, args.nodesById);
  if (!sourceNodeId) return null;
  const sourceNode = args.nodesById[sourceNodeId];
  const changes: SequentialReadingStateChange[] = [];
  let released = false;
  let passedHandledNode = false;
  // A trashed topic keeps its parent for restore, but it neither holds a slot nor receives a new state.
  const trashed = new Set(args.trashedNodeIds ?? []);
  for (const nodeId of args.derivedTopicIds?.(sourceNodeId) ?? collectSequentialDerivedTopicIds({ ...args, sourceNodeId })) {
    const node = args.nodesById[nodeId];
    if (isTrashedSequentialNode(node, trashed)) continue;
    if (isSequentialSourceExcerpt({ nodeId, nodesById: args.nodesById, sourceNodeId })) {
      // Earlier versions ordered excerpts too; one they locked has no turn to wait for.
      if (sequentialReadingState(node) === 'locked') changes.push({ nodeId, before: 'locked', after: 'active' });
      continue;
    }
    if (nodeId === args.handledNodeId) {
      released ||= isUnavailableSequentialTopic(node) && unavailableFolderTopicOccupiesSlot({ ...args, nodeId, sourceNode });
      passedHandledNode = true;
      continue;
    }
    if (!passedHandledNode) continue;
    if (isUnavailableSequentialTopic(node)) {
      released ||= unavailableFolderTopicOccupiesSlot({ ...args, nodeId, sourceNode });
      continue;
    }
    const after = released ? 'locked' : 'active';
    released = true;
    const before = sequentialReadingState(node);
    if (before !== after) changes.push({ nodeId, before, after });
  }
  return { sourceNodeId, changes };
}
