import type { AideContextSnapshot } from '../../lib/core/assistant/aideAttachedContextCandidates.js';
import { findFeedItemIdByTopicNodeId, getFeedItem } from '../../lib/core/feed/feedStore.js';
import { formatFeedTopicContent } from '../../lib/core/feed/feedTopicContent.js';
import { isFeedTopicNodeId } from '../../lib/core/feed/feedTopicId.js';
import { splitNodeFrontmatterAndBody } from '../../lib/core/markdown/leadingFrontmatter.js';
import type { NativeAssistantWorkspaceContext } from '../../lib/platform/nativeAssistantContract.js';
import { openDatabaseConnection, runWithDatabaseConnectionOwner } from '../database/connection.js';
import { openFeedDatabase } from '../feed/feedRuntime.js';

/**
 * A Feed post is linked to a conversation by the id of the Topic it becomes when saved, so the link outlives the save.
 * Until then (or while that Topic is in the trash) the post itself stands in for it. Call while owning the connection.
 */
function findLinkedFeedPostId(materialId: string) {
  if (!isFeedTopicNodeId(materialId)) return null;
  const live = openDatabaseConnection().driver.queryAll('SELECT id FROM nodes WHERE id = ? AND deleted_at IS NULL', [materialId]);
  return live.length ? null : findFeedItemIdByTopicNodeId(openFeedDatabase(), materialId);
}

/** Tells the model which linked materials are Feed posts, and the id each one is read by. */
export async function markLinkedFeedPosts(context: NativeAssistantWorkspaceContext): Promise<NativeAssistantWorkspaceContext> {
  const materials = context.conversationMaterials;
  if (!materials?.some((material) => isFeedTopicNodeId(material.nodeId))) return context;
  return runWithDatabaseConnectionOwner(() => ({
    ...context,
    conversationMaterials: materials.map((material) => {
      const feedPostId = findLinkedFeedPostId(material.nodeId);
      return feedPostId ? { ...material, feedPostId } : material;
    })
  })).catch(() => context);
}

/** The attached context of a linked Feed post, shaped as the Topic it would be saved as. */
export function loadLinkedFeedPostSnapshot(materialId: string, selectionText?: string): AideContextSnapshot | null {
  const postId = findLinkedFeedPostId(materialId);
  const post = postId ? getFeedItem(openFeedDatabase(), postId) : null;
  if (!post) return null;
  const { body, frontmatter } = splitNodeFrontmatterAndBody(formatFeedTopicContent(post));
  return {
    ancestors: [],
    children: [],
    collections: { dives: [], indexes: [] },
    focus: { anchor: null, content: body, frontmatter, id: materialId, kind: 'topic', title: post.title },
    ...(selectionText?.trim() ? { selectionText } : {})
  };
}
