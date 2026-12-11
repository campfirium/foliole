export interface FeedSubscriptionGroup<T> {
  name: string;
  subscriptions: T[];
}

/** Each group in name order, and apart from them the subscriptions in no group. */
export function groupFeedSubscriptions<T extends { groupName: string | null }>(subscriptions: readonly T[]) {
  const ungrouped: T[] = [];
  const groups = new Map<string, T[]>();
  for (const subscription of subscriptions) {
    if (!subscription.groupName) {
      ungrouped.push(subscription);
      continue;
    }
    groups.set(subscription.groupName, [...(groups.get(subscription.groupName) ?? []), subscription]);
  }
  const named = [...groups.entries()]
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([name, members]): FeedSubscriptionGroup<T> => ({ name, subscriptions: members }));
  return { groups: named, ungrouped };
}
