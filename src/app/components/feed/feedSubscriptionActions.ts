import type { FeedSubscription } from '../../../../lib/core/feed/feedStore';
import type { FeedSubscriptionPatch } from '../../../../lib/core/feed/feedSubscriptions';
import type { FeedAddResult } from '../../../../lib/platform/nativeFeedContract';
import { subscriptionRepairTarget, typedListRepairTarget } from '../../../features/webPageRepair/webPageRepairRequest';
import { useLocalization } from '../../../shared/localization/LocalizationProvider';
import { getFeedRepository } from '../../../shared/platform/desktop/feedRepository';
import { requestAppConfirmation, requestAppTextInput } from '../../../shared/ui';
import { showAppRuntimeNotice } from '../../../shared/ui/AppRuntimeNotice';

import { errorMessage } from './feedArticleActions';
import { notifyFeedDataChanged } from './feedViewStore';
import { repairNoticeAction } from './webPageRepairNotice';

export async function patchSubscription(id: string, patch: FeedSubscriptionPatch) {
  await getFeedRepository()!.updateSubscription(id, patch);
  notifyFeedDataChanged();
}

/** Fetches every subscription now and reports new posts and any failures. */
export async function refreshAllFeedSubscriptions(t: ReturnType<typeof useLocalization>['t']) {
  try {
    const results = await getFeedRepository()!.refreshAll();
    notifyFeedDataChanged();
    const count = results.reduce((total, result) => total + (result.inserted ?? 0), 0);
    const failed = results.filter((result) => result.error).length;
    showAppRuntimeNotice(failed > 0 ? t('desktop.feed.refreshedWithFailures', { count, failed }) : t('desktop.feed.refreshed', { count }), 'success');
  } catch (error) {
    showAppRuntimeNotice(t('desktop.feed.failed', { message: errorMessage(error) }));
  }
}

export type FeedWebPage = Extract<FeedAddResult, { webPage: unknown }>['webPage'];

/**
 * Subscribes to a feed or website URL and reports the result. Returns true when
 * added, or the page's post lists when it has no feed and one must be picked.
 */
export async function addFeedSubscriptionWithNotice(url: string, t: ReturnType<typeof useLocalization>['t']) {
  try {
    const result = await getFeedRepository()!.addSubscription(url.trim());
    if ('webPage' in result) return result.webPage;
    notifyFeedDataChanged();
    showAppRuntimeNotice(t('desktop.feed.added', { count: result.inserted, title: result.subscription.title }), 'success');
    return true;
  } catch (error) {
    showAppRuntimeNotice(t('desktop.feed.failed', { message: errorMessage(error) }), 'error', repairNoticeAction(typedListRepairTarget(url), t));
    return false;
  }
}

/** Fetches the given subscriptions now and reports new posts or the first failure. */
export async function refreshFeedSubscriptions(ids: string[], t: ReturnType<typeof useLocalization>['t']) {
  const fail = (error: unknown) => showAppRuntimeNotice(t('desktop.feed.failed', { message: errorMessage(error) }));
  try {
    const results = await getFeedRepository()!.refreshSources(ids);
    notifyFeedDataChanged();
    const failed = results.find((result) => result.error);
    if (failed?.error) {
      const source = await getFeedRepository()!.listSubscriptions().then((all) => all.find(({ id }) => id === failed.sourceId), () => undefined);
      showAppRuntimeNotice(t('desktop.feed.failed', { message: failed.error }), 'error',
        repairNoticeAction(source ? subscriptionRepairTarget(source.feedUrl) : null, t));
    }
    else showAppRuntimeNotice(t('desktop.feed.refreshed', { count: results.reduce((total, result) => total + (result.inserted ?? 0), 0) }), 'success');
  } catch (error) {
    fail(error);
  }
}

/** Marks every unread post of one subscription or one group as read, with undo. */
export async function markFeedScopeRead(scope: { groupName: string } | { sourceId: string }, t: ReturnType<typeof useLocalization>['t']) {
  const repository = getFeedRepository();
  if (!repository) return;
  const changed = await repository.markAllRead({ filter: 'unread', ...scope });
  if (changed.length === 0) return;
  notifyFeedDataChanged();
  showAppRuntimeNotice(t('desktop.feed.markedAllRead', { count: changed.length }), 'info', {
    label: t('desktop.feed.undo'),
    onSelect: () => {
      void repository.setRead(changed, false).then(() => notifyFeedDataChanged());
    }
  });
}

export function useFeedSubscriptionActions(subscription: FeedSubscription) {
  const { t } = useLocalization();
  const fail = (error: unknown) => showAppRuntimeNotice(t('desktop.feed.failed', { message: errorMessage(error) }));
  const rename = async () => {
    const title = await requestAppTextInput({ defaultValue: subscription.title, inputLabel: t('desktop.feed.renameLabel'), title: t('desktop.feed.rename') });
    if (title?.trim()) await patchSubscription(subscription.id, { title }).catch(fail);
  };
  const moveToGroup = async () => {
    const groupName = await requestAppTextInput({
      defaultValue: subscription.groupName ?? '',
      description: t('desktop.feed.groupDescription'),
      inputLabel: t('desktop.feed.groupLabel'),
      title: t('desktop.feed.moveToGroup')
    });
    if (groupName !== null) await patchSubscription(subscription.id, { groupName }).catch(fail);
  };
  const retry = () => refreshFeedSubscriptions([subscription.id], t);
  const unsubscribe = async () => {
    const confirmed = await requestAppConfirmation({
      confirmLabel: t('desktop.feed.unsubscribe'),
      description: t('desktop.feed.unsubscribeDescription'),
      title: t('desktop.feed.unsubscribeTitle', { title: subscription.title })
    });
    if (!confirmed) return false;
    try {
      await getFeedRepository()!.removeSubscription(subscription.id);
      notifyFeedDataChanged();
      return true;
    } catch (error) {
      fail(error);
      return false;
    }
  };
  return { fail, moveToGroup, rename, retry, unsubscribe };
}

/** Renames an OPML group by moving each of its subscriptions to the new name. */
export async function renameFeedGroup(subscriptions: readonly FeedSubscription[], currentName: string, t: ReturnType<typeof useLocalization>['t']) {
  const name = await requestAppTextInput({ defaultValue: currentName, inputLabel: t('desktop.feed.groupLabel'), title: t('desktop.feed.renameGroup') });
  if (!name?.trim() || name.trim() === currentName) return;
  try {
    for (const subscription of subscriptions) await getFeedRepository()!.updateSubscription(subscription.id, { groupName: name });
  } catch (error) {
    showAppRuntimeNotice(t('desktop.feed.failed', { message: errorMessage(error) }));
  }
  notifyFeedDataChanged();
}
