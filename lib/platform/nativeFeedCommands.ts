export const NATIVE_FEED_COMMANDS = {
  listFeedSubscriptions: 'list_feed_subscriptions',
  listFeedItems: 'list_feed_items',
  getFeedItem: 'get_feed_item',
  countUnreadFeedItems: 'count_unread_feed_items',
  setFeedItemState: 'set_feed_item_state',
  markFeedItemsRead: 'mark_feed_items_read',
  saveFeedItemToLibrary: 'save_feed_item_to_library',
  addFeedSubscription: 'add_feed_subscription',
  refreshFeedSubscriptions: 'refresh_feed_subscriptions'
} as const;
