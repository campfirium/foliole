const listeners = new Set<() => void>();

/** What the Feed lists and subscription tree draw; reading positions and fetch handoffs do not show there. */
const SHOWN_OBJECT_TYPES = new Set(['feed_source', 'feed_item', 'feed_item_state']);

export function isCompanionFeedObjectShown(objectType: string) {
  return SHOWN_OBJECT_TYPES.has(objectType);
}

/** Fires after sync writes Feed data on this phone, once per object: observers must gather the calls. */
export function subscribeCompanionFeedReceived(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export function publishCompanionFeedReceived() {
  for (const listener of listeners) {
    try { listener(); }
    catch { /* A view observer cannot invalidate already saved Feed data. */ }
  }
}
