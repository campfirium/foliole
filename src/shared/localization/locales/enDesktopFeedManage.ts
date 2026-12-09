/** Feed subscription management page: status, refresh interval and full-text policy live in the Feed workspace. */
export const EN_DESKTOP_FEED_MANAGE_TRANSLATIONS = {
  'desktop.feed.enabled.title': 'Turn on Feed',
  'desktop.feed.enabled.description': 'Fetch subscriptions and show Feed in the app. Turning it off stops background fetching and hides the Feed button and shortcut; your subscriptions and posts are kept.',
  'desktop.feed.enabled.offDescription': 'Feed is off. Subscriptions and posts are kept; turn it back on to continue.',
  'desktop.feed.manage.open': 'Manage subscriptions',
  'desktop.feed.manage.title': 'Manage subscriptions',
  'desktop.feed.manage.close': 'Done',
  'desktop.feed.manage.description': 'Each subscription’s status, last update, refresh interval and full-text policy are here; right-click a subscription or use “…” to refresh, edit or unsubscribe.',
  'desktop.feed.manage.inSettingsTitle': 'Subscriptions are managed in Feed',
  'desktop.feed.manage.inSettingsDescription': 'Each subscription’s status, refresh interval and full-text policy and OPML import and export are now in Manage subscriptions in the Feed workspace.',
  'desktop.feed.failure.temporary': 'Can’t fetch right now; it will retry on its own.',
  'desktop.feed.failure.longTerm': 'Hasn’t been fetchable for a long time; the address may be dead. Edit the address or unsubscribe.',
  'desktop.feed.failure.longTermShort': 'Not fetchable for a long time; details in Manage subscriptions',
  'desktop.feed.failure.detail': 'Reason: {message}'
} as const;
