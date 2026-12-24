import { nodeReadingSummary, nodeReviewSummary } from '../../../../lib/core/nodes/nodeLearningSummary';
import {
  isFsrsWorkspaceListNode,
  isVisuallyInactiveWorkspaceListReadingTopic,
  type TopicFocusNode
} from '../model/workspaceListNode';

import { resolveNodeTreeRowIconState } from './NodeTreeRowIconModel';

/** The one rule for a Topic or Item icon state, shared by the desktop trees and the phone Outline. */
export function resolveNodeLearningIconState(
  node: (TopicFocusNode & Parameters<typeof nodeReviewSummary>[0] & Parameters<typeof isFsrsWorkspaceListNode>[0]) | undefined,
  nodesById: Record<string, TopicFocusNode | undefined>
) {
  return resolveNodeTreeRowIconState({
    isDismissed: isVisuallyInactiveWorkspaceListReadingTopic(node, nodesById),
    hasEnteredSchedule: isFsrsWorkspaceListNode(node)
      ? Boolean(nodeReviewSummary(node)?.lastReviewAt)
      : (nodeReadingSummary(node)?.repetitionCount ?? 0) > 0
  });
}
