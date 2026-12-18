import { ensureWorkspaceNodeDocumentReady } from './workspaceNodePreparation';
import { useWorkspaceStore } from './workspaceStore';
import { drainPendingNodeContentRuntimePersist } from './workspaceStoreContentRuntimePersist';

export type NodeFrontmatterWriteOutcome = 'failed' | 'unchanged' | 'updated';

/** Rewrites only the node's YAML field: the body, its anchors and its title stay as they are. */
export async function writeNodeFrontmatter(
  nodeId: string,
  apply: (field: string) => string
): Promise<NodeFrontmatterWriteOutcome> {
  const document = await ensureWorkspaceNodeDocumentReady(nodeId, { forceLoad: true, keepWarm: true });
  if (!document) return 'failed';
  const field = document.frontmatter ?? '';
  const next = apply(field);
  if (next === field) return 'unchanged';
  const saved = await useWorkspaceStore.getState().updateNodeContent(nodeId, document.content, {
    baseContent: document.content,
    baseVersionId: document.currentVersionId ?? null,
    frontmatter: next || null,
    preserveTitle: true
  });
  return saved && await drainPendingNodeContentRuntimePersist(nodeId) ? 'updated' : 'failed';
}
