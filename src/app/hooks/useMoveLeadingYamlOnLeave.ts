import { useCallback, useEffect, useRef } from 'react';

import { findLeadingFrontmatter } from '../../../lib/core/markdown/leadingFrontmatter';
import { leaveNodeDocument, noteNodeDocumentEdit, openNodeDocument } from '../../store/workspaceLeadingYamlMove';
import { useWorkspaceStore } from '../../store/workspaceStore';

/** Arms the move on the user's first edit and runs it when the document stops being shown. */
export function useMoveLeadingYamlOnLeave(nodeId: string | null) {
  const nodeIdRef = useRef(nodeId);
  nodeIdRef.current = nodeId;
  useEffect(() => {
    if (!nodeId) return undefined;
    openNodeDocument(nodeId);
    return () => leaveNodeDocument(nodeId);
  }, [nodeId]);
  return useCallback((sourceNodeId: string | null) => {
    const id = sourceNodeId ?? nodeIdRef.current;
    const node = id ? useWorkspaceStore.getState().nodesById[id] : undefined;
    if (!id || !node) return;
    const block = findLeadingFrontmatter(node.content);
    noteNodeDocumentEdit(id, block ? node.content.slice(0, block.bodyStart) : '');
  }, []);
}
