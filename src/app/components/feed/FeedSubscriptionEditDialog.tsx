import { type FormEvent, useId, useState } from 'react';

import type { FeedFailureKind } from '../../../../lib/core/feed/feedFailure';
import type { FeedSubscription } from '../../../../lib/core/feed/feedStore';
import type { CloudFetchingSettingsView } from '../../../../lib/platform/nativeFeedContract';
import { useLocalization } from '../../../shared/localization/LocalizationProvider';
import {
  AppButton,
  AppDialog,
  AppDialogActions,
  AppDialogBody,
  AppDialogClose,
  AppDialogContent,
  AppDialogDescription,
  AppDialogOverlay,
  AppDialogPortal,
  AppDialogTitle
} from '../../../shared/ui';
import { showAppRuntimeNotice } from '../../../shared/ui/AppRuntimeNotice';

import { errorMessage } from './feedArticleActions';
import { patchSubscription, useFeedSubscriptionActions } from './feedSubscriptionActions';
import { type FeedEditDraft, draftOfSubscription, feedDraftPatch } from './feedSubscriptionDraft';
import { FeedSubscriptionFields } from './FeedSubscriptionFields';
import { FeedSubscriptionNotes } from './FeedSubscriptionNotes';
import { useCloudFetchingView } from './useFeedManagementData';

function EditDialogHeader({ cloudFetchingView, failure, onCopyUrl, subscription }: {
  cloudFetchingView: CloudFetchingSettingsView | null;
  failure: FeedFailureKind | null;
  onCopyUrl: () => void;
  subscription: FeedSubscription;
}) {
  const { t } = useLocalization();
  return (
    <div className="min-w-0 shrink-0 px-6 pt-5">
      <AppDialogTitle className="truncate text-ui-lg font-medium">{t('desktop.feed.editTitle', { title: subscription.title })}</AppDialogTitle>
      <div className="mt-1 flex items-center justify-between gap-2 text-ui-sm text-foreground/50">
        <AppDialogDescription className="min-w-0 truncate font-mono" title={subscription.feedUrl}>{subscription.feedUrl}</AppDialogDescription>
        <button className="shrink-0 hover:text-foreground" data-testid="feed-edit-copy-url" onClick={onCopyUrl} type="button">
          {t('desktop.feed.manage.copy')}
        </button>
      </div>
      <div className="mt-1.5 text-ui-sm text-foreground/60">
        <FeedSubscriptionNotes cloudFetchingView={cloudFetchingView} failure={failure} subscription={subscription} />
      </div>
    </div>
  );
}

function EditDialogContent({ cloudFetchingView: providedCloudFetchingView, failure, groupNames, onClose, subscription }: {
  cloudFetchingView?: CloudFetchingSettingsView | null | undefined;
  failure?: FeedFailureKind | null | undefined;
  groupNames: readonly string[];
  onClose: () => void;
  subscription: FeedSubscription;
}) {
  const { t } = useLocalization();
  const loadedCloudFetchingView = useCloudFetchingView();
  const cloudFetchingView = providedCloudFetchingView !== undefined ? providedCloudFetchingView : loadedCloudFetchingView;
  const formId = useId();
  const actions = useFeedSubscriptionActions(subscription);
  const [draft, setDraft] = useState<FeedEditDraft>(() => draftOfSubscription(subscription));
  const fail = (error: unknown) => showAppRuntimeNotice(t('desktop.feed.failed', { message: errorMessage(error) }));
  const copyUrl = () => navigator.clipboard.writeText(subscription.feedUrl)
    .then(() => showAppRuntimeNotice(t('desktop.feed.copiedFeedUrl'), 'success')).catch(fail);
  const unsubscribe = () => void actions.unsubscribe().then((removed) => { if (removed) onClose(); });
  const submit = (event: FormEvent) => {
    event.preventDefault();
    void patchSubscription(subscription.id, feedDraftPatch(draft)).then(onClose).catch(fail);
  };
  return (
    <AppDialog onOpenChange={(open) => (!open ? onClose() : undefined)} open>
      <AppDialogPortal>
        <AppDialogOverlay />
        <AppDialogContent className="w-[min(460px,calc(100vw-32px))]" data-testid="feed-subscription-edit" layout="task">
          <EditDialogHeader cloudFetchingView={cloudFetchingView} failure={failure ?? null} onCopyUrl={() => void copyUrl()} subscription={subscription} />
          <AppDialogBody className="!pt-4">
            <form className="flex flex-col gap-3" id={formId} noValidate onSubmit={submit}>
              <FeedSubscriptionFields
                cloudFetching={cloudFetchingView?.enabled === true}
                draft={draft}
                groupNames={groupNames}
                update={(patch) => setDraft({ ...draft, ...patch })}
              />
            </form>
          </AppDialogBody>
          <AppDialogActions className="justify-between">
            <AppButton className="text-foreground/55 hover:text-destructive" data-testid="feed-edit-unsubscribe" onClick={unsubscribe} type="button" variant="ghost">
              {t('desktop.feed.unsubscribe')}
            </AppButton>
            <div className="flex items-center gap-2">
              <AppDialogClose asChild><AppButton type="button" variant="ghost">{t('common.cancel')}</AppButton></AppDialogClose>
              <AppButton data-testid="feed-edit-save" form={formId} type="submit" variant="emphasis">{t('desktop.feed.editSave')}</AppButton>
            </div>
          </AppDialogActions>
        </AppDialogContent>
      </AppDialogPortal>
    </AppDialog>
  );
}

/** One subscription's address, fetch status and own settings in a dialog. */
export function FeedSubscriptionEditDialog({ cloudFetchingView, failure, groupNames, onClose, subscription }: {
  cloudFetchingView?: CloudFetchingSettingsView | null | undefined;
  failure?: FeedFailureKind | null | undefined;
  groupNames: readonly string[];
  onClose: () => void;
  subscription: FeedSubscription | null;
}) {
  if (!subscription) return null;
  return <EditDialogContent cloudFetchingView={cloudFetchingView} failure={failure} groupNames={groupNames} onClose={onClose} subscription={subscription} />;
}
