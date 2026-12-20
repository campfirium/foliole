import { groupFeedSubscriptions } from '../../../../lib/core/feed/feedSubscriptionGroups';

/** What the post list shows: one feed, one folder, or all posts when both are null. */
export interface FeedScope {
  groupName: string | null;
  sourceId: string | null;
}

/**
 * The next or previous row of the Feed tree, in the order it is drawn; null at either end.
 * Feeds in a collapsed folder are passed over, and so is anything without unread posts
 * when `unreadCounts` is given (the list then shows unread only).
 */
export function findAdjacentFeedScope({ collapsedGroups, delta, groupName, remoteSources, sourceId, subscriptions, unreadCounts }: FeedScope & {
  collapsedGroups: ReadonlySet<string>;
  delta: 1 | -1;
  remoteSources: readonly { id: string }[];
  subscriptions: readonly { groupName: string | null; id: string }[];
  unreadCounts: Readonly<Record<string, number>> | null;
}): FeedScope | null {
  const hasPosts = (source: { id: string }) => !unreadCounts || (unreadCounts[source.id] ?? 0) > 0;
  const sourceRow = (source: { id: string }, reachable = true) =>
    ({ groupName: null, reachable: reachable && hasPosts(source), sourceId: source.id });
  const { groups, ungrouped } = groupFeedSubscriptions(subscriptions);
  // Unreachable rows stay in the order, so stepping off one continues from its place.
  const rows = [
    { groupName: null, reachable: true, sourceId: null },
    ...groups.flatMap((group) => [
      { groupName: group.name, reachable: group.subscriptions.some(hasPosts), sourceId: null },
      ...group.subscriptions.map((source) => sourceRow(source, !collapsedGroups.has(group.name)))
    ]),
    ...ungrouped.map((source) => sourceRow(source)),
    ...remoteSources.map((source) => sourceRow(source))
  ];
  const start = rows.findIndex((row) => row.groupName === groupName && row.sourceId === sourceId);
  for (let index = start + delta; index >= 0 && index < rows.length; index += delta) {
    const row = rows[index]!;
    if (row.reachable) return { groupName: row.groupName, sourceId: row.sourceId };
  }
  return null;
}
