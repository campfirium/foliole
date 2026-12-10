import type { FeedSubscriptionPatch } from '../../../../lib/core/feed/feedSubscriptions';
import type { Translate } from '../../../shared/localization/LocalizationProvider';
import { getFeedRepository } from '../../../shared/platform/desktop/feedRepository';
import { requestAppConfirmation, requestAppTextInput } from '../../../shared/ui';
import { showAppRuntimeNotice } from '../../../shared/ui/AppRuntimeNotice';

import { errorMessage } from './feedArticleActions';
import { refreshFeedSubscriptions } from './feedSubscriptionActions';
import { notifyFeedDataChanged } from './feedViewStore';

async function patchMany(ids: readonly string[], patch: FeedSubscriptionPatch, t: Translate) {
  try {
    for (const id of ids) await getFeedRepository()!.updateSubscription(id, patch);
  } catch (error) {
    showAppRuntimeNotice(t('desktop.feed.failed', { message: errorMessage(error) }));
  }
  notifyFeedDataChanged();
}

export function batchSetFeedAutoFullText(ids: readonly string[], autoFullText: boolean, t: Translate) {
  return patchMany(ids, { autoFullText }, t);
}

export async function batchMoveFeedsToGroup(ids: readonly string[], t: Translate) {
  const groupName = await requestAppTextInput({
    defaultValue: '',
    description: t('desktop.feed.groupDescription'),
    inputLabel: t('desktop.feed.groupLabel'),
    title: t('desktop.feed.moveToGroup')
  });
  if (groupName === null) return false;
  await patchMany(ids, { groupName }, t);
  return true;
}

export function batchRefreshFeeds(ids: readonly string[], t: Translate) {
  return refreshFeedSubscriptions([...ids], t);
}

export async function batchUnsubscribeFeeds(ids: readonly string[], t: Translate) {
  const confirmed = await requestAppConfirmation({
    confirmLabel: t('desktop.feed.unsubscribe'),
    description: t('desktop.feed.unsubscribeDescription'),
    title: t('desktop.feed.manage.batch.unsubscribeTitle', { count: ids.length })
  });
  if (!confirmed) return false;
  let failed = false;
  try {
    for (const id of ids) await getFeedRepository()!.removeSubscription(id);
  } catch (error) {
    failed = true;
    showAppRuntimeNotice(t('desktop.feed.failed', { message: errorMessage(error) }));
  }
  notifyFeedDataChanged();
  // On failure the selection stays: removed rows drop out of it and the rest can be retried.
  return !failed;
}
