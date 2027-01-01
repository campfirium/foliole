import { hashText } from '../sync/syncNodeResolution.js';

const FEED_TOPIC_NODE_ID_PREFIX = 'node-feed-';

/**
 * The library Topic a Feed post becomes when saved. Derived from the post id, so
 * two devices saving (or highlighting) the same post offline land on one Topic.
 */
export function feedTopicNodeIdFor(itemId: string) {
  return `${FEED_TOPIC_NODE_ID_PREFIX}${hashText(itemId).slice(0, 32)}`;
}

export function isFeedTopicNodeId(nodeId: string) {
  return nodeId.startsWith(FEED_TOPIC_NODE_ID_PREFIX);
}
