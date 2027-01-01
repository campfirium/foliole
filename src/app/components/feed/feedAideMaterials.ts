import { useEffect, useMemo } from 'react';
import { create } from 'zustand';

import { isFeedTopicNodeId } from '../../../../lib/core/feed/feedTopicId';
import type { NativeAssistantThreadIndexRecord } from '../../../../lib/platform/nativeAssistantContract';
import type { FeedItemWithLibraryMatch } from '../../../../lib/platform/nativeFeedContract';
import type { EditorAdapterConnection } from '../../../features/editor/adapters/editorAdapterConnection';
import type { Node } from '../../../features/nodes/model/nodeTypes';
import { getFeedRepository } from '../../../shared/platform/desktop/feedRepository';

import { useFeedMode } from './FeedModeContext';
import { openFeedPost, useFeedManaging } from './feedViewStore';
import { resolveFeedLibraryTopicId } from './useFeedLibraryTopic';

interface LinkedFeedPost {
  itemId: string;
  sourceId: string;
  title: string;
}

interface AideMaterialProps {
  activeNodeId: string | null;
  nodesById: Record<string, Node>;
  onSelectNode: (nodeId: string) => void;
  selectionAdapterRef?: EditorAdapterConnection | undefined;
  trashedNodeIds?: readonly string[] | undefined;
}

/** Posts linked to Aide conversations, by the id of the Topic each becomes when saved; null when no post has it. */
const useLinkedFeedPosts = create<Record<string, LinkedFeedPost | null>>(() => ({}));
const requestedIds = new Set<string>();

function isLiveNode(id: string, { nodesById, trashedNodeIds }: Pick<AideMaterialProps, 'nodesById' | 'trashedNodeIds'>) {
  return Boolean(nodesById[id]) && !trashedNodeIds?.includes(id);
}

function toLinkedPost(item: FeedItemWithLibraryMatch): LinkedFeedPost {
  return { itemId: item.id, sourceId: item.sourceId, title: item.title.trim() };
}

function toMaterialNode(id: string, post: LinkedFeedPost): Node {
  return { content: '', createdAt: '', id, kind: 'topic', parentNodeId: null, reveal: null, title: post.title, updatedAt: '' };
}

/**
 * Lets Aide treat Feed posts as materials. While Feed is open the current material is the post being read: its library
 * Topic when it has one, otherwise the post under the id of the Topic it becomes when saved, so links outlive the save.
 */
export function useFeedAideMaterials<Props extends AideMaterialProps>(props: Props): Props {
  const { nodesById, onSelectNode, trashedNodeIds } = props;
  const feed = useFeedMode();
  const managing = useFeedManaging();
  const known = useLinkedFeedPosts();
  const current = feed && !managing ? feed.current : null;
  const libraryId = current ? resolveFeedLibraryTopicId(current) : null;
  const currentId = current && (libraryId && isLiveNode(libraryId, props) ? libraryId : current.topicNodeId);

  useEffect(() => {
    if (current) useLinkedFeedPosts.setState({ [current.topicNodeId]: toLinkedPost(current) });
  }, [current]);

  const posts = useMemo(() => {
    const all = current ? { ...known, [current.topicNodeId]: toLinkedPost(current) } : known;
    return Object.fromEntries(Object.entries(all).filter((entry): entry is [string, LinkedFeedPost] =>
      entry[1] !== null && !isLiveNode(entry[0], { nodesById, trashedNodeIds })));
  }, [current, known, nodesById, trashedNodeIds]);

  const materials = useMemo(() => {
    const ids = Object.keys(posts);
    if (ids.length === 0) return { nodesById, trashedNodeIds };
    const nodes = Object.fromEntries(ids.map((id) => [id, toMaterialNode(id, posts[id]!)]));
    return {
      // Aide only looks nodes up by id, so the library map is inherited rather than copied.
      nodesById: Object.assign(Object.create(nodesById) as Record<string, Node>, nodes),
      trashedNodeIds: trashedNodeIds?.filter((id) => !posts[id])
    };
  }, [nodesById, posts, trashedNodeIds]);

  return {
    ...props,
    ...materials,
    activeNodeId: feed ? currentId : props.activeNodeId,
    onSelectNode: (id: string) => {
      // The post being read is already in front of the user.
      if (feed && id === currentId) return;
      const post = posts[id];
      if (post) openFeedPost(post);
      else onSelectNode(id);
    },
    selectionAdapterRef: feed ? feed.readerRef : props.selectionAdapterRef
  };
}

/** Finds the posts that saved conversations link to, so their titles show and open after Feed moves on or the app restarts. */
export function useLinkedFeedPostLookup(
  records: readonly NativeAssistantThreadIndexRecord[],
  { nodesById, trashedNodeIds }: Pick<AideMaterialProps, 'nodesById' | 'trashedNodeIds'>
) {
  useEffect(() => {
    const repository = getFeedRepository();
    if (!repository) return;
    const linked = records.flatMap((record) => [
      ...(record.location.type === 'node' ? [record.location.nodeId] : []), ...(record.linkedMaterialIds ?? [])
    ]);
    for (const id of new Set(linked)) {
      if (!isFeedTopicNodeId(id) || requestedIds.has(id) || isLiveNode(id, { nodesById, trashedNodeIds })) continue;
      requestedIds.add(id);
      repository.getItemByTopic(id)
        .then((item) => useLinkedFeedPosts.setState({ [id]: item ? toLinkedPost(item) : null }))
        .catch(() => requestedIds.delete(id));
    }
  }, [nodesById, records, trashedNodeIds]);
}
