import type { WorkspaceSnapshot } from '../../../../../lib/core/database/workspaceSnapshot';
import { normalizeWorkspaceSnapshot } from '../../../../../lib/core/database/workspaceSnapshotContract';
import { parseNodeLink } from '../../../../../lib/platform/nodeLink';
import { resolveCompanionFolderViewByNodeId } from '../../companionBrowseLists';
import { resolveReadableCompanionArticleByNodeId } from '../../companionReadableArticle';

export type MobileNodeLinkResult = 'opened' | 'invalid_link' | 'unavailable' | 'missing';
export interface MobileNodeLinkContext { ready: boolean; snapshot: WorkspaceSnapshot | null }
interface NavigationOptions {
  getContext(): MobileNodeLinkContext;
  open(nodeId: string): void;
  report(result: MobileNodeLinkResult): void;
}

export function canOpenMobileNodeLink(snapshot: WorkspaceSnapshot | null, nodeId: string): boolean {
  if (!snapshot) return false;
  const normalized = normalizeWorkspaceSnapshot(snapshot);
  if (!normalized.nodeOrder.includes(nodeId)) return false;
  return Boolean(normalized.nodesById[nodeId]?.hasContent ||
    resolveCompanionFolderViewByNodeId(normalized, nodeId) ||
    resolveReadableCompanionArticleByNodeId(normalized, nodeId));
}

export function createMobileNodeLinkNavigation(options: NavigationOptions) {
  let pending: string | null = null;
  let active = true;
  function flush() {
    const { ready, snapshot } = options.getContext();
    if (!active || pending === null || !ready) return;
    const nodeId = pending;
    pending = null;
    if (!canOpenMobileNodeLink(snapshot, nodeId)) { options.report('missing'); return; }
    options.open(nodeId);
    options.report('opened');
  }
  return {
    receive(raw: unknown) {
      if (!active) return;
      const nodeId = parseNodeLink(raw);
      if (!nodeId) { options.report('invalid_link'); return; }
      pending = nodeId;
      flush();
    },
    flush,
    stop() { active = false; pending = null; }
  };
}
