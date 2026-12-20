import { useContext } from 'react';

import { canPreviewDemoReview } from '../../features/nodes/components/nodeListDemoReviewPreview';
import { toWorkspaceListNode } from '../../features/nodes/model/workspaceListNode';
import { useTranslation } from '../../shared/localization/LocalizationProvider';
import { requestDemoReviewPreview } from '../../shared/platform/runtime/demoReviewPreviewRequest';
import { AppDropdownMenuItem, AppDropdownMenuSeparator } from '../../shared/ui';
import { FlowCurrentNodeContext } from '../../shared/ui/FlowCurrentNodeContext';
import { useWorkspaceStore } from '../../store/workspaceStore';

/** The open Item's entry to its review, in the web demo only and not while Flow is already showing it. */
export function DemoReviewPreviewMenuItem({ nodeId }: { nodeId: string }) {
  const t = useTranslation();
  const node = useWorkspaceStore(state => state.nodesById[nodeId]);
  const flowNodeId = useContext(FlowCurrentNodeContext);
  if (flowNodeId === nodeId || !node || !canPreviewDemoReview(toWorkspaceListNode(node))) return null;
  return (
    <>
      <AppDropdownMenuItem onSelect={() => requestDemoReviewPreview(nodeId)}>{t('desktop.nodeList.menu.previewReview')}</AppDropdownMenuItem>
      <AppDropdownMenuSeparator />
    </>
  );
}
