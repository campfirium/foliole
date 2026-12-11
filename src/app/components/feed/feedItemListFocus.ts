export const FEED_ITEM_LIST_ID = 'feed-item-list';

/** Returns the keyboard to the post list, so single keys keep working after the search closes. */
export function focusFeedItemList() {
  document.getElementById(FEED_ITEM_LIST_ID)?.focus({ preventScroll: true });
}
