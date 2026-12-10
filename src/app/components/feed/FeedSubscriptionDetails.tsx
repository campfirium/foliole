import { useState } from 'react';

import type { FeedFailureKind } from '../../../../lib/core/feed/feedFailure';
import type { FeedSubscription } from '../../../../lib/core/feed/feedStore';
import type { FeedBufferSettingsView } from '../../../../lib/platform/nativeFeedContract';
import { useLocalization } from '../../../shared/localization/LocalizationProvider';
import { AppButton } from '../../../shared/ui';
import { showAppRuntimeNotice } from '../../../shared/ui/AppRuntimeNotice';

import { patchSubscription, useFeedSubscriptionActions } from './feedSubscriptionActions';
import { draftOfSubscription, feedDraftPatch, isFeedDraftDirty } from './feedSubscriptionDraft';
import { FeedSubscriptionFields } from './FeedSubscriptionFields';
import { FeedSubscriptionNotes } from './FeedSubscriptionNotes';

/** The panel under an opened row: address with copy, how fetching goes, then the subscription's own settings in one tidy column. */
export function FeedSubscriptionDetails({ bufferView, failure, groupNames, onCollapse, subscription }: {
  bufferView: FeedBufferSettingsView | null;
  failure: FeedFailureKind | null;
  groupNames: readonly string[];
  onCollapse: () => void;
  subscription: FeedSubscription;
}) {
  const { t } = useLocalization();
  const actions = useFeedSubscriptionActions(subscription);
  const [draft, setDraft] = useState(() => draftOfSubscription(subscription));
  const dirty = isFeedDraftDirty(subscription, draft);
  const save = () => patchSubscription(subscription.id, feedDraftPatch(draft)).then(onCollapse).catch(actions.fail);
  const copy = () => navigator.clipboard.writeText(subscription.feedUrl)
    .then(() => showAppRuntimeNotice(t('desktop.feed.copiedFeedUrl'), 'success')).catch(actions.fail);
  return (
    <div className="space-y-4 bg-foreground/[0.025] px-4 py-4 text-ui-sm sm:px-10" data-feed-subscription-details={subscription.id}>
      <div className="space-y-1.5 border-b border-foreground/[0.06] pb-3 text-foreground/60">
        <div className="flex items-center justify-between gap-3">
          <span className="flex min-w-0 items-center gap-2">
            <span className="shrink-0">{t('desktop.feed.manage.address')}</span>
            <code className="truncate font-mono text-foreground/85" title={subscription.feedUrl}>{subscription.feedUrl}</code>
          </span>
          <button className="shrink-0 hover:text-foreground" onClick={() => void copy()} type="button">{t('desktop.feed.manage.copy')}</button>
        </div>
        <div className="flex gap-2">
          <span className="shrink-0">{t('desktop.feed.manage.status')}</span>
          <div className="min-w-0"><FeedSubscriptionNotes bufferView={bufferView} failure={failure} subscription={subscription} /></div>
        </div>
      </div>
      <div className="flex max-w-[440px] flex-col gap-2.5">
        <FeedSubscriptionFields
          cloudFetching={bufferView?.enabled === true}
          draft={draft}
          groupNames={groupNames}
          update={(patch) => setDraft({ ...draft, ...patch })}
        />
      </div>
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1">
          <AppButton onClick={() => void actions.retry()} size="sm" variant="ghost">{t('desktop.feed.refreshNow')}</AppButton>
          <AppButton className="text-destructive/80" onClick={() => void actions.unsubscribe()} size="sm" variant="ghost">{t('desktop.feed.unsubscribe')}</AppButton>
        </div>
        <div className="flex items-center gap-2">
          <AppButton onClick={onCollapse} size="sm" variant="ghost">{t('desktop.feed.manage.collapse')}</AppButton>
          <AppButton data-testid="feed-details-save" disabled={!dirty} onClick={() => void save()} size="sm" variant="emphasis">{t('desktop.feed.editSave')}</AppButton>
        </div>
      </div>
    </div>
  );
}
