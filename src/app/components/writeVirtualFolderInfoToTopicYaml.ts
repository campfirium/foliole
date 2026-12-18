import { addTopicCollection } from '../../../lib/core/nodes/topicCollectionsFrontmatter';
import { isManualVirtualNodeFilter } from '../../../lib/core/nodes/virtualNodeFilter';
import { isVirtualNode } from '../../features/nodes/model/specialNodes';
import { buildVirtualNodeResultIndex } from '../../features/nodes/model/virtualNodeDetail';
import { writeNodeFrontmatter } from '../../store/workspaceNodeFrontmatterWrite';
import { useWorkspaceStore } from '../../store/workspaceStore';

export interface VirtualFolderYamlWriteResult {
  failed: number;
  unchanged: number;
  updated: number;
}

export function isCollectionVirtualFolder(nodeId: string) {
  const node = useWorkspaceStore.getState().nodesById[nodeId];
  const condition = node?.virtualFilter?.conditions[0];
  return Boolean(
    isVirtualNode(node) &&
    node.virtualFilter?.conditions.length === 1 &&
    condition?.field === 'collection' &&
    condition.operator === 'equals' &&
    condition.value === node.title
  );
}

export function canWriteVirtualFolderInfoToTopicYaml(nodeId: string) {
  const node = useWorkspaceStore.getState().nodesById[nodeId];
  return isCollectionVirtualFolder(nodeId) || Boolean(isVirtualNode(node) && isManualVirtualNodeFilter(node.virtualFilter));
}

export async function writeVirtualFolderInfoToTopicYaml(nodeId: string): Promise<VirtualFolderYamlWriteResult> {
  const initial = useWorkspaceStore.getState();
  const folder = initial.nodesById[nodeId];
  if (!folder || !canWriteVirtualFolderInfoToTopicYaml(nodeId)) {
    return { failed: 1, unchanged: 0, updated: 0 };
  }
  const topicIds = buildVirtualNodeResultIndex(initial).resultIdsByVirtualId.get(nodeId) ?? [];
  const result = { failed: 0, unchanged: 0, updated: 0 };
  for (const topicId of topicIds) {
    try {
      result[await writeNodeFrontmatter(topicId, (field) => addTopicCollection(field, folder.title))] += 1;
    } catch {
      result.failed += 1;
    }
  }
  return result;
}
