import type { Node } from '../../../features/nodes/model/nodeTypes';
import { isNodeDocumentLoaded } from '../../../store/workspaceRendererBoundary';

export interface StructureViewEligibility {
  activeNode: Node | undefined;
  isEditorReadOnly: boolean;
  isExternalViewOpen: boolean;
  isFeedViewOpen: boolean;
  isFeatureVisible: boolean;
  isImmersiveMode: boolean;
  isReviewing: boolean;
  isTrashViewOpen: boolean;
  isVirtualViewOpen: boolean;
}

/** An excerpt can be written in place; an Item shows its question and answer, which has no structure to arrange. */
export function canOpenStructureView(args: StructureViewEligibility) {
  const node = args.activeNode;
  return Boolean(
    args.isFeatureVisible && node && node.kind === 'topic' && node.anchorLink?.kind !== 'cloze' && isNodeDocumentLoaded(node) &&
      !node.attachments?.some(attachment => attachment.mimeType === 'application/pdf') &&
      !args.isEditorReadOnly && !args.isExternalViewOpen && !args.isFeedViewOpen &&
      !args.isImmersiveMode && !args.isReviewing && !args.isTrashViewOpen && !args.isVirtualViewOpen
  );
}

const STRUCTURE_VIEW_TOGGLE_EVENT = 'foliole:structure-view-toggle';

export function requestStructureViewToggle() {
  window.dispatchEvent(new Event(STRUCTURE_VIEW_TOGGLE_EVENT));
}

export function subscribeStructureViewToggle(listener: () => void) {
  window.addEventListener(STRUCTURE_VIEW_TOGGLE_EVENT, listener);
  return () => window.removeEventListener(STRUCTURE_VIEW_TOGGLE_EVENT, listener);
}
