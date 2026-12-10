import type { FeedSubscription } from '../../../../lib/core/feed/feedStore';
import type { FeedSubscriptionPatch } from '../../../../lib/core/feed/feedSubscriptions';

/** What the edit form holds before it is saved; the interval stays a string so "default" is an empty choice. */
export interface FeedEditDraft {
  autoFullText: boolean;
  groupName: string;
  interval: string;
  localOnly: boolean;
  title: string;
}

export function draftOfSubscription(subscription: FeedSubscription): FeedEditDraft {
  return {
    autoFullText: subscription.autoFullText,
    groupName: subscription.groupName ?? '',
    interval: subscription.refreshIntervalMinutes === null ? '' : String(subscription.refreshIntervalMinutes),
    localOnly: subscription.localOnly,
    title: subscription.title
  };
}

export function isFeedDraftDirty(subscription: FeedSubscription, draft: FeedEditDraft) {
  const saved = draftOfSubscription(subscription);
  return (Object.keys(saved) as (keyof FeedEditDraft)[]).some((key) => saved[key] !== draft[key]);
}

export function feedDraftPatch(draft: FeedEditDraft): FeedSubscriptionPatch {
  return {
    autoFullText: draft.autoFullText,
    groupName: draft.groupName,
    localOnly: draft.localOnly,
    refreshIntervalMinutes: draft.interval === '' ? null : Number(draft.interval),
    title: draft.title
  };
}
