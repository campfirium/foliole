import { findLeadingFrontmatter } from '../../lib/core/markdown/leadingFrontmatter';
import { moveLeadingYamlIntoFrontmatter } from '../../lib/core/markdown/moveLeadingYaml';

import { commitNodeFrontmatter } from './workspaceNodeFrontmatterCommit';
import { isRejectedNodeFrontmatterMove } from './workspaceNodeFrontmatterHistory';
import { useWorkspaceStore } from './workspaceStore';

const openCounts = new Map<string, number>();
/** Leading block each edited node had before the user's first edit of this visit. */
const editedBaselines = new Map<string, string>();

export function openNodeDocument(nodeId: string) {
  openCounts.set(nodeId, (openCounts.get(nodeId) ?? 0) + 1);
}

export function noteNodeDocumentEdit(nodeId: string, leadingBlock: string) {
  if (!editedBaselines.has(nodeId)) editedBaselines.set(nodeId, leadingBlock);
}

export function leaveNodeDocument(nodeId: string) {
  openCounts.set(nodeId, (openCounts.get(nodeId) ?? 1) - 1);
  // A remount of the same document is not leaving it, and the last draft flushes during this task.
  queueMicrotask(() => {
    if ((openCounts.get(nodeId) ?? 0) > 0) return;
    openCounts.delete(nodeId);
    void moveEditedLeadingYaml(nodeId);
  });
}

/** Also run before quitting, where nothing unmounts. */
export async function moveAllEditedLeadingYaml() {
  await Promise.all([...editedBaselines.keys()].map(moveEditedLeadingYaml));
}

async function moveEditedLeadingYaml(nodeId: string) {
  const baseline = editedBaselines.get(nodeId);
  if (baseline === undefined) return;
  editedBaselines.delete(nodeId);
  const node = useWorkspaceStore.getState().nodesById[nodeId];
  if (!node) return;
  const block = findLeadingFrontmatter(node.content);
  if (!block || node.content.slice(0, block.bodyStart) === baseline) return;
  if (isRejectedNodeFrontmatterMove(nodeId, node.content)) return;
  const moved = moveLeadingYamlIntoFrontmatter(node.content, node.frontmatter ?? null);
  if (moved) await commitNodeFrontmatter(nodeId, moved);
}
