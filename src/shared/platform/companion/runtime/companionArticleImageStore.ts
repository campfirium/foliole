import { parseImageSources, serializeImageSources } from '../../../../../lib/core/database/imageSources';
import { parseNodeResourceReferences, serializeNodeResourceReferences, upsertNodeResourceReference, type NodeResourceReference } from '../../../../../lib/core/database/nodeResourceReferences';
import { toWorkspaceNativeNodeVersion } from '../../../../../lib/core/database/workspaceNodeSyncVersion';
import type { RecoverableImageArticle } from '../../../../../lib/core/import/articleImageRecovery';
import { resolveNodeOpeningText } from '../../../../../lib/core/nodes/nodeOpeningPreview';
import { applyLocalNodeVersionsWithDbPort } from '../../../../../lib/core/sync/localNodeVersionApply';
import { runCompanionHighValueMutationTask } from '../sync/mutation/companionSyncMutationRevision';

import {
  loadCompanionWorkspaceNode,
  loadCompanionWorkspaceNodeFromDb
} from './companionWorkspaceNodeStore';
import { readIosCompanionDatabase } from './iosCompanionActiveDatabase';
import { getIosCompanionDatabaseOwner } from './iosCompanionDatabaseBootstrap';
import { iosCompanionHostName } from './iosCompanionMutationState';

export function readCompanionImageArticle(nodeId: string) {
  return loadCompanionWorkspaceNode(nodeId).then((node): RecoverableImageArticle | null => {
    return node ? { content: node.content, imageSources: parseImageSources(node.imageSources) } : null;
  });
}

export function commitCompanionImageArticle(nodeId: string, before: RecoverableImageArticle, after: RecoverableImageArticle, resource?: NodeResourceReference) {
  return runCompanionHighValueMutationTask(() => getIosCompanionDatabaseOwner().runWriter(async (db) => {
    const node = await loadCompanionWorkspaceNodeFromDb(db, nodeId);
    if (!node || node.content !== before.content ||
        serializeImageSources(node.imageSources ?? {}) !== serializeImageSources(before.imageSources)) return false;
    const version = await toWorkspaceNativeNodeVersion({
      ...node, content: after.content, imageSources: after.imageSources,
      resourceReferences: resource ? parseNodeResourceReferences(upsertNodeResourceReference(serializeNodeResourceReferences(node.resourceReferences ?? []), resource)) : node.resourceReferences ?? [],
      openingText: resolveNodeOpeningText(after.content, node.title), updatedAt: new Date().toISOString()
    }, await iosCompanionHostName(db));
    const result = await applyLocalNodeVersionsWithDbPort(db, [version], 'local_mutation');
    return result.appliedIds.includes(nodeId);
  }, { kind: 'business' }), { kind: 'full' });
}

/** The page address a Topic was imported from, the Referer's source when one of its images is fetched again. */
export function readCompanionArticleSourcePage(nodeId: string) {
  return readIosCompanionDatabase(async (db) => {
    const rows = await db.query<{ source_locator: string }>(
      `SELECT source_locator FROM import_sources WHERE latest_node_id = ? AND source_kind = 'html'
       ORDER BY last_imported_at DESC LIMIT 1`, [nodeId]);
    return rows[0]?.source_locator;
  }).catch(() => undefined);
}
