import { hashText } from '../sync/syncNodeResolution.js';

/**
 * The library Topic a Feed post becomes when saved. Derived from the post id, so
 * two devices saving (or highlighting) the same post offline land on one Topic.
 */
export function feedTopicNodeIdFor(itemId: string) {
  return `node-feed-${hashText(itemId).slice(0, 32)}`;
}
