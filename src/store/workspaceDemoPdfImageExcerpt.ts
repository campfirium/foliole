import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToHex } from '@noble/hashes/utils.js';

import { buildCanonicalAssetMarkdownUrl } from '../../lib/platform/assetMarkdownUrl';
import { importDemoImageBytes } from '../shared/platform/attachmentImports';
import { getDemoRuntimeState } from '../shared/platform/runtime/demoRuntime';
import { createWorkspaceRuntimeNodeSnapshot } from '../shared/platform/workspaceRuntimeNodeRepository';
import type { WorkspaceNodeMutationPatchResult, WorkspaceRuntimeNode } from '../shared/platform/workspaceRuntimeTypes';

/** Demo counterpart of the desktop createPdfImageExcerpt command: stores the PNG and acknowledges the created node. */
export async function syncDemoPdfImageExcerptCreation(args: {
  activeNodeId: string;
  attachmentId: string;
  bytesBase64: string;
  node: WorkspaceRuntimeNode;
}): Promise<WorkspaceNodeMutationPatchResult | null> {
  if (!getDemoRuntimeState().isDemo) return null;
  if (args.node.anchorLink?.kind !== 'image-excerpt') return null;
  try {
    if (!args.node.content.includes(buildCanonicalAssetMarkdownUrl(args.attachmentId, 'image/png'))) return null;
  } catch {
    return null;
  }
  let bytes: Uint8Array;
  try {
    const binary = atob(args.bytesBase64);
    bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
  } catch {
    return null;
  }
  if (bytesToHex(sha256(bytes)) !== args.attachmentId) return null;
  const imported = await importDemoImageBytes(bytes, 'pdf-image-excerpt.png');
  if (imported?.status !== 'imported' || imported.hash !== args.attachmentId || imported.mime_type !== 'image/png') return null;
  return {
    activeNodeId: args.activeNodeId,
    createdNodeIds: [args.node.id],
    nodes: [createWorkspaceRuntimeNodeSnapshot(args.node)]
  };
}
