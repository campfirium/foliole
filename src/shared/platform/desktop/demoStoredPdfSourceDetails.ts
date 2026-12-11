import { parseCanonicalAttachmentStorageKey } from '../../../../lib/platform/attachmentResource';
import type { Node } from '../../../features/nodes/model/nodeTypes';
import { resolveRuntimeAttachmentResource } from '../attachmentResources';
import type { RuntimeNodeSourceDetails } from '../nodeSourceRuntimePayloads';

function findStoredPdfReference(node: Pick<Node, 'resourceReferences'>) {
  return node.resourceReferences?.find(reference =>
    reference.role === 'reference' && parseCanonicalAttachmentStorageKey(reference.storage_key)?.mimeType === 'application/pdf');
}

/**
 * A PDF imported into the Demo keeps its bytes in the Demo attachment store and a `reference` resource on its node,
 * so the source details are rebuilt from the node on every lookup and survive a reload without any registry entry.
 */
export async function loadDemoStoredPdfSourceDetails(
  node: Pick<Node, 'createdAt' | 'id' | 'resourceReferences' | 'title'>
): Promise<RuntimeNodeSourceDetails | null> {
  const reference = findStoredPdfReference(node);
  if (!reference) return null;
  const resolution = await resolveRuntimeAttachmentResource(`asset://${reference.storage_key}`);
  if (resolution?.status !== 'ready' || !resolution.resource_url) return null;
  return {
    importRuns: [],
    importSource: {
      firstImportedAt: node.createdAt,
      lastContentFingerprint: reference.storage_key,
      lastImportedAt: node.createdAt,
      latestNodeId: node.id,
      pdfIndexStatus: null,
      provider: 'desktop_text_file',
      sourceFingerprint: reference.storage_key,
      sourceKind: 'pdf',
      sourceLocator: resolution.resource_url,
      sourceName: reference.original_name ?? node.title
    },
    inheritedFromParent: false,
    keepImportItem: null,
    pdfPageDimensions: [],
    sourceNodeId: node.id
  };
}
